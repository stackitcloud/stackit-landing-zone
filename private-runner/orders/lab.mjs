import { readFileSync } from "node:fs";
import { strict as assert } from "node:assert";
import { execFileSync } from "node:child_process";
import { client, reconcile } from "./reconcile.mjs";
const args = process.argv.slice(2);
const call = client(
  "https://" + args[0] + ":6443",
  readFileSync(0, "utf8"),
  readFileSync(args[1]),
);
const can = (subject, namespace, verb, resource) =>
  execFileSync(
    "docker",
    [
      "exec",
      process.env.KUBE_NAME,
      "/k3s",
      "kubectl",
      "--kubeconfig=/etc/rancher/k3s/k3s.yaml",
      "--server=https://" + args[0] + ":6443",
      "auth",
      "can-i",
      verb,
      resource,
      "-n",
      namespace,
      "--as=" + subject,
    ],
    { encoding: "utf8" },
  ).trim() === "yes";
const instance = "60000000-0000-4000-8000-000000000001";
const namespace = "lza-" + instance;
const input = { instance, namespace, user: "test-owner" };
const created = await reconcile(input, call);
assert.equal(created.result, "ready");
for (let i = 0; i < 30; i++) {
  try {
    if (can(input.user, namespace, "get", "pods")) break;
  } catch {}
  await new Promise((r) => setTimeout(r, 500));
}
assert.equal(can(input.user, namespace, "get", "pods"), true);
for (const [ns, verb, resource] of [
  [namespace, "get", "secrets"],
  ["default", "get", "pods"],
  [namespace, "create", "deployments"],
]) {
  assert.throws(
    () => can(input.user, ns, verb, resource),
    (e) => e.status === 1 && e.stdout.trim() === "no",
  );
}
await assert.rejects(
  reconcile({ ...input, remove: true, uid: instance }, call),
);
assert.deepEqual(
  await reconcile({ ...input, uid: created.uid }, call),
  created,
);
assert.equal(
  (await reconcile({ ...input, uid: created.uid, remove: true }, call)).result,
  "removed",
);
assert.equal(await call("GET", "/api/v1/namespaces/" + namespace), null);
console.log("Namespace access and UID-bound cleanup verified");
