import { beforeEach, expect, it, vi } from "vitest";
import { retainedRunnerPackages } from "../apps/api/src/plans/retained-runners.js";

const mocks = vi.hoisted(() => ({
  open: vi.fn(),
  archive: vi.fn(),
  image: vi.fn(),
}));
vi.mock("../apps/api/src/plans/local.js", () => ({
  LocalPlanRunner: {
    open: mocks.open,
    openRetainedPair: async (
      root: string,
      jobs: string,
      appJobs: string,
      platform: unknown,
      app: unknown,
    ) => ({
      platform: await mocks.open(root, jobs, "platform", platform),
      application: await mocks.open(root, appJobs, "application", app),
    }),
  },
}));
vi.mock("../apps/api/src/plans/retained-archive.js", () => ({
  restoreRetainedArchive: mocks.archive,
}));
vi.mock("../apps/api/src/plans/retained-image.js", async (original) => ({
  ...(await original<
    typeof import("../apps/api/src/plans/retained-image.js")
  >()),
  restoreRetainedImage: mocks.image,
}));
const first = "11111111-1111-4111-a111-111111111111",
  second = "22222222-2222-4222-a222-222222222222",
  current = "33333333-3333-4333-a333-333333333333";
const platform = "44444444-4444-4444-a444-444444444444",
  application = "55555555-5555-4555-a555-555555555555";
const connection = {
  username: "operator",
  password: "test-only",
  spaceId: current,
  templateId: current,
};
const entry = {
  archiveSha256: "a".repeat(64),
  inspectionArchiveSha256: "b".repeat(64),
  templateId: first,
  dropletId: first,
  platformInspectionId: platform,
  applicationInspectionId: application,
  engineVersion: "1.12.6",
  firewallImageSha256: "c".repeat(64),
};
const alias = {
  ...entry,
  archiveSha256: "d".repeat(64),
  inspectionArchiveKey: entry.archiveSha256,
  templateId: second,
  dropletId: second,
};
beforeEach(() => {
  vi.clearAllMocks();
  mocks.open.mockImplementation(async (_root, _jobs, _broker, expected) => ({
    packageId: expected.inspectionId,
    engineVersion: expected.engineVersion,
    acceleratorCommit: "a".repeat(40),
    retirementEnabled: true,
    preview: vi.fn(async (saved) => ({ identity: saved.identity })),
    output: vi.fn(),
    supportsRetirement: () => true,
    supportsAccelerator: () => true,
  }));
});
it("shares verified inspection bytes while preserving every original executor binding", async () => {
  const runners = await retainedRunnerPackages(
    JSON.stringify([entry, alias]),
    connection,
    current,
    "/qualified/current",
  );
  expect(mocks.archive).toHaveBeenCalledTimes(1);
  expect(mocks.image).toHaveBeenCalledTimes(1);
  expect(mocks.open).toHaveBeenCalledTimes(2);
  for (const list of [
    runners.platform,
    runners.application,
    runners.retirement,
  ]) {
    expect(list).toHaveLength(2);
    expect(list[0]?.supportsArtifact(first)).toBe(true);
    expect(list[0]?.supportsArtifact(second)).toBe(false);
    expect(list[1]?.supportsArtifact(second)).toBe(true);
  }
  expect(
    await runners.platform[1]?.preview?.({
      bytes: Buffer.from("saved"),
      sha256: "e".repeat(64),
      identity: second,
    }),
  ).toEqual({ identity: platform });
});
it("uses an equal fully verified current native package without expanding duplicate history", async () => {
  const runners = await retainedRunnerPackages(
    JSON.stringify([entry, alias]),
    connection,
    current,
    "/qualified/current",
    platform,
  );
  expect(mocks.archive).not.toHaveBeenCalled();
  expect(mocks.image).not.toHaveBeenCalled();
  expect(mocks.open).toHaveBeenCalledTimes(2);
  expect(
    mocks.open.mock.calls.every((call) => call[0] === "/qualified/current"),
  ).toBe(true);
  expect(mocks.open.mock.calls[0]?.[3]).toMatchObject({
    inspectionId: platform,
    firewallImageSha256: entry.firewallImageSha256,
  });
  expect(runners.platform[1]?.supportsArtifact(second)).toBe(true);
});
it("rejects conflicting identities/checksums for a shared archive", async () => {
  for (const conflicting of [
    { ...alias, applicationInspectionId: current },
    { ...alias, inspectionArchiveSha256: "f".repeat(64) },
  ])
    await expect(
      retainedRunnerPackages(
        JSON.stringify([entry, conflicting]),
        connection,
        current,
      ),
    ).rejects.toThrow("Conflicting retained runtime archive");
  await expect(
    retainedRunnerPackages(
      JSON.stringify([{ ...alias, inspectionArchiveKey: "../escape" }]),
      connection,
      current,
    ),
  ).rejects.toThrow();
});
it("fails closed when the original native fingerprint does not verify", async () => {
  mocks.open.mockRejectedValueOnce(
    new Error("Retained runner inspection package mismatch"),
  );
  await expect(
    retainedRunnerPackages(
      JSON.stringify([entry]),
      connection,
      current,
      "/qualified/current",
      platform,
    ),
  ).rejects.toThrow("package mismatch");
});

