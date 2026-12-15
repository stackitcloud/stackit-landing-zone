import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { connect, createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { clusterBridge } from "./bridge.mjs";

test("only CONNECT to the configured Kubernetes authority reaches the socket", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "ske-"));
  const path = join(dir, "api.sock");
  let connections = 0;
  const target = createServer((client) => {
    connections++;
    client.end("pinned");
  });
  const bridge = clusterBridge("api.test.internal", path);
  t.after(async () => {
    bridge.close();
    target.close();
    await rm(dir, { recursive: true, force: true });
  });
  target.listen(path);
  await once(target, "listening");
  bridge.listen(0, "127.0.0.1");
  await once(bridge, "listening");
  async function send(request) {
    const client = connect(bridge.address().port, "127.0.0.1");
    client.write(request + " HTTP/1.1\r\nHost: api.test.internal\r\nConnection: close\r\n\r\n");
    let result = "";
    for await (const chunk of client) result += chunk;
    return result;
  }
  assert.match(await send("GET /"), /^HTTP\/1.1 403/);
  assert.equal(await send("CONNECT other.internal:443"), "");
  assert.equal(await send("CONNECT api.test.internal:80"), "");
  assert.equal(connections, 0);
  assert.equal(await send("CONNECT api.test.internal:443"), "HTTP/1.1 200 Connection Established\r\n\r\npinned");
  assert.equal(connections, 1);
});
