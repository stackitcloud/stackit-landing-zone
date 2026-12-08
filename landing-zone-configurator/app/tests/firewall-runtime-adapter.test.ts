import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { platformUpgradeAcceleratorCommit } from "@lzc/contracts";
import { expect, it } from "vitest";
import { materializeFirewallPolicy } from "../apps/worker/src/firewall-policy.js";
import { materializeFirewallTls } from "../apps/worker/src/firewall-tls-source.js";

it("adapts only the private native job copy, preserves initialization and pins all HA targets", async () => {
  const work = await mkdtemp(join(tmpdir(), "lzc-firewall-adapter-"));
  const source = new URL(
    "../../../src/modules/connectivity/5-firewall.tf",
    import.meta.url,
  );
  const original = await readFile(source, "utf8");
  try {
    await mkdir(join(work, "modules/connectivity/scripts"), {
      recursive: true,
    });
    const copied = join(work, "modules/connectivity/5-firewall.tf");
    await writeFile(copied, original);
    await expect(materializeFirewallTls(work, "0".repeat(40))).rejects.toThrow(
      "Unqualified",
    );
    await materializeFirewallTls(work, platformUpgradeAcceleratorCommit);
    const adapted = await readFile(copied, "utf8");
    expect(adapted.match(/lzc-await-certificate\.py/g)).toHaveLength(5);
    expect(adapted.match(/initialize-admin\.py/g)).toHaveLength(3);
    expect(adapted.match(/configure-ha\.sh/g)).toHaveLength(2);
    expect(adapted).toContain("' pair && python3");
    expect(await readFile(source, "utf8")).toBe(original);
    await expect(
      materializeFirewallTls(work, platformUpgradeAcceleratorCommit),
    ).rejects.toThrow("source mismatch");
    await mkdir(join(work, "modules/firewall-config"));
    const sync = await readFile(
      new URL(
        "../../../src/modules/firewall-config/5-ha-sync.tf",
        import.meta.url,
      ),
      "utf8",
    );
    await writeFile(join(work, "modules/firewall-config/5-ha-sync.tf"), sync);
    await materializeFirewallPolicy(
      work,
      platformUpgradeAcceleratorCommit,
      "https://203.0.113.1",
    );
    expect(
      await readFile(join(work, "lzc_firewall_inputs.tf"), "utf8"),
    ).toContain("ephemeral = true");
    const override = await readFile(
      join(work, "lzc_firewall_policy_override.tf"),
      "utf8",
    );
    expect(override).toContain("allow_insecure = false");
    expect(override).not.toContain('variable "lzc_runtime');
    expect(
      await readFile(
        join(work, "modules/firewall-config/5-ha-sync.tf"),
        "utf8",
      ),
    ).toContain("sha256(jsonencode(");
    expect(override).not.toContain("password");
  } finally {
    await rm(work, { recursive: true, force: true });
  }
});
