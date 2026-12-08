import { createHash, X509Certificate } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { request } from "node:https";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { rootCertificates } from "node:tls";
import { expect, it } from "vitest";
import {
  assertFirewallPolicyPlan,
  firewallPolicyProxy,
  openFirewallPolicy,
} from "../apps/worker/src/firewall-policy.js";

it("keeps appliance replacement separate from a policy operation authenticated to the existing control plane", () => {
  const server = {
    address: 'module.connectivity[0].stackit_server.firewall["default"]',
    type: "stackit_server",
    change: { actions: ["no-op"] },
  };
  expect(() =>
    assertFirewallPolicyPlan({ resource_changes: [server] }),
  ).not.toThrow();
  for (const actions of [["create"], ["delete"], ["delete", "create"]])
    expect(() =>
      assertFirewallPolicyPlan({
        resource_changes: [{ ...server, change: { actions } }],
      }),
    ).toThrow("firewall_policy_infrastructure_change");
  expect(() =>
    assertFirewallPolicyPlan({
      resource_changes: [
        {
          ...server,
          type: "stackit_public_ip",
          change: { actions: ["delete", "create"] },
        },
      ],
    }),
  ).toThrow("firewall_policy_infrastructure_change");
  expect(() => assertFirewallPolicyPlan({})).toThrow(
    "firewall_policy_plan_invalid",
  );
});

it.each([false, true])(
  "uses verified local TLS and revokes only its own key, including HA peer: %s",
  async (ha) => {
    const work = await mkdtemp(join(tmpdir(), "lzc-firewall-proxy-"));
    const endpoint = "https://203.0.113.1";
    const pinDirectory = join(work, "appliance-pins");
    let runtime: Awaited<ReturnType<typeof openFirewallPolicy>> | undefined;
    try {
      await mkdir(pinDirectory);
      await mkdir(join(work, "modules/connectivity/scripts"), {
        recursive: true,
      });
      const cert = new X509Certificate(rootCertificates[0]!);
      await writeFile(
        join(
          pinDirectory,
          createHash("sha256").update(endpoint).digest("hex") + ".pem",
        ),
        cert.toString(),
      );
      await writeFile(
        join(work, "lzc-firewall-policy.py"),
        firewallPolicyProxy,
      );
      await writeFile(
        join(work, "modules/connectivity/scripts/initialize-admin.py"),
        String.raw`import base64, json, os
from pathlib import Path
class Session:
    def __init__(self,endpoint):
        self.operations=[]
        self.peer=endpoint.endswith(".2")
        self.keys=[{"id":"unrelated-existing-key"}]
        if self.peer: self.keys.append({"id":base64.b64encode(b"fixture-api-key").decode()})
    def login(self,username,password):
        return username=="fixture-admin" and password=="fixture-password"
    def api(self,path,data):
        self.operations.append(path)
        if path.startswith("addApiKey/"):
            self.keys.append({"id":base64.b64encode(b"fixture-api-key").decode()})
            result={"key":"fixture-api-key","secret":"fixture-api-secret"}
        elif path.startswith("del_api_key/"):
            identifier=path.split("/")[-1]
            self.keys=[key for key in self.keys if key["id"].rstrip("=")!=identifier]
            result={"result":"deleted"}
        else:
            result={"rows":self.keys}
        (Path(os.environ["HOME"])/("fixture-peer-operations.json" if self.peer else "fixture-operations.json")).write_text(json.dumps({"operations":self.operations,"keys":self.keys}))
        return result
`,
      );
      runtime = await openFirewallPolicy(
        work,
        endpoint,
        {
          PATH: "/usr/bin:/bin",
          HOME: work,
          OPNSENSE_PIN_DIRECTORY: pinDirectory,
          TF_VAR_firewall_admin_username: "fixture-admin",
          TF_VAR_firewall_admin_password: "fixture-password",
        },
        ha ? ["https://203.0.113.2"] : [],
      );
      expect(
        JSON.parse(
          runtime.environment.TF_VAR_lzc_runtime_firewall_api_credentials,
        ),
      ).toEqual({
        api_key: "fixture-api-key",
        api_secret: "fixture-api-secret",
      });
      const ca = await readFile(runtime.environment.SSL_CERT_FILE);
      const status = (path: string, authorization?: string) =>
        new Promise<number>((resolve, reject) => {
          const outgoing = request(
            runtime!.environment.TF_VAR_lzc_runtime_firewall_provider_endpoint +
              path,
            {
              ca,
              headers: authorization ? { Authorization: authorization } : {},
            },
            (response) => {
              response.resume();
              resolve(response.statusCode!);
            },
          );
          outgoing.once("error", reject);
          outgoing.end();
        });
      expect(await status("/api/firewall/alias/searchItem")).toBe(401);
      expect(
        await status(
          "/api/auth/user/search",
          "Basic " +
            Buffer.from("fixture-api-key:fixture-api-secret").toString(
              "base64",
            ),
        ),
      ).toBe(403);
      await runtime.close();
      const result = JSON.parse(
        await readFile(join(work, "fixture-operations.json"), "utf8"),
      );
      expect(result.keys).toEqual([{ id: "unrelated-existing-key" }]);
      expect(
        result.operations.filter((path: string) =>
          path.startsWith("del_api_key/"),
        ),
      ).toEqual([
        "del_api_key/" +
          Buffer.from("fixture-api-key").toString("base64").replace(/=+$/, ""),
      ]);
      expect(result.operations).toContain("search_api_key");
      if (ha) {
        const peer = JSON.parse(
          await readFile(join(work, "fixture-peer-operations.json"), "utf8"),
        );
        expect(peer.keys).toEqual([{ id: "unrelated-existing-key" }]);
        expect(
          peer.operations.some((path: string) => path.startsWith("addApiKey/")),
        ).toBe(false);
        expect(
          peer.operations.filter((path: string) =>
            path.startsWith("del_api_key/"),
          ),
        ).toEqual(
          result.operations.filter((path: string) =>
            path.startsWith("del_api_key/"),
          ),
        );
      }
    } finally {
      await runtime?.close();
      await rm(work, { recursive: true, force: true });
    }
  },
  30000,
);
