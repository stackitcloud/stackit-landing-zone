import { expect, it } from "vitest";
import { platformStatus } from "../apps/web/src/components/platform-activity.js";

const item = { id: "one", revision: 2, stateKeys: ["first"] };
const preparations = [
  { id: "p", manifest: { source: { configurationId: "one", revision: 2 } } },
];
it.each([
  ["plan", "planning", false, "plan"],
  ["plan", "succeeded", false, "plan"],
  ["plan", "succeeded", true, "apply"],
  ["apply", "failed", false, "apply"],
  ["apply", "applying", false, "apply"],
  ["apply", "succeeded", false, "overview"],
] as const)(
  "opens the relevant step for %s / %s (apply allowed %s)",
  (operation, status, applyAllowed, step) => {
    const runs = [{ operation, status, applyAllowed, preparationId: "p" }];
    expect(
      platformStatus(item, { runs, preparations, retirements: [] }).step,
    ).toBe(step);
  },
);
it("separates configurations, handles older revisions and prioritizes active retirement", () => {
  const runs = [
    {
      operation: "plan",
      status: "succeeded",
      applyAllowed: true,
      preparationId: "p",
    },
  ];
  const activity = {
    runs,
    preparations,
    retirements: [
      { stateKey: "second", phase: "RETIRING", createdAt: "2026-01-01" },
    ],
  };
  expect(platformStatus({ ...item, id: "another" }, activity).step).toBe(
    "editor",
  );
  expect(platformStatus({ ...item, revision: 3 }, activity).step).toBe(
    "editor",
  );
  expect(platformStatus(item, activity).step).toBe("apply");
  expect(
    platformStatus({ ...item, stateKeys: ["second"] }, activity).step,
  ).toBe("retire");
  expect(
    platformStatus(item, {
      ...activity,
      runs: [{ ...runs[0]!, expiresAt: "2020-01-01" }],
    }).step,
  ).toBe("plan");
});
