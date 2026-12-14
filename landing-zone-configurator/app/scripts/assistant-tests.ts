import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import {
  compileCommonConfiguration,
  exportCommonTfvars,
  readCommonConfiguration,
} from "@lzc/domain";
import { applyAssistantChanges } from "../apps/api/src/assistant/dialogue.js";
import { buildAssistantKnowledge } from "../apps/api/src/assistant/knowledge.js";
import {
  AssistantInferenceError,
  modelServingConfiguration,
} from "../apps/api/src/assistant/model-serving.js";
import { assistantPublicValues } from "../apps/api/src/assistant/service.js";
import {
  assistantScenarioFixture,
  assistantScenarios,
  buildAssistantScenarioInventory,
  validateAssistantScenario,
} from "./assistant-scenarios.js";
import { assistantSourceSha256 } from "./assistant-source-receipt.js";
import {
  assistantTestModel,
  assistantTestRequestIntervalMs,
} from "./assistant-test-model.js";
import { loadLocalModelServingToken } from "./local-assistant-credentials.js";

const inventoryPath = new URL(
  "../../docs/assistant-test-catalogue.json",
  import.meta.url,
);

async function run() {
  const args = process.argv.slice(2);
  const topicIndex = args.indexOf("--topic");
  const caseIndex = args.indexOf("--case");
  const repeatIndex = args.indexOf("--repeat");
  const topic = topicIndex >= 0 ? args[topicIndex + 1] : undefined;
  const caseId = caseIndex >= 0 ? args[caseIndex + 1] : undefined;
  const repetitions = repeatIndex >= 0 ? Number(args[repeatIndex + 1]) : 1;
  const expected = new Set([
    "--check",
    "--generate",
    "--list",
    "--local-credentials",
    "--experiment-low",
    "--topic",
    "--case",
    "--repeat",
  ]);
  if (
    args.filter((arg) => ["--check", "--generate", "--list"].includes(arg))
      .length > 1
  )
    throw new Error("assistant_test_arguments_invalid");
  for (let index = 0; index < args.length; index++) {
    const arg = args[index];
    if (!arg || !expected.has(arg))
      throw new Error("assistant_test_arguments_invalid");
    if (arg === "--topic" || arg === "--case" || arg === "--repeat") index++;
  }
  if (
    (topicIndex >= 0 && !topic) ||
    (caseIndex >= 0 && !caseId) ||
    !Number.isInteger(repetitions) ||
    repetitions < 1 ||
    repetitions > 3 ||
    args.filter((arg) => arg === "--repeat").length > 1 ||
    (topic &&
      topic !== "all" &&
      !assistantScenarios.some((scenario) => scenario.topic === topic)) ||
    (caseId && !assistantScenarios.some((scenario) => scenario.id === caseId))
  )
    throw new Error("assistant_test_arguments_invalid");
  const inventory = buildAssistantScenarioInventory();
  const rendered = `${JSON.stringify(inventory, null, 2)}\n`;
  if (args.includes("--generate")) {
    writeFileSync(inventoryPath, rendered);
    console.log(
      "Generated reviewed field inventory and synthetic scenario catalogue; no AI qualification claimed.",
    );
    return;
  }
  if (readFileSync(inventoryPath, "utf8") !== rendered)
    throw new Error("assistant_test_catalogue_stale");
  const scenarios = assistantScenarios.filter(
    (scenario) =>
      (!topic || topic === "all" || scenario.topic === topic) &&
      (!caseId || scenario.id === caseId),
  );
  if (!scenarios.length) throw new Error("assistant_test_arguments_invalid");
  if (args.includes("--check") || args.includes("--list")) {
    console.log(
      JSON.stringify(
        {
          status: "catalogue-current",
          fields: inventory.topics.reduce(
            (count, entry) => count + entry.fields.length,
            0,
          ),
          topics: inventory.topics.length,
          repetitions,
          cases: scenarios.map(({ id, topic, message }) => ({
            id,
            topic,
            message,
          })),
        },
        null,
        2,
      ),
    );
    return;
  }
  if (
    ["LZC_EXECUTION_ENABLED", "LZC_APPLICATION_EXECUTION_ENABLED"].some(
      (name) => process.env[name] === "true",
    )
  )
    throw new Error("execution_not_allowed");
  const token = args.includes("--local-credentials")
    ? loadLocalModelServingToken()
    : process.env.LZC_MODEL_SERVING_TOKEN;
  if (!token?.trim()) throw new Error("assistant_test_token_required");
  const configuration = modelServingConfiguration({
    ...process.env,
    LZC_MODEL_SERVING_TOKEN: token,
  });
  const experiment = args.includes("--experiment-low");
  if (
    experiment &&
    (!caseId ||
      ![
        "editor-devops-sized-80-followup",
        "editor-devops-sized-80-en",
        "editor-observability",
        "editor-monitoring-retention",
      ].includes(caseId) ||
      configuration.model !== "Qwen/Qwen3.8-27B")
  )
    throw new Error("unsupported_reasoning_experiment");
  const model = assistantTestModel(
    configuration,
    experiment
      ? async (url, init) => {
          if (typeof init?.body !== "string")
            throw new Error("missing_experiment_request");
          const payload = JSON.parse(init.body);
          if (!payload.reasoning_effort)
            throw new Error("unsupported_experiment_model");
          return fetch(url, {
            ...init,
            body: JSON.stringify({ ...payload, reasoning_effort: "low" }),
          });
        }
      : fetch,
  );
  const sourceSha256 = assistantSourceSha256();
  const knowledge = buildAssistantKnowledge();
  let failed = 0;
  console.log(
    JSON.stringify({
      status: "started",
      experiment: experiment ? "low" : undefined,
      model: configuration.model,
      intentModel: configuration.intentModel ?? configuration.model,
      knowledgeSha256: knowledge.sha256,
      suiteSha256: inventory.suiteSha256,
      sourceSha256,
      repetitions,
      total: scenarios.length * repetitions,
      authorizesExecution: false,
    }),
  );
  for (let iteration = 1; iteration <= repetitions; iteration++) {
    for (const scenario of scenarios) {
      const started = Date.now();
      const consultationTrace: unknown[] = [];
      const timings: { phase: string; elapsedMs: number; ok: boolean }[] = [];
      let phase = "fixture";
      try {
        const fixture = assistantScenarioFixture(scenario);
        phase = "model";
        const result = await model.converse(
          {
            engineRevision: knowledge.engineRevision,
            knowledgeSha256: knowledge.sha256,
            groups: knowledge.groups,
          },
          fixture.values,
          fixture.history,
          scenario.message,
          fixture.catalogues,
          [],
          undefined,
          {
            onTiming: ({ phase, elapsedMs, ok }) =>
              timings.push({ phase, elapsedMs: Math.round(elapsedMs), ok }),
            onEvent: (event) => consultationTrace.push(event),
            validateChanges: (changes) => {
              return assistantPublicValues(
                applyAssistantChanges(fixture.draft, changes),
              );
            },
          },
        );
        phase = "validation";
        const checked = validateAssistantScenario(scenario, result);
        phase = "roundtrip";
        const candidate = applyAssistantChanges(
          fixture.draft,
          checked.dialogue.changes,
        );
        const restored = readCommonConfiguration(
          JSON.parse(JSON.stringify(candidate)),
        );
        if (
          !isDeepStrictEqual(
            compileCommonConfiguration(candidate),
            compileCommonConfiguration(restored),
          )
        )
          throw new Error("assistant_roundtrip_failed");
        const exported = exportCommonTfvars(restored);
        if (checked.failures.length) failed++;
        console.log(
          JSON.stringify({
            case: scenario.id,
            topic: scenario.topic,
            iteration,
            status: checked.failures.length ? "failed" : "passed",
            elapsedMs: Date.now() - started,
            consultationTrace,
            timings,
            failures: checked.failures,
            result: checked.dialogue,
            exportBytes: Buffer.byteLength(exported),
            exportSha256: createHash("sha256").update(exported).digest("hex"),
          }),
        );
      } catch (error) {
        failed++;
        console.log(
          JSON.stringify({
            case: scenario.id,
            topic: scenario.topic,
            iteration,
            status: "failed",
            phase,
            elapsedMs: Date.now() - started,
            consultationTrace,
            timings,
            reason:
              error instanceof AssistantInferenceError
                ? error.reason
                : "scenario_validation_failed",
            ...(error instanceof AssistantInferenceError && error.transportCode
              ? { transportCode: error.transportCode }
              : {}),
            ...(error instanceof AssistantInferenceError
              ? {
                  phase: error.phase,
                  upstreamCause: error.upstreamCause,
                  validationIssues: error.validationIssues,
                }
              : {}),
          }),
        );
      }
    }
  }
  console.log(
    JSON.stringify({
      status: failed ? "failed" : "passed",
      qualification: experiment
        ? "experiment-only-low"
        : "synthetic-smoke-and-regression-only",
      sourceSha256,
      model: configuration.model,
      intentModel: configuration.intentModel ?? configuration.model,
      requestIntervalMs: assistantTestRequestIntervalMs,
      knowledgeSha256: knowledge.sha256,
      suiteSha256: inventory.suiteSha256,
      engineRevision: knowledge.engineRevision,
      repetitions,
      total: scenarios.length * repetitions,
      passed: scenarios.length * repetitions - failed,
      failed,
      authorizesExecution: false,
    }),
  );
  if (failed) process.exitCode = 1;
}

run().catch((error: unknown) => {
  const reasons = new Set([
    "assistant_test_arguments_invalid",
    "assistant_test_catalogue_stale",
    "assistant_test_token_required",
    "assistant_model_configuration_invalid",
    "private_file_required",
    "original_key_required",
    "token_output_required",
    "execution_not_allowed",
  ]);
  console.error(
    JSON.stringify({
      status: "blocked",
      reason:
        error instanceof Error && reasons.has(error.message)
          ? error.message
          : "assistant_test_setup_failed",
    }),
  );
  process.exitCode = 1;
});
