/**
 * Loads curriculum-as-code into the database. Idempotent: rows are upserted by
 * slug, and each lab's tasks/rules are replaced so content edits take effect on
 * re-seed without touching user progress.
 */
import { PrismaClient, Prisma } from "@prisma/client";
import { addWeeks, contentHash, domainContents, domains, isoWeekKey, researchSources, weekStart, type DomainContent, type LabSpec } from "@dockerlab/curriculum";

const prisma = new PrismaClient();

async function upsertLab(domainId: string, lab: LabSpec, sortOrder: number, moduleId: string | null, skillIds: Map<string, string>) {
  const data = {
    domainId,
    moduleId,
    title: lab.title,
    kind: lab.kind ?? "LAB",
    difficulty: lab.difficulty,
    stage: lab.stage,
    estimatedMinutes: lab.estimatedMinutes,
    objective: lab.objective,
    conceptMd: lab.conceptMd.trim(),
    instructionsMd: lab.instructionsMd.trim(),
    completionMd: (lab.completionMd ?? "").trim(),
    environment: (lab.environment ?? {}) as unknown as Prisma.InputJsonValue,
    sortOrder,
  } as const;

  const row = await prisma.labTemplate.upsert({
    where: { slug: lab.slug },
    create: { slug: lab.slug, ...data },
    update: data,
  });

  await prisma.labTask.deleteMany({ where: { labId: row.id } });
  await prisma.validationRule.deleteMany({ where: { labId: row.id } });
  let ruleOrder = 0;
  for (const [i, task] of lab.tasks.entries()) {
    const t = await prisma.labTask.create({
      data: { labId: row.id, order: i + 1, title: task.title, description: task.description, hint: task.hint, expectedOutcome: task.expectedOutcome },
    });
    for (const r of task.rules) {
      await prisma.validationRule.create({
        data: {
          labId: row.id,
          taskId: t.id,
          type: r.type,
          params: r.params as unknown as Prisma.InputJsonValue,
          description: r.description,
          failureHint: r.failureHint,
          weight: r.weight ?? 1,
          order: ruleOrder++,
        },
      });
    }
  }

  await prisma.labSkill.deleteMany({ where: { labId: row.id } });
  for (const s of lab.skills) {
    const skillId = skillIds.get(s);
    if (skillId) await prisma.labSkill.create({ data: { labId: row.id, skillId, points: lab.difficulty === "EASY" ? 10 : lab.difficulty === "MEDIUM" ? 20 : lab.difficulty === "HARD" ? 35 : 50 } });
  }
  return row;
}

