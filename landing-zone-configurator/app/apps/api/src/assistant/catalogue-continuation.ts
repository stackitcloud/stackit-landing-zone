import { type AssistantLanguage, catalogueField } from "@lzc/contracts";
import { observabilityPlanCapabilities } from "@lzc/domain";
import {
  catalogueQuestionRegion,
  ensureDraftNotice,
} from "./catalogue-guidance.js";
import { type Dialogue, validateDialogue } from "./dialogue.js";
import type { AssistantCatalogueContext } from "./model-serving.js";

const cluster = "platform_kubernetes[*].cluster";
const pool = cluster + ".node_pools[*]";
type Question = [
  path: string,
  en: string,
  de: string,
  options?: [string, string][],
];
type Flow = { path: string; roots: string[]; questions: Question[] };
// Only reviewed, non-mutating questions. Never interpolate model prose, a
// catalogue label, credentials, a guessed default or a product capability.
const flows = new Map<string, Flow>([
  [
    "platform-kubernetes",
    {
      path: pool + ".machine_type",
      roots: ["platform_kubernetes"],
      questions: [
        [
          cluster + ".name",
          "What should the cluster be called?",
          "Wie soll der Cluster heißen?",
        ],
        [
          pool + ".minimum",
          "How many nodes should always be available?",
          "Wie viele Knoten sollen mindestens bereitstehen?",
        ],
        [
          pool + ".maximum",
          "How many nodes may the pool grow to? For a fixed size, use the minimum.",
          "Auf wie viele Knoten darf der Pool wachsen? Für eine feste Größe gib das Minimum an.",
        ],
        [
          pool + ".availability_zones",
          "How should nodes be distributed across availability zones?",
          "Wie sollen die Knoten auf Verfügbarkeitszonen verteilt werden?",
          [
            ["One zone", "Eine Zone"],
            ["Multiple zones", "Mehrere Zonen"],
            ["Help me decide", "Entscheidungshilfe"],
          ],
        ],
        [
          "platform_kubernetes[*].network.sna_enabled",
          "Should the cluster join a STACKIT Network Area (SNA)?",
          "Soll der Cluster an eine STACKIT Network Area (SNA) angebunden werden?",
          [
            ["Connect to an SNA", "An eine SNA anbinden"],
            ["No SNA", "Ohne SNA"],
            ["Help me decide", "Entscheidungshilfe"],
          ],
        ],
      ],
    },
  ],
  [
    "vpn",
    {
      path: "connectivity.vpn.plan_id",
      roots: ["connectivity", "connectivity_regions"],
      questions: [
        [
          "connectivity.vpn.connections",
          "Which sites should the VPN connect?",
          "Welche Standorte soll das VPN verbinden?",
          [
            ["One site", "Ein Standort"],
            ["Several sites", "Mehrere Standorte"],
          ],
        ],
        [
          "connectivity.vpn.connections[*].local_subnets",
          "Which local networks should be reachable through the VPN?",
          "Welche lokalen Netze sollen über das VPN erreichbar sein?",
        ],
        [
          "connectivity.vpn.connections[*].remote_subnets",
          "Which remote networks should be reachable at each site?",
          "Welche entfernten Netze sollen je Standort erreichbar sein?",
        ],
      ],
    },
  ],
  [
    "observability",
    {
      path: "observability.plan_name",
      roots: ["observability"],
      questions: [
        [
          "observability.acl",
          "Which sources need access to monitoring?",
          "Welche Quellen benötigen Zugriff auf das Monitoring?",
          [
            ["Company or VPN networks", "Unternehmens- oder VPN-Netze"],
            ["Monitoring systems", "Monitoring-Systeme"],
            ["Both", "Beides"],
          ],
        ],
        [
          "observability",
          "Which signals do you need to monitor?",
          "Welche Signale möchtest du überwachen?",
          [
            ["Metrics", "Metriken"],
            ["Logs", "Logs"],
            ["Traces", "Traces"],
            ["All three", "Alle drei"],
          ],
        ],
        ...(["logs", "traces", "metrics"] as const).map(
          (kind, i): Question => [
            `observability.${kind}_retention_days`,
            `How long do you need to keep ${kind}?`,
            `Wie lange möchtest du ${["Logs", "Traces", "Metriken"][i]} aufbewahren?`,
            [
              ["Use the service default", "Dienststandard verwenden"],
              ["Specify a duration in days", "Dauer in Tagen festlegen"],
            ],
          ],
        ),
      ],
    },
  ],
]);

export function catalogueContinuation(
  topic: string,
  value: string,
  current: Record<string, unknown>,
  pending: Dialogue["questions"],
  language: AssistantLanguage,
) {
  const flow = flows.get(topic);
  if (
    !flow ||
    !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,99}$/.test(value) ||
    flow.roots.some((root) => current[root] != null) ||
    (pending.length &&
      (pending.length !== 1 ||
        pending[0]?.path !== flow.path ||
        pending[0]?.answerType !== "catalogue"))
  )
    return;
  const region = catalogueQuestionRegion(flow.path, current);
  const field = catalogueField(flow.path);
  if (
    !field ||
    (region !== "eu01" && region !== "eu02") ||
    current.region !== region
  )
    return;
  return {
    region,
    path: flow.path,
    resolve(
      catalogues: AssistantCatalogueContext,
      message: string,
    ): Dialogue | undefined {
      const snapshots = catalogues.regions.filter(
        (entry) => entry.region === region,
      );
      if (snapshots.length !== 1) return;
      const snapshot = snapshots[0]!;
      const product = snapshot.products[field];
      if (
        product?.status !== "available" ||
        product.truncated ||
        product.totalOptions !== product.options.length ||
        product.options.filter((o) => o.value === value).length !== 1
      )
        return;
      const identifiers = new Set(
        message.match(/[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*/g),
      );
      if (
        !identifiers.has(value) ||
        product.options.some(
          (option) => option.value !== value && identifiers.has(option.value),
        )
      )
        return;
      let questions = flow.questions;
      if (field === "observabilityPlans") {
        const limits = observabilityPlanCapabilities(value, {
          region,
          fetchedAt: snapshot.fetchedAt ?? "",
          observabilityPlans: product,
        });
        questions = questions.filter(([path]) => {
          if (path === "observability") return limits.source === "unknown";
          if (path === "observability.logs_retention_days")
            return limits.logsRetention === true;
          if (path === "observability.traces_retention_days")
            return limits.tracesRetention === true;
          if (path === "observability.metrics_retention_days")
            return limits.metricsRetention === true;
          return true;
        });
      }
      const en = language === "en";
      return ensureDraftNotice(
        validateDialogue(
          {
            explanation: en
              ? `I’ll keep ${value} as your choice for ${region}. These questions will help shape the draft.`
              : `Ich merke mir ${value} für ${region}. Mit diesen Angaben können wir den Entwurf vorbereiten.`,
            references: [topic],
            changes: [],
            questions: questions.map(([path, english, german, options]) => ({
              path,
              text: en ? english : german,
              answerType: "requirements",
              options: options?.map((pair) => pair[en ? 0 : 1]) ?? [],
            })),
          },
          [topic],
        ),
        language,
      );
    },
  } as const;
}
