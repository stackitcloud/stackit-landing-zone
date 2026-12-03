// The deployment package contains only the pinned runtime and public browser files.
import { createServer } from "node:http";
import { createReadStream, readFileSync, readdirSync, statSync } from "node:fs";
import { extname, join } from "node:path";
import { pipeline } from "node:stream/promises";
import { pathToFileURL } from "node:url";

export function uiServer(root, routes) {
  const files = new Map();
  function index(directory, prefix) {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      if (entry.name.startsWith(".")) continue;
      const path = join(directory, entry.name);
      const url = prefix + "/" + entry.name;
      if (entry.isDirectory()) index(path, url);
      else if (entry.isFile())
        files.set(url, { path, size: statSync(path).size });
    }
  }
  index(root, "");
  const html = files.get("/index.html");
  if (!html) throw new Error("Missing UI entry point");
  const spa = new Set(["/", ...routes]);
  const mime = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript",
    ".css": "text/css",
    ".json": "application/json",
    ".svg": "image/svg+xml",
    ".woff2": "font/woff2",
    ".png": "image/png",
    ".ico": "image/x-icon",
  };
  return createServer(async (req, res) => {
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "no-store");
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.writeHead(405, { Allow: "GET, HEAD" }).end();
      return;
    }
    const path = req.url.split("?")[0];
    if (path === "/ui-healthz") {
      res
        .writeHead(200, { "Content-Type": "application/json" })
        .end('{"service":"landing-zone-configurator-ui","status":"ok"}');
      return;
    }
    const file = spa.has(path) ? html : files.get(path);
    if (!file) {
      res.writeHead(404).end();
      return;
    }
    if (path.startsWith("/assets/"))
      res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    res.writeHead(200, {
      "Content-Type": mime[extname(file.path)] ?? "application/octet-stream",
      "Content-Length": file.size,
    });
    if (req.method === "HEAD") res.end();
    else
      await pipeline(createReadStream(file.path), res).catch(() =>
        res.destroy(),
      );
  });
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const server = uiServer(
    "public",
    JSON.parse(readFileSync("routes.json", "utf8")),
  );
  server.listen(
    Number(process.env.PORT ?? 8080),
    process.env.HOST ?? "0.0.0.0",
  );
  for (const signal of ["SIGTERM", "SIGINT"])
    process.once(signal, () => server.close());
}
