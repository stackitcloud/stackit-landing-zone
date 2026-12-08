import { z } from "zod";

// New deployments use the qualified release engine. Historical engines are
// selected only by an immutable, operator-verified package and writer binding.
export const currentOpenTofuVersion = "1.12.6" as const;
export const retainedOpenTofuVersionSchema = z.enum([
  "1.12.5",
  currentOpenTofuVersion,
]);
export type RetainedOpenTofuVersion = z.infer<
  typeof retainedOpenTofuVersionSchema
>;
