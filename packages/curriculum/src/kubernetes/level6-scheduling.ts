import { rule, type ModuleSpec } from "../types";
import { IMG, NODES, deploymentReady, exists, field, multi, single, waitFor } from "./common";

export const k8sLevel6: ModuleSpec = {
  slug: "k8s-scheduling",
  title: "Scheduling and Workload Types",
  summary: "Control where Pods run on a multi-node cluster – node selectors, affinity, anti-affinity, taints and tolerations – and run per-node agents, batch Jobs and CronJobs.",
  stage: "ADVANCED",
  levelNumber: 6,
  topics: ["Scheduler filtering and scoring", "nodeSelector", "Node affinity", "Pod affinity and anti-affinity", "Topology spread", "Taints and tolerations", "DaemonSets", "Jobs", "CronJobs", "Completions and parallelism", "backoffLimit"],
  lessons: [
    {
      slug: "k8s-scheduler",
      title: "How the scheduler places Pods",
      estimatedMinutes: 9,
      contentMd: `
For each unscheduled Pod the scheduler:
1. **Filters** nodes that *can* run it – enough allocatable CPU/memory for the requests, matching \`nodeSelector\`/required affinity, tolerated taints, free host ports, volume topology…
2. **Scores** the remaining nodes – spreading, preferred affinity, image locality, balanced utilisation – and picks the best.
3. **Binds** the Pod to that node. The node's kubelet takes it from there.

If no node passes the filters the Pod stays **Pending** and an event explains why:
~~~
0/3 nodes are available: 1 node(s) had untolerated taint {dedicated: gpu},
2 Insufficient memory. preemption: 0/3 nodes are available…
~~~
\`kubectl describe pod\` → *Events* is the first place to look.

## Steering placement
| Tool | Effect |
|---|---|
| \`nodeSelector: {disktype: ssd}\` | hard requirement on node labels |
| \`affinity.nodeAffinity\` | required or preferred, with operators (In, NotIn, Exists, Gt…) |
| \`affinity.podAffinity\` | run near Pods with given labels (same node/zone) |
| \`affinity.podAntiAffinity\` | keep away from Pods with given labels – e.g. one replica per node |
| \`topologySpreadConstraints\` | spread evenly across a topology key with a max skew |
| taints + tolerations | nodes *repel* Pods unless the Pod tolerates the taint |

Topology keys are node labels: \`kubernetes.io/hostname\` (per node), \`topology.kubernetes.io/zone\` (per zone).
`,
    },
    {
      slug: "k8s-taints-daemonsets-jobs",
      title: "Taints, DaemonSets, Jobs and CronJobs",
      estimatedMinutes: 9,
      contentMd: `
## Taints and tolerations
~~~bash
kubectl taint nodes node-1 dedicated=gpu:NoSchedule      # add
kubectl taint nodes node-1 dedicated=gpu:NoSchedule-     # remove
~~~
Effects: \`NoSchedule\` (new Pods kept off), \`PreferNoSchedule\` (soft), \`NoExecute\` (also evicts running Pods without a toleration). A toleration only **allows** a Pod onto the node; to *require* that node, combine it with a nodeSelector or affinity.

## DaemonSets
One Pod per eligible node – log shippers, node exporters, CNI agents, storage daemons. New nodes get one automatically. Control-plane nodes are often tainted; DaemonSets that must run there need a toleration.

## Jobs
Run Pods **to completion**.
~~~yaml
spec:
  completions: 3       # successful Pods needed
  parallelism: 1       # at a time
  backoffLimit: 4      # retries before the Job is Failed
  ttlSecondsAfterFinished: 600
  template: { spec: { restartPolicy: Never, containers: [ … ] } }
~~~
## CronJobs
Create Jobs on a cron schedule (\`"*/5 * * * *"\`). Important knobs: \`concurrencyPolicy\` (Allow / Forbid / Replace), \`startingDeadlineSeconds\`, \`successfulJobsHistoryLimit\` / \`failedJobsHistoryLimit\`, \`suspend\`, and \`timeZone\`.
`,
    },
  ],
  labs: [
    {
      slug: "k8s-node-selector",
      title: "Pin workloads to labelled nodes",
      difficulty: "MEDIUM",
      stage: "ADVANCED",
      estimatedMinutes: 12,
      objective: "Label nodes and use a nodeSelector so a workload only runs on matching hardware.",
      conceptMd: "nodeSelector is a hard filter on node labels.",
      instructionsMd: `
Your cluster has three nodes (\`kubectl get nodes --show-labels\`).

1. Pretend **${NODES.agent1}** has fast disks: label it \`disktype=ssd\`.
2. Create Deployment **fast-db** (namespace **sched**, 2 replicas, \`${IMG.redis}\`, Pod label \`app=fast-db\`) that may only run on nodes with \`disktype=ssd\`.
3. Check placement with \`kubectl -n sched get pods -o wide\`.
4. What happens if you scale to 3 and then remove the label from the node? (Running Pods stay – nodeSelector is checked only at scheduling time.)
`,
      environment: { cluster: multi, setup: "kubectl create namespace sched >/dev/null" },
      tasks: [
        { title: "Label the node", description: `${NODES.agent1} has disktype=ssd.`, rules: [field("node", NODES.agent1, undefined, "metadata.labels.disktype", "equals", "ssd", `${NODES.agent1} is labelled disktype=ssd`)] },
        {
          title: "Pin the workload",
          description: "All fast-db Pods run on SSD nodes.",
          rules: [
            deploymentReady("fast-db", "sched", 2),
            field("deployment", "fast-db", "sched", "spec.template.spec.nodeSelector.disktype", "equals", "ssd", "fast-db selects disktype=ssd"),
            rule("k8s_pods_on_node", { namespace: "sched", selector: "app=fast-db", nodeLabelKey: "disktype", nodeLabelValue: "ssd" }, "Every fast-db Pod runs on an ssd node"),
          ],
        },
      ],
      skills: ["scheduling"],
    },
    {
      slug: "k8s-taints-tolerations",
      title: "Dedicate a node with taints and tolerations",
      difficulty: "HARD",
      stage: "ADVANCED",
      estimatedMinutes: 18,
      objective: "Reserve a node for one workload: keep everything else off it, and make that workload land there.",
      conceptMd: "Taints repel Pods; tolerations allow them back; a nodeSelector/affinity attracts them.",
      instructionsMd: `
The ML team wants **${NODES.agent0}** for itself.

1. Taint **${NODES.agent0}** with \`dedicated=ml:NoSchedule\` and label it \`dedicated=ml\`.
2. Deployment **web** (namespace **apps**, 4 replicas) already runs on all nodes. Make sure none of its Pods remain on the dedicated node – the taint alone won't move them (why?). A rollout restart reschedules them.
3. Create Deployment **trainer** (namespace **apps**, 2 replicas, \`${IMG.busybox}\` running \`sleep 1000000\`, Pod label \`app=trainer\`) that tolerates the taint **and** is required to run on the dedicated node.
`,
      environment: {
        cluster: multi,
        setup: `kubectl create namespace apps >/dev/null
kubectl -n apps create deployment web --image=${IMG.nginx} --replicas=4 >/dev/null
${waitFor("web", "apps")}`,
      },
      tasks: [
        {
          title: "Taint and label the node",
          description: "dedicated=ml:NoSchedule + label.",
          rules: [
            rule("k8s_node_tainted", { node: NODES.agent0, key: "dedicated", value: "ml", effect: "NoSchedule" }, `${NODES.agent0} has taint dedicated=ml:NoSchedule`),
            field("node", NODES.agent0, undefined, "metadata.labels.dedicated", "equals", "ml", `${NODES.agent0} is labelled dedicated=ml`),
          ],
        },
        { title: "Move web off", description: "No web Pod on the dedicated node.", rules: [deploymentReady("web", "apps", 4), rule("k8s_pods_on_node", { namespace: "apps", selector: "app=web", node: NODES.agent0, expect: false }, `No web Pod runs on ${NODES.agent0}`, "NoSchedule only affects new scheduling decisions.")] },
        {
          title: "Land the trainer",
          description: "trainer tolerates the taint and runs only on the dedicated node.",
          rules: [
            deploymentReady("trainer", "apps", 2),
            field("deployment", "trainer", "apps", "spec.template.spec.tolerations[key=dedicated].effect", "equals", "NoSchedule", "trainer tolerates dedicated=ml:NoSchedule"),
            rule("k8s_pods_on_node", { namespace: "apps", selector: "app=trainer", node: NODES.agent0 }, `All trainer Pods run on ${NODES.agent0}`),
          ],
        },
      ],
      skills: ["scheduling"],
    },
    {
      slug: "k8s-pod-anti-affinity",
      title: "Spread replicas across nodes",
      difficulty: "MEDIUM",
      stage: "ADVANCED",
      estimatedMinutes: 15,
      objective: "Guarantee that losing one node never takes down more than one replica.",
      conceptMd: "Required podAntiAffinity on kubernetes.io/hostname places at most one matching Pod per node.",
      instructionsMd: `
Create Deployment **checkout** in namespace **ha** with **3** replicas of \`${IMG.nginx}\` (Pod label \`app=checkout\`) and a **required** podAntiAffinity rule so that no two checkout Pods share a node (\`topologyKey: kubernetes.io/hostname\`).

Then scale it to 4. What happens to the fourth Pod and why? Scale back to 3 before validating.

> Alternative worth knowing: \`topologySpreadConstraints\` with \`maxSkew: 1\` spreads evenly but still allows more Pods than nodes.
`,
      environment: { cluster: multi, setup: "kubectl create namespace ha >/dev/null" },
      tasks: [
        {
          title: "One replica per node",
          description: "Required anti-affinity on hostname, 3 Pods on 3 nodes.",
          rules: [
            deploymentReady("checkout", "ha", 3),
            field("deployment", "checkout", "ha", "spec.template.spec.affinity.podAntiAffinity.requiredDuringSchedulingIgnoredDuringExecution[0].topologyKey", "equals", "kubernetes.io/hostname", "Required anti-affinity on kubernetes.io/hostname"),
            rule("k8s_pods_spread", { namespace: "ha", selector: "app=checkout", minNodes: 3 }, "checkout Pods run on 3 different nodes"),
          ],
        },
      ],
      skills: ["scheduling", "reliability"],
    },
    {
      slug: "k8s-daemonset",
      title: "Run an agent on every node",
      difficulty: "MEDIUM",
      stage: "ADVANCED",
      estimatedMinutes: 12,
      objective: "Deploy a node-level agent with a DaemonSet that reads from the host.",
      conceptMd: "A DaemonSet keeps exactly one Pod on each eligible node.",
      instructionsMd: `
Create DaemonSet **node-agent** in namespace **monitoring**:
- \`${IMG.busybox}\` running \`sh -c 'while true; do echo "$(hostname) up $(cat /host/proc/uptime)"; sleep 30; done'\`
- a \`hostPath\` volume of \`/proc\` mounted **read-only** at \`/host/proc\`
- Pod label \`app=node-agent\`

Confirm there is one Pod per node (\`kubectl -n monitoring get pods -o wide\`) and read one agent's logs.
`,
      environment: { cluster: multi, setup: "kubectl create namespace monitoring >/dev/null" },
      tasks: [
        {
          title: "One agent per node",
          description: "node-agent is ready on all 3 nodes.",
          rules: [
            rule("k8s_workload_ready", { kind: "daemonset", name: "node-agent", namespace: "monitoring" }, "DaemonSet node-agent is ready on every node"),
            rule("k8s_pods_spread", { namespace: "monitoring", selector: "app=node-agent", minNodes: 3 }, "Agents run on all 3 nodes"),
            field("daemonset", "node-agent", "monitoring", "spec.template.spec.containers[0].volumeMounts[0].readOnly", "equals", true, "The host mount is read-only"),
          ],
        },
      ],
      skills: ["workloads", "operations"],
    },
    {
      slug: "k8s-jobs-cronjobs",
      title: "Batch work with Jobs and CronJobs",
      difficulty: "MEDIUM",
      stage: "ADVANCED",
      estimatedMinutes: 15,
      objective: "Run work to completion with retries and parallelism, and schedule recurring work safely.",
      conceptMd: "Jobs track successful completions; CronJobs create Jobs on a schedule.",
      instructionsMd: `
In namespace **batch**:

1. Job **migrate**: \`${IMG.busybox}\` running \`sh -c 'echo migrating chunk; sleep 3'\`, needs **3** completions, **1** at a time, \`backoffLimit: 2\`.
2. CronJob **cleanup**: every 5 minutes (\`*/5 * * * *\`), \`${IMG.busybox}\` running \`echo cleaning up\`, must **never** run two at once, and keeps only the last **2** successful Jobs.
3. Don't wait five minutes: trigger it now with \`kubectl -n batch create job cleanup-manual --from=cronjob/cleanup\`.
`,
      environment: { cluster: single, setup: "kubectl create namespace batch >/dev/null" },
      tasks: [
        { title: "Job", description: "migrate succeeded 3 times.", rules: [rule("k8s_job_succeeded", { name: "migrate", namespace: "batch", minSucceeded: 3 }, "Job migrate completed 3 times"), field("job", "migrate", "batch", "spec.parallelism", "equals", 1, "parallelism is 1"), field("job", "migrate", "batch", "spec.backoffLimit", "equals", 2, "backoffLimit is 2")] },
        {
          title: "CronJob",
          description: "cleanup is scheduled safely.",
          rules: [
            field("cronjob", "cleanup", "batch", "spec.schedule", "equals", "*/5 * * * *", "Runs every 5 minutes"),
            field("cronjob", "cleanup", "batch", "spec.concurrencyPolicy", "equals", "Forbid", "concurrencyPolicy is Forbid"),
            field("cronjob", "cleanup", "batch", "spec.successfulJobsHistoryLimit", "equals", 2, "Keeps 2 successful Jobs"),
          ],
        },
        { title: "Manual run", description: "cleanup-manual succeeded.", rules: [exists("job", "cleanup-manual", "batch"), rule("k8s_job_succeeded", { name: "cleanup-manual", namespace: "batch" }, "Job cleanup-manual succeeded")] },
      ],
      skills: ["workloads"],
    },
  ],
};

