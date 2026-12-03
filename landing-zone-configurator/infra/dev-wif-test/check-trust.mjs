// Run after the Dev API and the fixture's federation have been provisioned.
// Only the test signer's public key is published. Never print HTTP response bodies.
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { workloadDiscovery } from "../../app/apps/api/dist/credentials/workload-discovery.js";
import { WorkloadFederation } from "../../app/apps/api/dist/credentials/workload-federation.js";

const origin = "https://lzc-dev-configurator.apps.01.cf.eu01.stackit.cloud";
const issuer = origin + "/auth/workloads";
const [account, pemPath] = process.argv.slice(2);
if (!/^lzc-dev-wif-test-[a-z0-9]+@sa\.stackit\.cloud$/.test(account ?? "") || !pemPath)
  throw new Error("Provide the dedicated Dev fixture account email and its local issuer key path.");

async function publicMetadata(url) {
  const response = await fetch(url, {redirect:"error", signal:AbortSignal.timeout(15000)});
  if (!response.ok) throw new Error("Dev discovery unavailable: HTTP " + response.status);
  return response.json();
}

const advertised = await publicMetadata(issuer + "/.well-known/openid-configuration");
if (advertised.issuer !== issuer || advertised.jwks_uri !== issuer + "/jwks")
  throw new Error("Unexpected Dev discovery identity");
const discovery = workloadDiscovery(origin, JSON.stringify(await publicMetadata(advertised.jwks_uri)));
const federation = new WorkloadFederation(discovery, await readFile(pemPath, "utf8"));
const workspace = "34e8956d-a3c8-4086-b455-1d92b597cb98";
const profile = { id:"4ac12532-eaf7-4f07-841d-3d79830da0bd", serviceAccount:account };
if (!await federation.verifyTrust(workspace, profile)) throw new Error("STACKIT rejected the Dev fixture");
if (await federation.verifyTrust(randomUUID(), profile)) throw new Error("Unexpected workspace accepted");
if (await federation.verifyTrust(workspace, {...profile,id:randomUUID()})) throw new Error("Unexpected profile accepted");
console.log("Verified Dev federation: matching subject accepted; other workspace and profile rejected.");
