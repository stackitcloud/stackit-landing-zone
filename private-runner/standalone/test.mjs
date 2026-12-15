import { readFileSync, chmodSync } from "node:fs";
import { createServer, connect } from "node:net";
import { execFileSync } from "node:child_process";

import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import assert from "node:assert/strict";
import {testIssuer} from "../cycle/test-issuer.mjs";
const ip = readFileSync("ip", "utf8").trim();
const finishIssuer=await testIssuer(ip);
const git = JSON.parse(readFileSync("git.json"));
const bridge = createServer((s) => {
  const upstream = connect(6443, ip);
  upstream.on("error", () => s.destroy());
  s.on("error", () => upstream.destroy());
  s.pipe(upstream).pipe(s);
});
bridge.listen("share/api.sock");
await once(bridge, "listening");
chmodSync("share/api.sock", 0o666);
async function api(path, body) {
  const res = await fetch(
    git.host + "/api/v1/repos/fixture/qualification/actions/" + path,
    {
      redirect: "error",
      headers: {
        authorization: "token " + git.token,
        "Content-Type": "application/json",
      },
      method: body ? "POST" : "GET",
      body: body ? JSON.stringify(body) : undefined,
    },
  );
  assert(res.ok, "Git status " + res.status);
  if (!body) return (await res.json()).workflow_runs[0];
}
async function run(operation, approval = "", expected = "success") {
  const old = await api("runs");
  await api("workflows/standalone.yml/dispatches", {
    ref: "main",
    inputs: { operation, approval },
  });
  for (let n = 0; n < 100; n++) {
    await delay(1000);
    const latest = await api("runs");
    if (
      latest &&
      latest.id !== old?.id &&
      ["failure", "success", "cancelled", "skipped"].includes(latest.status)
    ) {
      assert.equal(latest.status, expected, operation + " " + latest.status);
      console.log(operation, expected);
      return;
    }
  }
  throw Error("Workflow timeout");
}
try {
  for (const operation of ["plan", "destroy"]) {
    await run(operation);
    const digest = execFileSync(
      "docker",
      [
        "run",
        "--rm",
        "--network",
        "none",
        "--user",
        "10001",
        "-v",
        process.cwd() + "/state:/data:ro",
        "ubuntu:22.04",
        "grep",
        "-oE",
        '"digest":"[0-9a-f]{64}"',
        "/data/pending.json",
      ],
      { encoding: "utf8" },
    ).split('"')[3];
    if (operation === "plan") await run("apply", "0".repeat(64), "failure");
    await run("apply", digest);
    if (operation === "plan") {
      execFileSync("docker", [
        "exec",
        process.env.KUBE_NAME,
        "/k3s",
        "kubectl",
        "--kubeconfig=/etc/rancher/k3s/k3s.yaml",
        "--server=https://" + ip + ":6443",
        ...(process.env.NAMESPACE_TEST==="1"?["get","namespace","lza-private-demo"]:["-n",
        "lza-runner-test",
        "get",
        "configmap",
        "lza-check"]),
      ]);
      await run("apply", digest, "failure");
    }
  }
} finally {
  finishIssuer(4);
  bridge.close();
}
