import { randomUUID } from "node:crypto";
import {
  catalogue,
  compileCommonConfiguration,
  createCommonConfiguration,
  exportCommonTfvars,
  importTfvarsValues,
} from "@lzc/domain";
import type pg from "pg";
import { expect, it, vi } from "vitest";
import type { Session } from "../apps/api/src/auth/store.js";
import { Configurations } from "../apps/api/src/configurations/service.js";
import { parseTfvarsImport } from "../apps/api/src/configurations/tfvars-import.js";

it.each(catalogue.templates)(
  "imports the native $id template without changing explicit values or inventing defaults",
  (template) => {
    const result = importTfvarsValues(
      template.values,
      randomUUID(),
      "Imported",
    );
    expect(result.issues).toEqual([]);
    const expected = createCommonConfiguration(template.id, randomUUID());
    expect(compileCommonConfiguration(result.draft!)).toEqual(
      compileCommonConfiguration(expected),
    );
    expect(result.draft!.projectTemplates).toBeUndefined();
  },
);

it("imports real HCL exports and JSON through the bounded production parser", async () => {
  const before = createCommonConfiguration(
    "hub-and-spoke-firewall",
    randomUUID(),
  );
  const parsed = await parseTfvarsImport(exportCommonTfvars(before), "hcl");
  expect(parsed.issues).toBeUndefined();
  const result = importTfvarsValues(
    parsed.values,
    randomUUID(),
    "Imported firewall",
  );
  expect(result.issues).toEqual([]);
  expect(compileCommonConfiguration(result.draft!)).toEqual(
    compileCommonConfiguration(before),
  );
  const json = await parseTfvarsImport(
    '{"company_name":"MCP example","devops":null,"labels":{"text":"quoted # text"}}',
    "json",
  );
  const imported = importTfvarsValues(json.values, randomUUID(), "MCP");
  expect(imported.draft!.features.identity.company_name).toBe("MCP example");
  expect(imported.draft!.features.platform.devops).toBeNull();
  expect(imported.draft!.features.identity).not.toHaveProperty(
    "organization_id",
  );
});

it.each([
  'secret = file("/etc/passwd")',
  "secret = var.private_key",
  'resource "x" "y" {}',
  'x = "secret-marker',
  "x = 1\nx = 2",
])("rejects unsafe HCL with no input values in diagnostics", async (source) => {
  const result = await parseTfvarsImport(source, "hcl");
  expect(result.values).toBeUndefined();
  expect(result.issues?.length).toBeGreaterThan(0);
  expect(JSON.stringify(result)).not.toContain("secret-marker");
  expect(JSON.stringify(result)).not.toContain("/etc/passwd");
});

it.each([
  [
    { firewall_admin_password: "secret-marker" },
    "secret-requires-server-binding",
  ],
  [{ credentials_json: "secret-marker" }, "unknown-input"],
  [{ region: 12 }, "invalid-type"],
])(
  "rejects unsupported, protected and malformed values without returning a draft",
  (values, code) => {
    const result = importTfvarsValues(values, randomUUID(), "Import");
    expect(result.draft).toBeUndefined();
    expect(result.issues.length).toBeGreaterThan(0);
    if (code !== "invalid-type") expect(result.issues[0]?.code).toBe(code);
    expect(JSON.stringify(result)).not.toContain("secret-marker");
  },
);

it("bounds source bytes, structure and empty imports", async () => {
  await expect(
    parseTfvarsImport("x".repeat(256 * 1024 + 1), "hcl"),
  ).rejects.toMatchObject({ status: 413 });
  expect(importTfvarsValues({}, randomUUID(), "Empty").draft).toBeUndefined();
  expect(
    importTfvarsValues(
      JSON.parse('{"__proto__":{"polluted":true}}'),
      randomUUID(),
      "Unsafe",
    ).draft,
  ).toBeUndefined();
});

it("authorizes the workspace before parsing and never writes a preview to the database", async () => {
  const query = vi.fn(async (_sql: string, ..._values: unknown[]) => ({
    rows: [],
    rowCount: 0,
  }));
  const pool = {
    connect: vi.fn(async () => ({ query, release: vi.fn() })),
  } as unknown as pg.Pool;
  const parse = vi.fn(async () => ({ values: { company_name: "MCP" } }));
  const service = new Configurations(pool, parse);
  const session = {
    id: randomUUID(),
    userId: randomUUID(),
    tenantId: randomUUID(),
  } as Session;
  const input = {
    name: "New",
    content: 'company_name = "MCP"',
    format: "hcl" as const,
  };
  const result = await service.importPreview(session, input);
  if (!("draft" in result)) throw Error("Missing import draft");
  expect(result.draft!.name).toBe("New");
  expect(
    query.mock.calls.some(([sql]) => /INSERT|UPDATE|DELETE/.test(sql)),
  ).toBe(false);
  expect(query).toHaveBeenCalledWith(
    "SELECT lzc_auth.authorize_application($1,$2,'publish')",
    [session.id, session.tenantId],
  );
  query.mockImplementation(async (sql) => {
    if (sql.includes("authorize_application"))
      throw Object.assign(Error("denied"), { code: "42501" });
    return { rows: [], rowCount: 0 };
  });
  parse.mockClear();
  await expect(service.importPreview(session, input)).rejects.toThrow();
  expect(parse).not.toHaveBeenCalled();
});
