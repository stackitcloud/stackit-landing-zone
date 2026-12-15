import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { request } from "node:https";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const check = (ok) => {
  if (!ok) throw Error("Namespace verification failed");
};
const group = "rbac.authorization.k8s.io";
const name = "lza-requester";
const label = "stackit.cloud/application-instance";
const hash = (value) => createHash("sha256").update(value).digest("hex");

export async function reconcile(job, call) {
  const { namespace, instance, user, uid } = job;
  check(uuid.test(instance) && namespace === "lza-" + instance);
  check(
    user === undefined ||
      (typeof user === "string" &&
        /^(?!system:)[a-zA-Z0-9@._:/+-]{1,253}$/.test(user)),
  );
  const base = "/api/v1/namespaces";
  const path = base + "/" + namespace;
  let live = await call("GET", path);
  if (!live && job.remove) return { result: "removed" };
  if (!live) {
    check(!uid);
    live = await call("POST", base, {
      apiVersion: "v1",
      kind: "Namespace",
      metadata: { name: namespace, labels: { [label]: instance } },
    });
  } else {
    check(!!uid && uid === live.metadata.uid);
  }
  check(
    live.metadata.name === namespace &&
      live.metadata.labels?.[label] === instance &&
      uuid.test(live.metadata.uid),
  );
  const owned = live.metadata.uid;
  if (job.remove) {
    if (!live.metadata.deletionTimestamp)
      await call("DELETE", path, {
        apiVersion: "v1",
        kind: "DeleteOptions",
        preconditions: { uid: owned },
      });
    for (let i = 0; i < 15; i++) {
      if (!(await call("GET", path))) return { result: "removed" };
      await new Promise((r) => setTimeout(r, 1000));
    }
    throw Error("Removal pending");
  }
  check(!live.metadata.deletionTimestamp);
  if (user) {
    const roleRef = { apiGroup: group, kind: "ClusterRole", name: "view" };
    const subjects = [{ apiGroup: group, kind: "User", name: user }];
    const bindings =
      "/apis/" + group + "/v1/namespaces/" + namespace + "/rolebindings";
    try {
      const binding =
        (await call("GET", bindings + "/" + name)) ??
        (await call("POST", bindings, {
          apiVersion: group + "/v1",
          kind: "RoleBinding",
          metadata: { name, namespace, labels: { [label]: instance } },
          roleRef,
          subjects,
        }));
      check(
        binding.metadata.namespace === namespace &&
          binding.metadata.labels?.[label] === instance &&
          Object.keys(roleRef).every(
            (k) => binding.roleRef[k] === roleRef[k],
          ) &&
          binding.subjects.length === 1 &&
          Object.keys(subjects[0]).every(
            (k) => binding.subjects[0][k] === subjects[0][k],
          ),
      );
      check((await call("GET", path))?.metadata.uid === owned);
    } catch {
      return { result: "failed", uid: owned };
    }
  }
  return { result: "ready", uid: owned };
}

export function client(origin, token, ca) {
  const url = new URL(origin);
  check(
    url.protocol === "https:" &&
      url.origin === origin &&
      token.trim().length > 0,
  );
  return (method, path, data) =>
    new Promise((done, fail) => {
      const req = request(
        url,
        {
          method,
          path,
          ca,
          headers: {
            ...(data
              ? { "content-length": Buffer.byteLength(JSON.stringify(data)) }
              : {}),
            authorization: "Bearer " + token.trim(),
            "content-type": "application/json",
          },
          signal: AbortSignal.timeout(6000),
        },
        (res) => {
          let body = "";
          res.on("data", (chunk) => {
            body += chunk;
            if (body.length > 1000000) req.destroy(Error("Oversize"));
          });
          res.on("error", fail);
          res.on("end", () => {
            try {
              if (method === "GET" && res.statusCode === 404) return done(null);
              if (res.statusCode < 200 || res.statusCode >= 300)
                throw Error(method + " rejected " + res.statusCode);
              done(JSON.parse(body));
            } catch (e) {
              fail(e);
            }
          });
        },
      );
      req.on("error", fail);
      req.end(data && JSON.stringify(data));
    });
}
export async function run(env) {
  const {
    LZC_BINDING: id,
    LZC_ORIGIN: origin,
    KUBE_ORIGIN: kube,
    LZC_EXECUTION: execution,
  } = env;
  check(uuid.test(id) && ["hosted", "private"].includes(execution));
  const file = (key) =>
    readFile(
      resolve(env.LZC_SECRET_DIR || "/run/secrets/lzc-namespace", key),
      "utf8",
    );
  const callback = client(origin, await file("worker-token"));
  const path = "/api/internal/namespaces/" + id;
  const ca = await file("ca.pem");
  const cluster = client(kube, await file("kube-token"), ca);
  const review = await cluster(
    "POST",
    "/apis/authorization.k8s.io/v1/selfsubjectaccessreviews",
    {
      apiVersion: "authorization.k8s.io/v1",
      kind: "SelfSubjectAccessReview",
      spec: { resourceAttributes: { verb: "create", resource: "namespaces" } },
    },
  );
  check(review.status?.allowed === true);
  const { job } = await callback("POST", path, {
    claim: true,
    execution,
    endpoint: kube,
    ca: hash(ca),
  });
  if (!job) return;
  let report = { result: "failed" };
  try {
    check(
      job.ca === hash(ca) &&
        job.execution === execution &&
        job.endpoint === kube,
    );
    report = await reconcile(job, cluster);
  } catch {
    /* Never log API payloads or credentials. */
  }
  await callback("POST", path, {
    instance: job.instance,
    lease: job.lease,
    ...report,
  });
  check(report.result !== "failed");
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  run(process.env).catch(() => {
    console.error("Namespace reconciliation failed");
    process.exitCode = 1;
  });
