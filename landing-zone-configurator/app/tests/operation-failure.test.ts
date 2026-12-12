import type { FastifyReply, FastifyRequest } from "fastify";
import { expect, it, vi } from "vitest";
import { reportOperationFailure } from "../apps/api/src/storage/operation-failure.js";

it("does not serialize non-string database metadata or coerce an error object into a trusted schema", () => {
  const secret = "private-database-detail-must-stay-private";
  const error = vi.fn();
  const send = vi.fn();
  const reply = {
    header: vi.fn().mockReturnThis(),
    code: vi.fn().mockReturnThis(),
    send,
  };
  reportOperationFailure(
    { log: { error } } as unknown as FastifyRequest,
    reply as unknown as FastifyReply,
    "configuration",
    "configuration.forget",
    Object.assign(new Error(secret), {
      code: "23514",
      schema: { toString: () => "lzc", privateValue: secret },
      table: { privateValue: secret },
      constraint: { privateValue: secret },
      detail: secret,
    }),
  );
  const logged = error.mock.calls[0]?.[0];
  expect(logged.sqlState).toBe("23514");
  expect(logged.schema).toBeUndefined();
  expect(logged.table).toBeUndefined();
  expect(logged.constraint).toBeUndefined();
  expect(send.mock.calls[0]?.[0].diagnosticReference).toBe(
    logged.diagnosticReference,
  );
  expect(JSON.stringify(error.mock.calls)).not.toContain(secret);
  expect(JSON.stringify(send.mock.calls)).not.toContain(secret);
});
