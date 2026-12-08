import {
  FirewallRunAccessReceiver,
  sealFirewallCertificates,
  sealFirewallRunAccess,
} from "@lzc/contracts";
import { describe, expect, it } from "vitest";

const id = "11111111-2222-4333-a444-555555555555";
const access = {
  administration: {
    username: "fixture-admin",
    password: "fixture-only-password",
  },
  carpPasswords: { default: "fixture-only-carp" },
  certificates: [],
};
describe("browser-to-worker one-time firewall access", () => {
  it("separates certificate approval from credential delivery even for the same run", async () => {
    const certificates = await FirewallRunAccessReceiver.create(
      id,
      new Date(Date.now() + 60000).toISOString(),
      "certificates",
    );
    await expect(
      sealFirewallRunAccess(certificates.challenge, access),
    ).rejects.toThrow("mismatch");
    const approval = {
      certificates: [
        {
          endpoint: "https://203.0.113.1",
          pem: "public-certificate-fixture".repeat(4),
        },
      ],
    };
    const sealed = await sealFirewallCertificates(
      certificates.challenge,
      approval,
    );
    await expect(certificates.open(sealed)).rejects.toThrow("mismatch");
    await expect(
      certificates.openCertificates({ ...sealed, purpose: "credentials" }),
    ).rejects.toThrow("mismatch");
    expect(await certificates.openCertificates(sealed)).toEqual(approval);
    await expect(certificates.openCertificates(sealed)).rejects.toThrow(
      "expired",
    );
  });
  it("seals for the selected worker without persisted private keys or plaintext and consumes once", async () => {
    const receiver = await FirewallRunAccessReceiver.create(
      id,
      new Date(Date.now() + 60000).toISOString(),
    );
    const sealed = await sealFirewallRunAccess(receiver.challenge, access);
    expect(JSON.stringify(sealed)).not.toContain(
      access.administration.password,
    );
    expect(JSON.stringify(sealed)).not.toContain(access.carpPasswords.default);
    expect(await receiver.open(sealed)).toEqual(access);
    await expect(receiver.open(sealed)).rejects.toThrow("expired");
  });
  it("rejects another worker, changed ciphertext and cross-run replay", async () => {
    const receiver = await FirewallRunAccessReceiver.create(
      id,
      new Date(Date.now() + 60000).toISOString(),
    );
    const other = await FirewallRunAccessReceiver.create(
      id,
      new Date(Date.now() + 60000).toISOString(),
    );
    const sealed = await sealFirewallRunAccess(receiver.challenge, access);
    await expect(other.open(sealed)).rejects.toThrow("mismatch");
    await expect(
      receiver.open({ ...sealed, runId: crypto.randomUUID() }),
    ).rejects.toThrow("mismatch");
    const bytes = Uint8Array.from(atob(sealed.ciphertext), (c) =>
      c.charCodeAt(0),
    );
    bytes[0] = (bytes[0] ?? 0) ^ 1;
    await expect(
      receiver.open({
        ...sealed,
        ciphertext: btoa(String.fromCharCode(...bytes)),
      }),
    ).rejects.toThrow();
    expect(await receiver.open(sealed)).toEqual(access);
  });
  it("makes cancellation and expiry irreversible and requires a fresh input for retry", async () => {
    const receiver = await FirewallRunAccessReceiver.create(
      id,
      new Date(Date.now() + 60000).toISOString(),
    );
    const sealed = await sealFirewallRunAccess(receiver.challenge, access);
    receiver.cancel();
    await expect(receiver.open(sealed)).rejects.toThrow("expired");
    const retry = await FirewallRunAccessReceiver.create(
      id,
      new Date(Date.now() + 60000).toISOString(),
    );
    await expect(retry.open(sealed)).rejects.toThrow("mismatch");
    const expired = await FirewallRunAccessReceiver.create(
      id,
      new Date(Date.now() - 1).toISOString(),
    );
    await expect(
      sealFirewallRunAccess(expired.challenge, access),
    ).rejects.toThrow("expired");
  });
});
