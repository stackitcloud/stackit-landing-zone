// Run after the Dev API and the fixture's federation have been provisioned.
// Only the test signer's public key is published. Never print HTTP response bodies.
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { workloadDiscovery } from "../../app/apps/api/dist/credentials/workload-discovery.js";
import { WorkloadFederation } from "../../app/apps/api/dist/credentials/workload-federation.js";

const origin = "https://lzc-dev-configurator.apps.01.cf.eu01.stackit.cloud";
const issuer = origin + "/auth/workloads";
const [account, pemPath] = process.argv.slice(2);
if (
  !/^lzc-dev-wif-test-[a-z0-9]+@sa\.stackit\.cloud$/.test(account ?? "") ||
  !pemPath
)
  throw new Error(
    "Provide the dedicated Dev fixture account email and its local issuer key path.",
  );

async function publicMetadata(url) {
  const response = await fetch(url, {
    redirect: "error",
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok)
    throw new Error("Dev discovery unavailable: HTTP " + response.status);
  return response.json();
}

const advertised = await publicMetadata(
  issuer + "/.well-known/openid-configuration",
);
if (advertised.issuer !== issuer || advertised.jwks_uri !== issuer + "/jwks")
  throw new Error("Unexpected Dev discovery identity");
const discovery = workloadDiscovery(
  origin,
  JSON.stringify(await publicMetadata(advertised.jwks_uri)),
);
const federation = new WorkloadFederation(
  discovery,
  await readFile(pemPath, "utf8"),
);
const workspace = "34e8956d-a3c8-4086-b455-1d92b597cb98";
const profile = {
  id: "4ac12532-eaf7-4f07-841d-3d79830da0bd",
  serviceAccount: account,
};
if (!(await federation.verifyTrust(workspace, profile)))
  throw new Error("STACKIT rejected the Dev fixture");
if (await federation.verifyTrust(randomUUID(), profile))
  throw new Error("Unexpected workspace accepted");
if (await federation.verifyTrust(workspace, { ...profile, id: randomUUID() }))
  throw new Error("Unexpected profile accepted");
console.log(
  "Verified Dev federation: matching subject accepted; other workspace and profile rejected.",
);

if (process.env.LZC_TEST_TOFU && process.env.LZC_TEST_PROVIDER_MIRROR) {
  const { execFile } = await import("node:child_process");
  const { promisify } = await import("node:util");
  const { mkdtemp, copyFile, writeFile, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join, resolve } = await import("node:path");
  const run = promisify(execFile);
  const tofu = resolve(process.env.LZC_TEST_TOFU);
  const mirror = resolve(process.env.LZC_TEST_PROVIDER_MIRROR);
  const work = await mkdtemp(join(tmpdir(), "lzc-dev-federation-"));
  try {
    await copyFile(
      new URL("./read-self/main.tf", import.meta.url),
      join(work, "main.tf"),
    );
    const assertionPath = join(work, "workload.jwt");
    const env = {
      PATH: "/usr/bin:/bin",
      HOME: work,
      TF_IN_AUTOMATION: "1",
      CHECKPOINT_DISABLE: "1",
      STACKIT_USE_OIDC: "true",
      STACKIT_SERVICE_ACCOUNT_EMAIL: account,
      STACKIT_FEDERATED_TOKEN_FILE: assertionPath,
    };
    await run(
      tofu,
      ["init", "-backend=false", "-input=false", "-plugin-dir=" + mirror],
      { cwd: work, env, timeout: 60000 },
    );
    await writeFile(
      assertionPath,
      await federation.issueAssertion(workspace, profile.id),
      { mode: 0o600, flag: "wx" },
    );
    const { stdout } = await run(tofu, ["plan", "-input=false", "-no-color"], {
      cwd: work,
      env,
      timeout: 60000,
    });
    if (!/verified_self\s*=\s*true/.test(stdout)) throw Error("missing-self");
    console.log(
      "Verified read-only OpenTofu plan with the real provider and federated identity.",
    );
  } catch (error) {
    // A provider diagnostic can include request details. Report only known status classes.
    const diagnostic = typeof error.stderr === "string" ? error.stderr : "";
    const status = diagnostic.match(/\b(401|403|404)\b/)?.[1];
    throw new Error(
      "Dev read-only provider plan failed" +
        (status ? " (HTTP " + status + ")" : ""),
    );
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}
