import assert from "node:assert/strict";
import test from "node:test";
import { scalingBounds } from "./autoscaling.mjs";
import { rollingDeploymentBudgetMs } from "./rolling-budget.mjs";

test("the production API budget covers sequential HA cold starts", () => {
  const prod = { LZC_ENVIRONMENT: "lzc-prod" };
  assert.equal(rollingDeploymentBudgetMs("api", scalingBounds("api", prod).min), 50 * 60_000);
  assert.equal(rollingDeploymentBudgetMs("ui", scalingBounds("ui", prod).min), 20 * 60_000);
  assert.equal(rollingDeploymentBudgetMs("api", scalingBounds("api", { LZC_ENVIRONMENT: "lzc-dev" }).min), 20 * 60_000);
});

test("larger configured replica counts retain a finite monotonic deadline", () => {
  for (const component of ["api", "ui"]) {
    let previous = 0;
    for (const replicas of [1, 2, 3, 4, 6, 20, Number.MAX_SAFE_INTEGER]) {
      const actual = rollingDeploymentBudgetMs(component, replicas);
      assert(actual >= previous && actual >= 20 * 60_000 && actual <= 60 * 60_000);
      previous = actual;
    }
  }
});

test("invalid component/counts cannot remove the deployment deadline", () => {
  for (const replicas of [0, -1, 1.5, "3", NaN, Infinity, undefined])
    assert.throws(() => rollingDeploymentBudgetMs("api", replicas), /Invalid/);
  assert.throws(() => rollingDeploymentBudgetMs("runner", 3), /Invalid/);
});
