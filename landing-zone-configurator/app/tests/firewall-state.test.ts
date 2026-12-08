import { firewallStateAppliances } from "@lzc/contracts";
import { expect, it } from "vitest";

it("binds firewall administration to the public addresses of the reviewed connectivity module", () => {
  const ip = (module: string, name: string, value: string) => ({
    module,
    name,
    mode: "managed",
    type: "stackit_public_ip",
    instances: [{ attributes: { ip: value } }],
  });
  const state = {
    resources: [
      ip("module.connectivity[0]", "wan-ip", "203.0.113.1"),
      ip("module.connectivity[0]", "wan-ip_backup", "203.0.113.2"),
      ip("module.unrelated", "wan-ip", "203.0.113.3"),
      ip("module.connectivity[0]", "other", "203.0.113.4"),
      ip("module.connectivity[0]", "wan-ip", "not-an-ip"),
      {
        module: "module.firewall_config[0]",
        name: "this",
        mode: "managed",
        type: "opnsense_firewall_alias",
        instances: [{ attributes: { id: "public-policy-id" } }],
      },
    ],
  };
  expect(firewallStateAppliances(state)).toEqual([
    { endpoint: "https://203.0.113.1", primary: true, policy: true },
    { endpoint: "https://203.0.113.2", primary: false, policy: true },
  ]);
  expect(
    firewallStateAppliances({
      resources: state.resources.filter(
        (r) => r.type !== "opnsense_firewall_alias",
      ),
    }),
  ).toEqual([
    { endpoint: "https://203.0.113.1", primary: true, policy: false },
    { endpoint: "https://203.0.113.2", primary: false, policy: false },
  ]);
});
