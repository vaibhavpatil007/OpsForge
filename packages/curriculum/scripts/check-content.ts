/**
 * Static checks for curriculum content across every technology domain: unique
 * slugs, rule types known to the domain's provider, resolvable cross
 * references, interview-bank quality and duplicates, and Kubernetes-specific
 * checks (cluster profiles, node references, preloaded images).
 * Run: npm run lint:content -w @dockerlab/curriculum
 */
import {
  challengeSimilarity,
  domainContents,
  domains,
  DUPLICATE_THRESHOLD,
  K8S_PRELOADED_IMAGES,
  RULE_TYPES_BY_PROVIDER,
  type DomainContent,
  type InterviewQuestionSpec,
  type LabSpec,
} from "../src/index";

const errors: string[] = [];
const allLabSlugs = new Set<string>();
const allLessonSlugs = new Set<string>();
const allModuleSlugs = new Set<string>();
const allCommandSlugs = new Set<string>();
const allQuestionSlugs = new Set<string>();
const allQuestions: InterviewQuestionSpec[] = [];
const summary: string[] = [];

const labsOf = (c: DomainContent): LabSpec[] => [...c.modules.flatMap((m) => m.labs), ...c.scenarios.map((s) => s.lab), ...c.projects.map((p) => p.lab), c.sandbox];

const K8S_FIELD_OPS = new Set(["equals", "contains", "matches", "exists", "absent", "gte", "lte", "quantity", "json"]);

