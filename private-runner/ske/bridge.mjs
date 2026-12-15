import { createServer } from "node:http";
import { connect } from "node:net";

// Preserve SKE's Host header and SNI. Only the pinned Unix socket is reachable.
export function clusterBridge(host, socket) {
  const server = createServer((_, res) => {
    res.writeHead(403);
    res.end();
  });
  server.on("connect", (req, client, head) => {
    if (req.url !== host + ":443" || head.length) return client.destroy();
    const upstream = connect(socket, () => {
      client.write("HTTP/1.1 200 Connection Established\r\n\r\n");
      client.pipe(upstream).pipe(client);
    });
    client.on("error", () => upstream.destroy());
    upstream.on("error", () => client.destroy());
    client.on("close", () => upstream.destroy());
    upstream.on("close", () => client.destroy());
  });
  return server;
}