async function seedDomain(c: DomainContent) {
  const domain = await prisma.technologyDomain.findUniqueOrThrow({ where: { slug: c.domainSlug } });

  // ── Skills ──
  const skillIds = new Map<string, string>();
  for (const [slug, name] of Object.entries(c.skillNames)) {
    const s = await prisma.skill.upsert({ where: { slug: `${c.domainSlug}-${slug}` }, update: { name }, create: { slug: `${c.domainSlug}-${slug}`, name, domainId: domain.id } });
    skillIds.set(slug, s.id);
  }

  // ── Learning path, modules, lessons, labs ──
  const path = await prisma.learningPath.upsert({
    where: { slug: c.path.slug },
    update: { title: c.path.title, description: c.path.description },
    create: { ...c.path, domainId: domain.id, sortOrder: 1 },
  });

  let labCount = 0;
  for (const [mi, m] of c.modules.entries()) {
    const mod = await prisma.learningModule.upsert({
      where: { slug: m.slug },
      update: { title: m.title, summary: m.summary, stage: m.stage, levelNumber: m.levelNumber, topics: m.topics, sortOrder: mi },
      create: { slug: m.slug, title: m.title, summary: m.summary, stage: m.stage, levelNumber: m.levelNumber, topics: m.topics, sortOrder: mi, domainId: domain.id, pathId: path.id },
    });
    for (const [li, l] of m.lessons.entries()) {
      await prisma.lesson.upsert({
        where: { slug: l.slug },
        update: { title: l.title, contentMd: l.contentMd.trim(), estimatedMinutes: l.estimatedMinutes, sortOrder: li, moduleId: mod.id },
        create: { slug: l.slug, title: l.title, contentMd: l.contentMd.trim(), estimatedMinutes: l.estimatedMinutes, sortOrder: li, moduleId: mod.id },
      });
    }
    for (const [i, lab] of m.labs.entries()) {
      await upsertLab(domain.id, lab, i, mod.id, skillIds);
      labCount++;
    }
  }

  // ── Scenarios ──
  for (const [i, s] of c.scenarios.entries()) {
    const lab = await upsertLab(domain.id, { ...s.lab, kind: "SCENARIO" }, i, null, skillIds);
    const data = { context: s.context, problem: s.problem, resources: s.resources, solutionMd: s.solutionMd.trim(), timeLimitMinutes: s.timeLimitMinutes };
    await prisma.scenario.upsert({ where: { labId: lab.id }, update: data, create: { labId: lab.id, ...data } });
  }

  // ── Projects ──
  for (const [i, p] of c.projects.entries()) {
    const lab = await upsertLab(domain.id, { ...p.lab, kind: "PROJECT" }, i, null, skillIds);
    const data = { title: p.title, summary: p.summary, requirementsMd: p.requirementsMd.trim(), architecture: p.architecture, evaluationMd: p.evaluationMd, sortOrder: i, labId: lab.id };
    await prisma.project.upsert({ where: { slug: p.slug }, update: data, create: { slug: p.slug, domainId: domain.id, ...data } });
  }

  // ── Sandbox (no module, excluded from progress metrics) ──
  await upsertLab(domain.id, c.sandbox, 0, null, skillIds);

  // ── Command reference ──
  for (const [i, cmd] of c.commands.entries()) {
    const data = {
      category: cmd.category,
      command: cmd.command,
      syntax: cmd.syntax,
      description: cmd.description,
      parameters: cmd.parameters as unknown as Prisma.InputJsonValue,
      examples: cmd.examples as unknown as Prisma.InputJsonValue,
      expectedOutput: cmd.expectedOutput,
      relatedLabs: cmd.relatedLabs,
      sortOrder: i,
    };
    await prisma.commandReference.upsert({ where: { slug: cmd.slug }, update: data, create: { slug: cmd.slug, domainId: domain.id, ...data } });
  }

  // ── Assessments & achievements ──
  for (const [i, a] of c.assessments.entries()) {
    const data = { title: a.title, skillLevel: a.skillLevel, description: a.description, requirements: a.requirements as unknown as Prisma.InputJsonValue, sortOrder: i };
    await prisma.assessment.upsert({ where: { slug: a.slug }, update: data, create: { slug: a.slug, domainId: domain.id, ...data } });
  }
  for (const a of c.achievements) {
    const data = { title: a.title, description: a.description, criteria: a.criteria as unknown as Prisma.InputJsonValue, domainId: domain.id };
    await prisma.achievement.upsert({ where: { slug: a.slug }, update: data, create: { slug: a.slug, ...data } });
  }

  // ── Interview question bank (original content, reviewed) ──
  // Publication week is fixed on first insert so re-seeding never reshuffles the weekly calendar.
  const thisWeek = weekStart(new Date());
  for (const q of c.interviewBank) {
    const publishAt = addWeeks(thisWeek, q.weekOffset);
    const content = {
      domainId: domain.id,
      category: q.category,
      topics: q.topics,
      format: q.format,
      difficulty: q.difficulty,
      level: q.level,
      title: q.title,
      scenarioMd: (q.scenarioMd ?? "").trim(),
      promptMd: q.promptMd.trim(),
      options: (q.options ?? undefined) as unknown as Prisma.InputJsonValue | undefined,
      correctOptionId: q.correctOptionId ?? null,
      referenceAnswerMd: q.referenceAnswerMd.trim(),
      explanationMd: q.explanationMd.trim(),
      keyPoints: q.keyPoints as unknown as Prisma.InputJsonValue,
      hints: q.hints,
      relatedLabSlugs: q.relatedLabSlugs,
      practicalLabSlug: q.practicalLabSlug ?? null,
      timeMinutes: q.timeMinutes,
      sources: q.sources.map((x) => ({ ...x, retrievedAt: new Date().toISOString().slice(0, 10) })) as unknown as Prisma.InputJsonValue,
      contentHash: contentHash(q.title, q.promptMd),
      origin: "ORIGINAL" as const,
      docsVerified: true,
    };
    await prisma.interviewQuestion.upsert({
      where: { slug: q.slug },
      update: content,
      create: { slug: q.slug, ...content, status: q.weekOffset <= 0 ? "PUBLISHED" : "SCHEDULED", publishAt, weekKey: isoWeekKey(publishAt), reviewedAt: new Date() },
    });
  }

  console.log(
    `${c.domainSlug}: ${c.modules.length} modules, ${labCount} labs, ${c.scenarios.length} scenarios, ${c.projects.length} projects, ${c.commands.length} commands, ${c.interviewBank.length} interview questions.`,
  );
}

async function main() {
  // ── Technology domains ──
  for (const d of domains) {
    const existing = await prisma.technologyDomain.findUnique({ where: { slug: d.slug } });
    // A domain becomes available when its content and provider ship (COMING_SOON → AVAILABLE).
    // An administrator's DISABLED is never overridden, and nothing is ever downgraded by seeding.
    const promote = existing?.status === "COMING_SOON" && d.status === "AVAILABLE";
    await prisma.technologyDomain.upsert({
      where: { slug: d.slug },
      update: { name: d.name, category: d.category, description: d.description, providerKey: d.providerKey ?? null, sortOrder: d.sortOrder, ...(promote ? { status: "AVAILABLE" as const } : {}) },
      create: { slug: d.slug, name: d.name, category: d.category, description: d.description, status: d.status, providerKey: d.providerKey ?? null, sortOrder: d.sortOrder },
    });
  }

  for (const c of domainContents) await seedDomain(c);

  // ── Research sources for the weekly pipeline ──
  for (const r of researchSources) {
    await prisma.researchSource.upsert({ where: { key: r.key }, update: { name: r.name, kind: r.kind, url: r.url, domain: r.domain, official: r.official }, create: r });
  }
  console.log(`Seeded ${domains.length} domains and ${researchSources.length} research sources.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
