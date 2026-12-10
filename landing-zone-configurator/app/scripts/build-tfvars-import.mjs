import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = new URL("../../tools/hcl-adapter/", import.meta.url);
const output = new URL("../apps/api/assets/hcl-import", import.meta.url);
const result = spawnSync(
  "go",
  [
    "build",
    "-mod=readonly",
    "-trimpath",
    "-buildvcs=false",
    "-o",
    fileURLToPath(output),
    ".",
  ],
  {
    cwd: root,
    env: { ...process.env, CGO_ENABLED: "0" },
    stdio: "inherit",
  },
);
if (result.error || result.status !== 0) {
  console.error(
    "Could not build the pinned HCL import adapter. Install the Go toolchain used by CI.",
  );
  process.exit(1);
}
