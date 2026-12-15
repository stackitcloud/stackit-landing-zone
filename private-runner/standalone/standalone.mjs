// One dedicated host, one private repository, one disposable test object.
import {
  mkdir,
  readFile,
  readdir,
  writeFile,
  rename,
  rm,
  rmdir,
  stat,
} from "node:fs/promises";
import { createHash } from "node:crypto";
const root = "/var/lib/lza-private-state";
const pending = root + "/pending.json";
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const action = process.env.OPERATION;
const sha = process.env.GITHUB_SHA;
const read = async (name) =>
  (await readFile("/run/lza-cycle/" + name, "utf8")).trim();
let binding, namespace;
export async function begin() {
  const info = await stat(root);
  if (
    info.uid !== 10001 ||
    (info.mode & 0o777) !== 0o700 ||
    !["plan", "destroy", "apply"].includes(action) ||
    !/^[a-f0-9]{40}$/.test(sha) ||
    process.env.GITHUB_REF !== "refs/heads/main"
  )
    throw Error("Invalid standalone target");
  await mkdir(root + "/busy");
}
export const end = () => rmdir(root + "/busy");
export async function post(phase, payload) {
  if (phase === "claim") {
    namespace = payload.namespace;
    const owner = hash(JSON.stringify([payload.ca, await read("hostname"), namespace ?? null]));
    const entries = await readdir(root);
    if (!entries.includes("owner")) {
      if (entries.some((name) => name !== "busy" && name !== "lost+found"))
        throw Error("Review unbound standalone state before use");
      await writeFile(root + "/owner", owner, { mode: 0o600, flag: "wx" });
    }
    if ((await readFile(root + "/owner", "utf8")) !== owner)
      throw Error("Standalone cluster or namespace changed");
    binding = hash(
      JSON.stringify({ ...payload, sha, host: await read("hostname") }),
    );
    if (action !== "apply") {
      await rm(pending, { force: true });
      return { action };
    }
    const plan = JSON.parse(await readFile(pending, "utf8"));
    if (
      plan.binding !== binding ||
      plan.digest !== process.env.APPROVAL ||
      Date.now() >= plan.expires ||
      hash(Buffer.from(plan.plan, "base64")) !== plan.digest
    )
      throw Error("Invalid approval");
    await rm(pending);
    return { action, plan: plan.plan, digest: plan.digest };
  }
  if (action === "apply") return; // OpenTofu owns the persistent local backend.
  const digest = hash(Buffer.from(payload.plan, "base64"));
  await writeFile(
    pending + ".new",
    JSON.stringify({
      binding,
      digest,
      plan: payload.plan,
      expires: Date.now() + 900000,
    }),
    { mode: 0o600 },
  );
  await rename(pending + ".new", pending);
  console.log(namespace ?? "lza-runner-test/lza-check", payload.change, "SHA-256", digest);
}
