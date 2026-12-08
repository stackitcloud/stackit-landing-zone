import { expect, it } from "vitest";
import { inspectionFailure } from "../apps/api/src/plans/inspection-error.js";

it.each([
  [{ code: "ENOSPC" }, "disk"],
  [{ code: "EACCES" }, "permission"],
  [
    { stderr: "Required plugins are not installed PRIVATE_SENTINEL" },
    "providers",
  ],
  [{ stderr: "Failed to decode resource PRIVATE_SENTINEL" }, "schema"],
  [
    {
      stderr:
        "plan file was created by a different version of OpenTofu PRIVATE_SENTINEL",
    },
    "engine",
  ],
  [{ stderr: "PRIVATE_SENTINEL" }, "render"],
])("never exposes a native error body or cause", (native, reason) => {
  const result = inspectionFailure("render", native);
  expect(result.reason).toBe(reason);
  expect(result.message).toBe("Plan output unavailable");
  expect(result.cause).toBeUndefined();
  expect(JSON.stringify(result)).not.toContain("PRIVATE_SENTINEL");
});
