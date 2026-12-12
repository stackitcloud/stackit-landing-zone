import { z } from "zod";

// Only bounded public codes and a server-generated correlation ID cross the API.
// Database messages, SQL, stack traces and input values are never public errors.
export const operationFailureSchema = z.object({
  error: z.string().regex(/^[a-z][a-z0-9_]{0,95}$/),
  diagnosticReference: z.uuid().optional(),
});