it("passes the explicit compressed format to the safe archive decoder", async () => {
  await retainedRunnerPackages(
    JSON.stringify([{ ...entry, inspectionArchiveFormat: "xz" }]),
    connection,
    current,
    "/qualified/current",
  );
  expect(mocks.archive).toHaveBeenCalledWith(
    "/home/vcap/app/retained-inspection/" + entry.archiveSha256,
    entry.inspectionArchiveSha256,
    "/qualified/current",
    "xz",
  );
});

it("retains the actual historical engine on platform and retirement executors", async () => {
  const runners = await retainedRunnerPackages(
    JSON.stringify([{ ...entry, engineVersion: "1.12.5" }]),
    connection,
    current,
  );
  expect(runners.platform[0]?.engineVersion).toBe("1.12.5");
  expect(runners.retirement[0]?.engineVersion).toBe("1.12.5");
  await expect(
    retainedRunnerPackages(
      JSON.stringify([{ ...entry, engineVersion: "1.11.0" }]),
      connection,
      current,
    ),
  ).rejects.toThrow();
});

it("selects a qualified corrected executor while retiring original executors without reusing their approvals", async () => {
  const { CloudFoundryPlanRunner } = await import(
    "../apps/api/src/plans/cloud-foundry.js"
  );
  const lookup = vi
    .spyOn(CloudFoundryPlanRunner, "qualifiedTemplate")
    .mockResolvedValue({ templateId: current, dropletId: current });
  try {
    const runners = await retainedRunnerPackages(
      JSON.stringify([
        {
          ...entry,
          maintenance: {
            templateName: `lzc-plan-template-${"a".repeat(64)}`,
            platformRevision: "a".repeat(40),
            applicationRevisions: ["b".repeat(40)],
            providerLockSha256: "c".repeat(64),
            recipeSha256: "d".repeat(64),
            predecessors: [
              {
                templateId: first,
                dropletId: first,
                platformInspectionId: platform,
                applicationInspectionId: application,
              },
            ],
          },
        },
      ]),
      connection,
      undefined,
      "/qualified/current",
    );
    for (const list of [
      runners.platform,
      runners.application,
      runners.retirement,
    ]) {
      expect(list).toHaveLength(2);
      expect(list[0]?.supportsArtifact(current)).toBe(true);
      expect(list[0]?.supportsArtifact(first)).toBe(false);
      expect(list[0]?.maintenancePredecessors).toEqual([first]);
      expect(list[1]?.supportsArtifact(first)).toBe(true);
      expect(list[1]?.executionRetired).toBe(true);
      await expect(
        list[1]?.preview?.({
          bytes: Buffer.from("saved"),
          sha256: "e".repeat(64),
          identity: first,
        }),
      ).rejects.toThrow("fresh Plan");
      await expect(
        list[1]?.start(first, "ticket", "https://example.test", async () => {}),
      ).rejects.toThrow("fresh Plan");
    }
  } finally {
    lookup.mockRestore();
  }
});