/** Image references in setup scripts and lab files of Kubernetes labs must be preloaded (or deliberately broken / locally built). */
function checkK8sImages(lab: LabSpec) {
  const sources = [lab.environment?.setup ?? "", ...Object.values(lab.environment?.files ?? {})];
  for (const src of sources) {
    for (const line of src.split("\n")) {
      if (line.includes("# broken-image") || line.includes("{{")) continue;
      const refs = [...line.matchAll(/(?:image:\s*"?|--image=|image=)([a-z0-9][a-z0-9./_-]*:[a-zA-Z0-9._-]+)/g)].map((m) => m[1]);
      for (const ref of refs) {
        if (ref.startsWith("opsforge/")) continue;
        if (!K8S_PRELOADED_IMAGES.includes(ref)) errors.push(`${lab.slug}: image ${ref} is not preloaded into lab clusters (use one of ${K8S_PRELOADED_IMAGES.join(", ")} or mark the line # broken-image)`);
      }
    }
  }
}

function checkK8sLab(lab: LabSpec) {
  const cluster = lab.environment?.cluster;
  if (!cluster) errors.push(`${lab.slug}: Kubernetes lab without environment.cluster`);
  if (cluster && !["single", "multi"].includes(cluster.profile)) errors.push(`${lab.slug}: unknown cluster profile ${cluster.profile}`);
  const isMulti = cluster?.profile === "multi";
  const text = JSON.stringify(lab);
  if (!isMulti && /k3d-opsforge-agent-/.test(text)) errors.push(`${lab.slug}: references agent nodes but uses a single-node cluster`);
  if (!cluster?.ingress && /localhost:8080/.test(JSON.stringify(lab.tasks))) errors.push(`${lab.slug}: checks localhost:8080 (Traefik) but the cluster has no ingress`);
  if (!cluster?.etcd && /etcd-snapshot/.test(JSON.stringify(lab.tasks))) errors.push(`${lab.slug}: checks etcd snapshots but the cluster has no embedded etcd`);
  checkK8sImages(lab);
  for (const t of lab.tasks)
    for (const r of t.rules) {
      const p = r.params;
      if (r.type === "k8s_field") {
        for (const k of ["kind", "name", "path"]) if (typeof p[k] !== "string") errors.push(`${lab.slug}: k8s_field missing ${k}`);
        if (p.op !== undefined && !K8S_FIELD_OPS.has(String(p.op))) errors.push(`${lab.slug}: k8s_field unknown op ${String(p.op)}`);
      }
      if (["k8s_pods_running", "k8s_pods_spread", "k8s_pods_on_node", "k8s_pod_exec", "k8s_restarts_max"].includes(r.type) && !p.selector) errors.push(`${lab.slug}: ${r.type} needs a selector`);
      if (["k8s_http_ok", "k8s_connection_blocked"].includes(r.type) && !/^https?:\/\//.test(String(p.url))) errors.push(`${lab.slug}: ${r.type} needs an http(s) url`);
    }
}

for (const c of domainContents) {
  const domain = domains.find((d) => d.slug === c.domainSlug);
  if (!domain) {
    errors.push(`content for unknown domain ${c.domainSlug}`);
    continue;
  }
  if (domain.status !== "AVAILABLE") errors.push(`${c.domainSlug}: has content but is not AVAILABLE in domains.ts`);
  const known = new Set<string>(RULE_TYPES_BY_PROVIDER[domain.providerKey ?? ""] ?? []);
  if (!known.size) errors.push(`${c.domainSlug}: provider ${domain.providerKey} has no rule types`);

  const labs = labsOf(c);
  const labSlugs = new Set<string>();
  for (const lab of labs) {
    if (allLabSlugs.has(lab.slug)) errors.push(`duplicate lab slug ${lab.slug}`);
    allLabSlugs.add(lab.slug);
    labSlugs.add(lab.slug);
    if (!lab.tasks.length) errors.push(`${lab.slug}: no tasks`);
    for (const t of lab.tasks) {
      if (!t.rules.length) errors.push(`${lab.slug} / ${t.title}: task has no validation rules`);
      for (const r of t.rules) if (!known.has(r.type)) errors.push(`${lab.slug}: rule type ${r.type} is not supported by the ${domain.providerKey} provider`);
    }
    for (const s of lab.skills) if (!(s in c.skillNames)) errors.push(`${lab.slug}: unknown skill ${s}`);
    if (domain.providerKey === "kubernetes") checkK8sLab(lab);
  }

  for (const m of c.modules) {
    if (allModuleSlugs.has(m.slug)) errors.push(`duplicate module slug ${m.slug}`);
    allModuleSlugs.add(m.slug);
    for (const l of m.lessons) {
      if (allLessonSlugs.has(l.slug)) errors.push(`duplicate lesson slug ${l.slug}`);
      allLessonSlugs.add(l.slug);
    }
  }
  const levels = c.modules.map((m) => m.levelNumber);
  if (new Set(levels).size !== levels.length) errors.push(`${c.domainSlug}: duplicate level numbers`);

  for (const cmd of c.commands) {
    if (allCommandSlugs.has(cmd.slug)) errors.push(`duplicate command slug ${cmd.slug}`);
    allCommandSlugs.add(cmd.slug);
    for (const s of cmd.relatedLabs) if (!labSlugs.has(s)) errors.push(`command ${cmd.slug}: unknown related lab ${s} in ${c.domainSlug}`);
  }
  for (const a of c.assessments) for (const s of a.requirements.labsCompleted ?? []) if (!labSlugs.has(s)) errors.push(`assessment ${a.slug}: unknown lab ${s}`);
  const moduleSlugs = new Set(c.modules.map((m) => m.slug));
  for (const a of c.achievements) if (a.criteria.type === "module_completed" && !moduleSlugs.has(a.criteria.module)) errors.push(`achievement ${a.slug}: unknown module ${a.criteria.module}`);
  const scenarioCount = c.scenarios.length;
  for (const a of c.achievements) if (a.criteria.type === "scenarios_completed" && a.criteria.count > scenarioCount) errors.push(`achievement ${a.slug}: needs ${a.criteria.count} scenarios, only ${scenarioCount} exist`);
  for (const a of c.achievements) if (a.criteria.type === "projects_completed" && a.criteria.count > c.projects.length) errors.push(`achievement ${a.slug}: needs ${a.criteria.count} projects, only ${c.projects.length} exist`);

  // Interview bank
  const formats = new Set<string>();
  for (const q of c.interviewBank) {
    if (allQuestionSlugs.has(q.slug)) errors.push(`duplicate question slug ${q.slug}`);
    allQuestionSlugs.add(q.slug);
    allQuestions.push(q);
    formats.add(q.format);
    for (const s of q.relatedLabSlugs) if (!labSlugs.has(s)) errors.push(`question ${q.slug}: unknown related lab ${s}`);
    if (q.practicalLabSlug && !labSlugs.has(q.practicalLabSlug)) errors.push(`question ${q.slug}: unknown practical lab ${q.practicalLabSlug}`);
    if (q.options) {
      if (!q.correctOptionId || !q.options.some((o) => o.id === q.correctOptionId)) errors.push(`question ${q.slug}: correctOptionId not among options`);
    } else if (!q.keyPoints.length) errors.push(`question ${q.slug}: open question without rubric key points`);
    for (const k of q.keyPoints) for (const w of k.keywords) if (w !== w.toLowerCase()) errors.push(`question ${q.slug}: rubric keyword "${w}" must be lower-case`);
    if (!q.sources.length) errors.push(`question ${q.slug}: no source references`);
  }
  if (c.interviewBank.length && formats.size < 10) errors.push(`${c.domainSlug}: interview bank covers only ${formats.size}/10 formats`);

  summary.push(
    `${c.domainSlug}: ${c.modules.length} levels · ${labs.length} labs (${c.scenarios.length} scenarios, ${c.projects.length} projects) · ${c.modules.reduce((n, m) => n + m.lessons.length, 0)} lessons · ${c.commands.length} commands · ${c.interviewBank.length} interview questions`,
  );
}

for (let i = 0; i < allQuestions.length; i++)
  for (let j = i + 1; j < allQuestions.length; j++) {
    const sim = challengeSimilarity(allQuestions[i], allQuestions[j]);
    if (sim >= DUPLICATE_THRESHOLD) errors.push(`questions ${allQuestions[i].slug} and ${allQuestions[j].slug} look like duplicates (${sim.toFixed(2)})`);
  }

console.log(summary.join("\n"));
if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
console.log("curriculum OK");
