import { randomUUID } from "node:crypto";
import { operationFailureSchema } from "@lzc/contracts";
import type { FastifyReply, FastifyRequest } from "fastify";

export function reportOperationFailure(
  request: FastifyRequest,
  reply: FastifyReply,
  scope: string,
  operation: string,
  cause: unknown,
) {
  const error = cause as {
    code?: unknown;
    schema?: unknown;
    table?: unknown;
    constraint?: unknown;
  } | null;
  const code = typeof error?.code === "string" ? error.code : "";
  const diagnosticReference = randomUUID();
  const technicalName = (value: unknown) =>
    typeof value === "string" && /^[a-z][a-z0-9_]{0,62}$/.test(value)
      ? value
      : undefined;
  const database =
    typeof error?.schema === "string" &&
    ["lzc", "lzc_auth"].includes(error.schema);
  // Deliberately do not log the Error object: PG detail/where/query can contain
  // complete rows, credentials, encrypted state or caller-provided values.
  request.log.error(
    {
      event: `${scope}_operation_failed`,
      operation,
      diagnosticReference,
      sqlState: /^[0-9A-Z]{5}$/.test(code) ? code : undefined,
      schema: database ? error?.schema : undefined,
      table: database ? technicalName(error?.table) : undefined,
      constraint: database ? technicalName(error?.constraint) : undefined,
    },
    "Operation failed",
  );
  const timeout = code === "57014";
  const unavailable = [
    "08000",
    "08001",
    "08006",
    "53300",
    "57P01",
    "57P02",
    "57P03",
    "ECONNREFUSED",
    "ETIMEDOUT",
    "EHOSTUNREACH",
    "EAI_AGAIN",
    "ENOTFOUND",
  ].includes(code);
  return reply
    .header("cache-control", "private, no-store")
    .header("x-lzc-diagnostic-reference", diagnosticReference)
    .code(timeout ? 504 : unavailable ? 503 : 500)
    .send(
      operationFailureSchema.parse({
        error: `${scope}_operation_${timeout ? "timeout" : unavailable ? "unavailable" : "failed"}`,
        diagnosticReference,
      }),
    );
}
