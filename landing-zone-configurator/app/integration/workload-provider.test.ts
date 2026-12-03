import { execFile } from "node:child_process";
import { generateKeyPairSync, randomUUID } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { jwtVerify, SignJWT } from "jose";
import { expect, it } from "vitest";

const execute = promisify(execFile);
const tofu = process.env.LZC_TEST_TOFU;
const mirror = process.env.LZC_TEST_PROVIDER_MIRROR;

it.skipIf(!tofu || !mirror)(
  "uses the packaged provider with a federated token file and no service-account key",
  async () => {
    const work = await mkdtemp(join(tmpdir(), "lzc-wif-provider-"));
    const projectId = randomUUID();
    const account = "test@sa.stackit.cloud";
    const { publicKey, privateKey } = generateKeyPairSync("rsa", {
      modulusLength: 2048,
    });
    const issuer = "https://issuer.example.org/auth/workloads";
    const audience = "sts.accounts.stackit.cloud";
    const subject = `lzc:workspace:${randomUUID()}:profile:${randomUUID()}`;
    const token = await new SignJWT({})
      .setProtectedHeader({ alg: "RS256" })
      .setIssuer(issuer)
      .setSubject(subject)
      .setAudience(audience)
      .setIssuedAt()
      .setExpirationTime("2m")
      .sign(privateKey);
    let exchanges = 0,
      reads = 0;
    const server = createServer(async (req, res) => {
      res.setHeader("Content-Type", "application/json");
      try {
        if (req.method === "POST" && req.url === "/token") {
          let body = "";
          for await (const chunk of req) body += chunk;
          const params = new URLSearchParams(body);
          expect(params.get("client_id")).toBe(account);
          expect(params.get("grant_type")).toBe("client_credentials");
          expect(params.get("client_assertion_type")).toBe(
            "urn:schwarz:params:oauth:client-assertion-type:workload-jwt",
          );
          await jwtVerify(params.get("client_assertion")!, publicKey, {
            issuer,
            subject,
            audience,
            algorithms: ["RS256"],
          });
          exchanges++;
          res.end(
            JSON.stringify({
              access_token: "fixture-bearer",
              token_type: "Bearer",
              expires_in: 3600,
            }),
          );
          return;
        }
        if (
          req.method === "GET" &&
          req.url?.includes(projectId) &&
          req.headers.authorization === "Bearer fixture-bearer"
        ) {
          reads++;
          res.end(
            JSON.stringify({
              projectId,
              containerId: "test-project",
              name: "wif-test",
              lifecycleState: "ACTIVE",
              creationTime: "2026-01-01T00:00:00Z",
              updateTime: "2026-01-01T00:00:00Z",
              parent: {
                containerId: "fixture-folder",
                id: projectId,
                type: "FOLDER",
              },
            }),
          );
          return;
        }
        res.writeHead(404).end("{}");
      } catch {
        res.writeHead(403).end("{}");
      }
    });
    try {
      await new Promise<void>((resolve) =>
        server.listen(0, "127.0.0.1", resolve),
      );
      const host = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      const tokenPath = join(work, "assertion.jwt");
      await writeFile(tokenPath, token, { mode: 0o600 });
      await writeFile(
        join(work, "main.tf.json"),
        JSON.stringify({
          terraform: {
            required_providers: {
              stackit: { source: "stackitcloud/stackit", version: "0.114.0" },
            },
          },
          provider: {
            stackit: {
              default_region: "eu01",
              resourcemanager_custom_endpoint: host,
              token_custom_endpoint: host + "/token",
            },
          },
          data: {
            stackit_resourcemanager_project: {
              test: { project_id: projectId },
            },
          },
        }),
      );
      const options = {
        cwd: work,
        env: {
          PATH: "/usr/bin:/bin",
          HOME: work,
          TF_IN_AUTOMATION: "1",
          STACKIT_USE_OIDC: "true",
          STACKIT_SERVICE_ACCOUNT_EMAIL: account,
          STACKIT_FEDERATED_TOKEN_FILE: tokenPath,
          CHECKPOINT_DISABLE: "1",
        },
      };
      await execute(
        tofu!,
        ["init", "-backend=false", "-input=false", "-plugin-dir=" + mirror],
        options,
      );
      await execute(tofu!, ["plan", "-input=false", "-no-color"], options);
      expect(exchanges).toBeGreaterThan(0);
      expect(reads).toBeGreaterThan(0);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await rm(work, { recursive: true, force: true });
    }
  },
  30000,
);
