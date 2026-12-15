import { chmodSync } from "node:fs";
import { createServer } from "node:net";
import { execFileSync } from "node:child_process";
import { once } from "node:events";
import assert from "node:assert/strict";
export async function testIssuer(ip) {
  const identities = new Set();
  const server = createServer((socket) => {
    const jwt = execFileSync("docker", [
      "exec", process.env.KUBE_NAME, "/k3s", "kubectl",
      "--kubeconfig=/etc/rancher/k3s/k3s.yaml", "--server=https://" + ip + ":6443",
      "--as=lza-issuer", "-n", "lza-runner-test", "create", "token", "cycle", "--duration=15m",
    ],{encoding:"utf8"}).trim();
    assert(!identities.has(jwt),"token reused");
    identities.add(jwt);
    socket.end(jwt);
  });
  server.listen("share/token.sock");
  await once(server,"listening");
  chmodSync("share/token.sock",0o666);
  return (expected) => {
    server.close();
    if (expected === undefined) return;
    assert.equal(identities.size,expected);
    console.log("Distinct short-lived job tokens",expected);
  };
}
