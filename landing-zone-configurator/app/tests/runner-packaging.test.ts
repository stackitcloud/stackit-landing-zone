import { execFile } from "node:child_process";
import { constants } from "node:fs";
import {
  chmod,
  copyFile,
  cp,
  lstat,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { applicationExecutionRevisions } from "@lzc/contracts";
import { prepareNativeProviderLock } from "@lzc/contracts/recovery";
import { expect, it } from "vitest";

const run = promisify(execFile);
const runner = fileURLToPath(new URL("../../deploy/runner/", import.meta.url));
const publicPackage = process.env.LZC_MIRROR_TEST_PACKAGE;

it("packages unpacked providers only after readonly-lock offline verification", async () => {
  const script = await readFile(join(runner, "package.sh"), "utf8");
  expect(script).toContain("prepare-provider-mirror.sh");
  expect(script).toContain(
    'archive "$historical_commit" src/application src/modules/landing-zone',
  );
  expect(script).toContain('"$' + '{application_sources[@]}"');
  expect(script).toContain("package-application-execution.mjs");
  expect(script).toContain("test-application-execution-sources.sh");
  const config = await readFile(join(runner, "runner.tfrc"), "utf8");
  expect(config).toContain("filesystem_mirror");
  expect(config).not.toMatch(/\bdirect\b|\bnetwork_mirror\b/);
});

it.runIf(Boolean(publicPackage))(
  "proves unpacked native provider checksums, per-job symlinks and offline failure with OpenTofu 1.12.6",
  async () => {
    const root = await mkdtemp(join(tmpdir(), "lzc-mirror-test-"));
    const sockets = await mkdtemp(
      join(tmpdir().length <= 60 ? tmpdir() : "/tmp", "lzc-mirror-ipc-"),
    );
    const mirror = join(root, "providers");
    const source = join(root, "source");
    const tofu = join(publicPackage as string, "tools/tofu");
    const provider = "registry.opentofu.org/hashicorp/random";
    try {
      const engine = JSON.parse((await run(tofu, ["version", "-json"])).stdout);
      expect(engine.terraform_version).toBe("1.12.6");
      expect([
        "linux_amd64",
        "linux_arm64",
        "darwin_amd64",
        "darwin_arm64",
      ]).toContain(engine.platform);
      const platform = engine.platform as string;
      await mkdir(join(mirror, provider), { recursive: true });
      await mkdir(source);
      const pinnedLock = await readFile(
        join(publicPackage as string, "accelerator/.terraform.lock.hcl"),
        "utf8",
      );
      function lockedVersion(name: "random" | "time") {
        const version = pinnedLock.match(
          new RegExp(
            `provider "registry\\.opentofu\\.org/hashicorp/${name}" \\{\\s+version\\s+= "([^"]+)"`,
          ),
        )?.[1];
        if (!version) throw Error(`Packaged ${name} provider version missing`);
        return version;
      }
      const randomVersion = lockedVersion("random");
      const timeVersion = lockedVersion("time");
      for (const [name, version] of [
        ["random", randomVersion],
        ["time", timeVersion],
      ] as const) {
        const path = `registry.opentofu.org/hashicorp/${name}`;
        await mkdir(join(mirror, path), { recursive: true });
        const archive = `terraform-provider-${name}_${version}_${platform}.zip`;
        const packed = join(
          publicPackage as string,
          "providers",
          path,
          archive,
        );
        const info = await lstat(packed).catch(
          (error: NodeJS.ErrnoException) => {
            if (error.code !== "ENOENT") throw error;
            return undefined;
          },
        );
        if (info) {
          expect(info.isFile()).toBe(true);
          expect(info.isSymbolicLink()).toBe(false);
          await copyFile(
            packed,
            join(mirror, path, archive),
            constants.COPYFILE_FICLONE,
          );
        } else {
          await cp(
            join(publicPackage as string, "providers", path, version, platform),
            join(mirror, path, version, platform),
            {
              recursive: true,
              dereference: true,
              mode: constants.COPYFILE_FICLONE,
            },
          );
        }
      }

      await writeFile(
        join(source, ".terraform.lock.hcl"),
        `${["random", "time"]
          .map((name) => {
            const block = pinnedLock.match(
              new RegExp(
                `provider "registry.opentofu.org/hashicorp/${name}" \\{[\\s\\S]*?\\n\\}`,
              ),
            );
            if (!block)
              throw new Error("Missing pinned public provider fixture");
            return block[0];
          })
          .join("\n\n")}\n`,
      );
      await prepareNativeProviderLock(publicPackage as string, source);
      const lock = await readFile(join(source, ".terraform.lock.hcl"), "utf8");
      await writeFile(
        join(source, "main.tf"),
        `terraform {\n required_providers {\n random = {\n source = "hashicorp/random"\n version = ">= 3.9.0, ${randomVersion}"\n }\n time = {\n source = "hashicorp/time"\n version = ">= 0.14.1, ${timeVersion}"\n }\n }\n}\nresource "random_uuid" "fixture" {}\nresource "time_static" "fixture" {}\n`,
      );
      await run(
        "/bin/bash",
        [join(runner, "prepare-provider-mirror.sh"), tofu, mirror, source],
        { timeout: 30000, env: { ...process.env, TMPDIR: sockets } },
      );
      expect(await readFile(join(source, ".terraform.lock.hcl"), "utf8")).toBe(
        lock,
      );
      const unpacked = join(mirror, provider, randomVersion, platform);
      expect((await lstat(unpacked)).mode & 0o222).toBe(0);
      expect(await readdir(join(mirror, provider))).toEqual([randomVersion]);
      const config = join(root, "runner.tfrc");
      await writeFile(
        config,
        `provider_installation {\n filesystem_mirror {\n path = ${JSON.stringify(mirror)}\n }\n}\ndisable_checkpoint = true\n`,
      );
      const init = () =>
        run(
          tofu,
          [
            `-chdir=${source}`,
            "init",
            "-backend=false",
            "-input=false",
            "-lockfile=readonly",
            "-no-color",
          ],
          {
            env: {
              PATH: process.env.PATH,
              HOME: root,
              TMPDIR: sockets,
              CHECKPOINT_DISABLE: "1",
              TF_CLI_CONFIG_FILE: config,
            },
            timeout: 30000,
          },
        );
      await init();
      expect(
        (
          await lstat(
            join(
              source,
              ".terraform/providers",
              provider,
              randomVersion,
              platform,
            ),
          )
        ).isSymbolicLink(),
      ).toBe(true);
      expect(await readFile(join(source, ".terraform.lock.hcl"), "utf8")).toBe(
        lock,
      );
      await rm(join(source, ".terraform"), { recursive: true, force: true });
      await chmod(mirror, 0o700);
      await run("chmod", ["-R", "u+w", mirror]);
      const binary = (await readdir(unpacked)).find((name) =>
        name.startsWith("terraform-provider-random"),
      ) as string;
      await writeFile(
        join(unpacked, binary),
        "corrupt public provider fixture",
      );
      await expect(init()).rejects.toThrow(/checksum|checksums/);
      await rm(join(source, ".terraform"), { recursive: true, force: true });
      await rm(join(mirror, provider), { recursive: true, force: true });
      await expect(init()).rejects.toThrow(/not\s+found|not available/);
    } finally {
      await run("chmod", ["-R", "u+w", root]);
      await rm(root, { recursive: true, force: true });
      await rm(sockets, { recursive: true, force: true });
    }
  },
  60000,
);

it.each(["failure", "empty", "duplicate", "incomplete", "complete"] as const)(
  "fails closed for %s source enumeration and verifies every registered source on success",
  async (mode) => {
    const root = await mkdtemp(join(tmpdir(), "lzc-source-enumeration-"));
    const calls = join(root, "tofu-calls");
    const revisions = [...applicationExecutionRevisions];
    const script = fileURLToPath(
      new URL(
        "../scripts/test-application-execution-sources.sh",
        import.meta.url,
      ),
    );
    try {
      expect(await readFile(script, "utf8")).toContain(
        `expected_sources=${revisions.length}\n`,
      );
      await writeFile(
        join(root, "node"),
        `#!/bin/sh\ncase "$*" in\n *applicationExecutionRevisions*)\n ${
          mode === "failure"
            ? "exit 47"
            : mode === "empty"
              ? ":"
              : `printf '%s\\n' ${revisions
                  .slice(
                    0,
                    mode === "incomplete"
                      ? revisions.length - 1
                      : revisions.length,
                  )
                  .map((r) => `'${mode === "duplicate" ? revisions[0] : r}'`)
                  .join(" ")}`
        }\n ;;\n *) : ;;\nesac\n`,
        { mode: 0o700 },
      );
      await writeFile(
        join(root, "tofu"),
        `#!/bin/sh\nprintf '%s\\n' "$*" >> '${calls}'\n`,
        { mode: 0o700 },
      );
      const operation = run("/bin/bash", [script], {
        env: {
          PATH: `${root}:/usr/bin:/bin`,
          LZC_TEST_TOFU_BIN: join(root, "tofu"),
          LZC_TEST_PROVIDER_MIRROR: root,
        },
      });
      if (mode === "complete") {
        const result = await operation;
        expect(result.stdout.match(/SOURCE_CONTRACT_PASSED/g)).toHaveLength(
          revisions.length,
        );
        const invocations = (await readFile(calls, "utf8")).trim().split("\n");
        expect(invocations).toHaveLength(revisions.length * 2);
        for (const revision of revisions)
          expect(
            invocations.filter((line) => line.includes(revision)),
          ).toHaveLength(2);
      } else {
        await expect(operation).rejects.toThrow();
        await expect(readFile(calls)).rejects.toMatchObject({ code: "ENOENT" });
      }
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
);