it("rejects competing native successor mappings before inspecting or dispatching a package", async () => {
  const maintenance = {
    templateName: `lzc-plan-template-${"a".repeat(64)}`,
    platformRevision: "a".repeat(40),
    applicationRevisions: [],
    providerLockSha256: "b".repeat(64),
    recipeSha256: "c".repeat(64),
    predecessors: [
      { templateId: first, dropletId: first, platformInspectionId: platform },
    ],
  };
  await expect(
    retainedRunnerPackages(
      JSON.stringify([
        { ...entry, maintenance },
        { ...alias, maintenance },
      ]),
      connection,
      current,
    ),
  ).rejects.toThrow("Ambiguous retained native predecessor");
  expect(mocks.open).not.toHaveBeenCalled();
});

it("keeps image-free historical inspections bound to their own runner", async () => {
  await retainedRunnerPackages(
    JSON.stringify([{ ...entry, firewallImageDelivery: "on-demand-v1" }]),
    connection,
    current,
    "/qualified/current",
  );
  expect(mocks.archive).toHaveBeenCalledOnce();
  expect(mocks.image).not.toHaveBeenCalled();
  expect(mocks.open).toHaveBeenCalledTimes(2);
});

it("overlaps a single archive with verification and propagates its failure", async () => {
  const next = { ...alias, inspectionArchiveKey: alias.archiveSha256 };
  let release!: () => void;
  const waiting = new Promise<void>((resolve) => {
    release = resolve;
  });
  let completed = false;
  mocks.archive
    .mockResolvedValueOnce(undefined)
    .mockImplementationOnce(async () => {
      await waiting;
      completed = true;
      throw new Error("Invalid next archive");
    });
  const result = retainedRunnerPackages(
    JSON.stringify([entry, next]),
    connection,
    current,
    "/qualified/current",
  );
  await vi.waitFor(() => expect(mocks.open).toHaveBeenCalledTimes(2));
  expect(mocks.archive.mock.invocationCallOrder[1]).toBeLessThan(
    mocks.open.mock.invocationCallOrder[0]!,
  );
  expect(mocks.archive).toHaveBeenCalledTimes(2);
  release();
  await expect(result).rejects.toThrow("Invalid next archive");
  expect(completed).toBe(true);
  expect(mocks.open).toHaveBeenCalledTimes(2);
});

it("starts from signed metadata and opens an aliased historical pair only on demand", async () => {
  const describe = (packageId: string) => ({
    packageId,
    engineVersion: "1.12.6" as const,
    acceleratorCommit: "a".repeat(40),
    applicationMaintenanceEnabled: true,
    firewallAccessEnabled: false,
    firewallPlansEnabled: false,
    retirementEnabled: true,
    retirementRevision: null,
    retirementApplications: [],
    accelerators: ["a".repeat(40)],
  });
  const catalogue = {
    version: 1 as const,
    publicKey: "fixture",
    platform,
    application,
    templates: {},
    descriptions: {
      [platform]: describe(platform),
      [application]: describe(application),
    },
  };
  mocks.open.mockImplementation(async (_root, _jobs, _broker, expected) => ({
    describe: () => describe(expected.inspectionId),
    preview: async (saved: { bytes: Buffer }) => saved.bytes.toString(),
  }));
  const runners = await retainedRunnerPackages(
    JSON.stringify([entry, alias]),
    connection,
    current,
    "/qualified/current",
    undefined,
    catalogue,
  );
  expect(runners.platform[0]?.supportsAccelerator?.("a".repeat(40))).toBe(true);
  expect(mocks.open).not.toHaveBeenCalled();
  expect(mocks.archive).not.toHaveBeenCalled();
  expect(mocks.image).not.toHaveBeenCalled();
  const preview = (i: number) =>
    runners.platform[i]?.preview?.({
      bytes: Buffer.from(String(i)),
      sha256: "e".repeat(64),
      identity: i === 0 ? first : second,
    });
  mocks.archive.mockRejectedValueOnce(new Error("unavailable"));
  await expect(preview(0)).rejects.toThrow();
  mocks.archive.mockClear();
  expect(await Promise.all([preview(0), preview(1)])).toEqual(["0", "1"]);
  expect(mocks.archive).toHaveBeenCalledTimes(1);
  expect(mocks.image).toHaveBeenCalledTimes(1);
  expect(mocks.open).toHaveBeenCalledTimes(2);
});
