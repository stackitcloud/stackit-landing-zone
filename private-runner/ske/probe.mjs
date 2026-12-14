// The job has loopback only. TLS terminates at the SKE API, never at the socket.
import { createServer, connect } from "node:net";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { copyFile, readFile, writeFile } from "node:fs/promises";
import { prepareNativeProviderLock } from "/home/vcap/app/tools/native-runtime.mjs";

const app = "/home/vcap/app";
const dir = "/tmp";
if (process.getuid() !== 10001) throw Error("Unexpected job identity");
await copyFile("/run/lza-ske/probe.tf", dir + "/main.tf");
const lock = dir + "/.terraform.lock.hcl";
await copyFile(app + "/accelerator/.terraform.lock.hcl", lock);
await prepareNativeProviderLock(app, dir);
const block = (await readFile(lock, "utf8")).match(
  /^provider "[^"]+\/hashicorp\/kubernetes" \{[^}]+\}/m,
);
if (!block) throw Error("Missing Kubernetes lock");
await writeFile(lock, block[0] + "\n");

const bridge = createServer((client) => {
  const upstream = connect("/run/lza-ske/api.sock");
  client.on("error", () => upstream.destroy());
  upstream.on("error", () => client.destroy());
  client.on("close", () => upstream.destroy());
  upstream.on("close", () => client.destroy());
  client.pipe(upstream).pipe(client);
});
bridge.listen(0, "127.0.0.1");
await once(bridge, "listening");
try {
  for (const args of [
    ["init", "-lockfile=readonly"],
    ["plan", "-detailed-exitcode", "-var=port=" + bridge.address().port],
  ]) {
    const child = spawn(app + "/tools/tofu", [...args, "-no-color", "-input=false"], {
      cwd: dir, timeout: 90000, stdio: "ignore",
      env: { HOME: dir, TF_CLI_CONFIG_FILE: app + "/runner.tfrc", CHECKPOINT_DISABLE: "1" },
    });
    const [code] = await once(child, "exit");
    if (code !== 0) throw Error("SKE read-only check failed during " + args[0]);
    console.log("OpenTofu " + args[0] + " succeeded");
  }
} finally {
  bridge.close();
}
