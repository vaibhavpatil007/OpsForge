"""
Database-free tests: run with `python manage.py test core`.

The expected values for the hashing and week helpers were produced by the
TypeScript implementation (packages/curriculum/src/interview/util.ts); both
APIs write these values to the same database, so they must stay identical.
"""
from datetime import datetime

from django.test import SimpleTestCase, override_settings

from core import models as m
from core.authentication import sign_token, verify_token
from core.content import apply_transition, release_problems
from core.util import challenge_similarity, content_hash, iso_week_key, normalize_text, week_start
from opsforge_api.settings import database_from_url

PROMPT = "A Pod's **readiness** probe starts failing while its liveness probe keeps passing. What does Kubernetes do?"


class SharedWithTypeScriptTests(SimpleTestCase):
    def test_content_hash_matches_typescript(self):
        self.assertEqual(content_hash("What a failing readiness probe does", PROMPT), "837d950ee4df1e3c")
        self.assertEqual(content_hash("Empty", ""), "904fefb3d01cb2ae")
        self.assertEqual(content_hash("Code ```docker ps -a``` block", "Ünïcode & symbols — tabs\tand\nnewlines"), "cb71d3182559549e")

    def test_similarity_and_normalization(self):
        self.assertAlmostEqual(challenge_similarity("What a failing readiness probe does", PROMPT, "What a failing liveness probe does", PROMPT), 0.7333333333, places=6)
        self.assertEqual(normalize_text("Code ```docker ps -a``` block Ünïcode & symbols — tabs\tand\nnewlines"), ["code", "block", "code", "symbols", "tabs", "newlines"])

    def test_iso_weeks(self):
        self.assertEqual(iso_week_key(datetime(2026, 12, 7, 10)), "2026-W50")
        self.assertEqual(iso_week_key(datetime(2027, 1, 1)), "2026-W53")
        self.assertEqual(week_start(datetime(2026, 12, 6, 23)), datetime(2026, 11, 30))


class AuthTests(SimpleTestCase):
    def test_token_round_trip(self):
        user = m.AppUser(id="cuser1", email="a@example.com", role="ADMIN")
        p = verify_token(sign_token(user))
        assert p is not None
        self.assertEqual((p.id, p.email, p.role, p.is_admin), ("cuser1", "a@example.com", "ADMIN", True))

    def test_rejects_tampered_and_foreign_tokens(self):
        token = sign_token(m.AppUser(id="cuser1", email="a@example.com", role="LEARNER"))
        self.assertIsNone(verify_token(token[:-2] + "xx"))
        with override_settings(JWT_SECRET="another-secret-0123456789"):
            self.assertIsNone(verify_token(token))

    def test_ids_are_unique_and_cuid_like(self):
        ids = {m.new_id() for _ in range(2000)}
        self.assertEqual(len(ids), 2000)
        self.assertTrue(all(i.startswith("c") and i.isalnum() and len(i) >= 20 for i in ids))


class ReleaseGateTests(SimpleTestCase):
    def question(self, **kw):
        base = dict(title="t", prompt_md="p", sources=[{"title": "Docs", "url": "https://docs.docker.com/"}], docs_verified=True, options=None, key_points=[{"point": "x", "keywords": ["x"]}], status="IN_REVIEW")
        base.update(kw)
        return m.InterviewQuestion(**base)

    def test_complete_question_passes(self):
        self.assertEqual(release_problems(self.question()), [])

    def test_gate_reports_each_problem(self):
        q = self.question(sources=[], docs_verified=False, key_points=[])
        problems = release_problems(q)
        self.assertEqual(len(problems), 3)

    def test_multiple_choice_needs_valid_answer(self):
        q = self.question(options=[{"id": "a", "text": "A"}], correct_option_id="z")
        self.assertIn("correct option is missing", release_problems(q))

    def test_duplicates_need_acknowledgement(self):
        q = self.question(similar_to_id="cother", similarity=0.8)
        self.assertTrue(release_problems(q))
        self.assertEqual(release_problems(q, acknowledge_duplicate=True), [])

    def test_publish_sets_week_and_blocked_publish_changes_nothing(self):
        q = self.question()
        self.assertEqual(apply_transition(q, "publish", "cadmin"), [])
        self.assertEqual(q.status, "PUBLISHED")
        self.assertTrue(q.week_key.startswith(str(q.publish_at.isocalendar()[0])))
        bad = self.question(docs_verified=False)
        self.assertTrue(apply_transition(bad, "publish", "cadmin"))
        self.assertEqual(bad.status, "IN_REVIEW")


class SettingsTests(SimpleTestCase):
    def test_database_url_parsing(self):
        db = database_from_url("postgresql://dockerlab:p%40ss@127.0.0.1:55432/dockerlab?schema=public")
        self.assertEqual((db["NAME"], db["USER"], db["PASSWORD"], db["PORT"]), ("dockerlab", "dockerlab", "p@ss", "55432"))
        self.assertIn("search_path=django,public", db["OPTIONS"]["options"])
