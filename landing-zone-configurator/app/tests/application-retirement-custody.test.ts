import { randomBytes, randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import {
  type GetObjectCommand,
  PutObjectCommand,
  type S3Client,
} from "@aws-sdk/client-s3";
import { expect, it } from "vitest";
import { ArtifactCrypto } from "../apps/api/src/plans/crypto.js";
import {
  applicationCustodyLocation,
  createCustomerShare,
  openCustomerStateCipher,
} from "../apps/api/src/retirements/customer-state.js";

it("requires both custodians and binds the retirement key to the original workspace, order and retirement", async () => {
  const tenant = randomUUID(),
    instance = randomUUID(),
    retirement = randomUUID();
  const loc = applicationCustodyLocation(
    {
      bucket: `test-${randomUUID()}-tfstate`,
      region: "eu01",
      endpoint: "https://object.storage.eu01.onstackit.cloud",
      useLockfile: true,
      key: `applications/${tenant}/${instance}/terraform.tfstate`,
    },
    tenant,
    instance,
    retirement,
  );
  const store = new Map<string, Buffer>();
  const client = {
    send: async (cmd: GetObjectCommand | PutObjectCommand) => {
      const address = cmd.input.Key!;
      if (cmd instanceof PutObjectCommand) {
        store.set(address, Buffer.from(cmd.input.Body as Buffer));
        return {};
      }
      const data = store.get(address);
      if (!data) throw Error("NoSuchKey");
      return { Body: Readable.from([data]), ContentLength: data.length };
    },
  } as unknown as Pick<S3Client, "send">;
  const operator = new ArtifactCrypto(randomBytes(32).toString("base64"));
  const ref = await createCustomerShare(client, loc);
  const another = await createCustomerShare(client, loc);
  expect(ref.id).not.toBe(another.id);
  const bytes = Buffer.from("synthetic private state");
  const cipher = await openCustomerStateCipher(client, loc, ref, operator);
  const args = [tenant, retirement, "state"] as const;
  const sealed = cipher.encrypt(bytes, ...args);
  expect(() => operator.decrypt(sealed, ...args)).toThrow();
  expect(
    (await openCustomerStateCipher(client, loc, ref, operator)).decrypt(
      sealed,
      ...args,
    ),
  ).toEqual(bytes);
  expect(() =>
    new ArtifactCrypto(
      store.get(loc.sharePrefix + ref.id)!.toString("base64"),
    ).decrypt(sealed, ...args),
  ).toThrow();
  const wrong = await openCustomerStateCipher(client, loc, another, operator);
  expect(() => wrong.decrypt(sealed, ...args)).toThrow();
  expect(() =>
    applicationCustodyLocation(
      loc.descriptor,
      tenant,
      randomUUID(),
      retirement,
    ),
  ).toThrow();
  await expect(
    openCustomerStateCipher(
      client,
      { ...loc, sharePrefix: loc.sharePrefix + "other/" },
      ref,
      operator,
    ),
  ).rejects.toThrow();
  store.set(loc.sharePrefix + ref.id, randomBytes(32));
  await expect(
    openCustomerStateCipher(client, loc, ref, operator),
  ).rejects.toThrow();
});
