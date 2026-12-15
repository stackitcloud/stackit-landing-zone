import { request } from "node:https";

export function expectedUid(state, name) {
  if (!state) return;
  if (state.version !== 4 || !Array.isArray(state.resources))
    throw Error("Invalid private state");
  if (!state.resources.length) return;
  const [resource] = state.resources;
  const attributes = resource.instances?.[0]?.attributes;
  const uid = attributes?.metadata?.[0]?.uid;
  if (state.resources.length !== 1 || resource.module || resource.mode !== "managed" ||
      resource.type !== "kubernetes_namespace_v1" || resource.name !== "landing_zone" ||
      resource.instances.length !== 1 || attributes?.id !== name ||
      typeof uid !== "string" || !uid) throw Error("Unexpected namespace state");
  return uid;
}

export function checkIdentity(expected, name, live) {
  if (!expected || live?.metadata?.name !== name || live.metadata.uid !== expected ||
      live.metadata.deletionTimestamp) throw Error("Namespace identity changed");
}

export async function verifyNamespace(state, name, connection) {
  const expected = expectedUid(state, name);
  if (!expected) return;
  const live = await new Promise((resolve, reject) => {
    const req = request({
      ...connection, path: "/api/v1/namespaces/" + name, timeout: 10000,
    }, (response) => {
      let body = "";
      response.on("error", reject);
      response.on("data", chunk => {
        body += chunk;
        if (body.length > 1000000) req.destroy(Error("Oversize"));
      });
      response.on("end", () => {
        try {
          if (response.statusCode !== 200) throw Error("Namespace unavailable");
          resolve(JSON.parse(body));
        } catch (error) { reject(error); }
      });
    });
    req.on("timeout", () => req.destroy(Error("Timeout")));
    req.on("error", reject);
    req.end();
  });
  checkIdentity(expected,name,live);
}
