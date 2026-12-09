// Validate the installed native builds in private copies of the original sources.
import { cp, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { prepareNativeProviderLock } from "./native-runtime.mjs";

const root = resolve(dirname(new URL(import.meta.url).pathname), "..");
const scratch = await mkdtemp(join(tmpdir(), "lzc-native-check-"));
try {
  const config = join(scratch, "mirror.tfrc");
  const path = JSON.stringify(join(root, "providers")).replaceAll("${", "$${").replaceAll("%{", "%%{");
  await writeFile(config, `provider_installation {\n filesystem_mirror {\n path = ${path}\n }\n}\ndisable_checkpoint = true\n`, { flag: "wx", mode: 0o600 });
  for (const [index, relative] of process.argv.slice(2).entries()) {
    if (!/^(accelerator|application-src\/application|retirement-src\/retirement|application-sources\/[0-9a-f]{40}\/application)$/.test(relative))
      throw Error("Unreviewed native validation source");
    const source = resolve(root, relative);
    const target = join(scratch, String(index));
    const parent = relative === "accelerator" ? source : dirname(source);
    await cp(parent, target, { recursive: true, filter: (p) => basename(p) !== "firewall-image.qcow2" });
    const work = relative === "accelerator" ? target : join(target, basename(source));
    await prepareNativeProviderLock(root, work);
    const env = { PATH: "/usr/bin:/bin", TF_CLI_CONFIG_FILE: config, TF_IN_AUTOMATION: "true", CHECKPOINT_DISABLE: "1" };
    for (const args of [["init", "-backend=false", "-input=false", "-lockfile=readonly", "-no-color"], ["validate", "-no-color"]])
      execFileSync(join(root, "tools/tofu"), args, { cwd: work, env, timeout: 180000, stdio: "inherit" });
  }
} finally {
  await rm(scratch, { recursive: true, force: true });
}
