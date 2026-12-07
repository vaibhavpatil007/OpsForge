"""
python manage.py bootstrap

Creates the separate PostgreSQL schema for Django's own tables (auth, admin,
sessions…) and runs Django's migrations there. OpsForge tables in the Prisma
schema are never touched. Safe to run repeatedly.
"""
from django.conf import settings
from django.core.management import call_command
from django.core.management.base import BaseCommand
from django.db import connection


class Command(BaseCommand):
    help = "Create the Django schema in the shared database and migrate Django's own tables."

    def handle(self, *args, **options):
        schema = settings.DJANGO_SCHEMA
        if not schema.replace("_", "").isalnum():
            raise SystemExit(f"Invalid DJANGO_DB_SCHEMA: {schema}")
        with connection.cursor() as c:
            c.execute(f'CREATE SCHEMA IF NOT EXISTS "{schema}"')
            c.execute('SELECT to_regclass(\'"User"\') IS NOT NULL')
            if not c.fetchone()[0]:
                self.stderr.write(self.style.WARNING('OpsForge tables not found – run "npm run db:migrate" and "npm run db:seed" first.'))
        self.stdout.write(f'Schema "{schema}" is ready. Migrating Django tables…')
        call_command("migrate", interactive=False)
        self.stdout.write(self.style.SUCCESS("Done. Start the API with: python manage.py runserver 8000"))
