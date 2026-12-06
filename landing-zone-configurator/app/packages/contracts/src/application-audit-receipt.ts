import { z } from "zod";

// Identifies a router token. This value cannot authenticate to the router.
export function applicationAuditReceipt(instance: string, token: string) {
  return `lzc-audit-v1:${z.uuid().parse(instance)}:${z.uuid().parse(token)}`;
}

const routerToken = "stackit_telemetryrouter_access_token";
const link = "stackit_telemetrylink";
const provider = "registry.opentofu.org/stackitcloud/stackit";
const nullable = <T extends z.ZodType>(value: T) => value.nullish();

function attributes(type: string, instance: string) {
  const common = {
    display_name: nullable(z.literal(instance.replaceAll("-", ""))),
    region: nullable(z.enum(["eu01", "eu02"])),
    status: nullable(z.string().regex(/^[a-z_]+$/)),
  };
  if (type === link)
    return z.strictObject({
      ...common,
      id: nullable(z.string().regex(/^project,[0-9a-f-]{36},eu0[12]$/)),
      description: nullable(
        z.literal(`Central audit routing for Application ${instance}`),
      ),
      enabled: nullable(z.boolean()),
      create_time: nullable(z.iso.datetime({ offset: true })),
      resource_type: nullable(z.literal("project")),
      resource_id: nullable(z.uuid()),
      telemetry_router_id: nullable(z.uuid()),
      access_token: z.null().optional(),
      access_token_wo: z.null().optional(),
      access_token_wo_version: nullable(z.literal(1)),
    });
  return z
    .strictObject({
      ...common,
      id: nullable(
        z.string().regex(/^[0-9a-f-]{36},eu0[12],[0-9a-f-]{36},[0-9a-f-]{36}$/),
      ),
      description: nullable(z.literal(`Ingestion for Application ${instance}`)),
      access_token: nullable(z.string()),
      access_token_id: nullable(z.uuid()),
      project_id: nullable(z.uuid()),
      instance_id: nullable(z.uuid()),
      creator_id: nullable(z.string().max(254)),
      expiration_time: nullable(z.iso.datetime({ offset: true })),
      ttl: nullable(z.number().int()),
    })
    .refine(
      (v) =>
        v.access_token == null ||
        (!!v.access_token_id &&
          v.access_token ===
            applicationAuditReceipt(instance, v.access_token_id)),
    );
}

export function applicationAuditPlan(instance: string) {
  return z.union(
    [routerToken, link].map((type) => {
      const mask = z.union([
        z.literal(false),
        z.strictObject({
          access_token: z.boolean().optional(),
          ...(type === link ? { access_token_wo: z.boolean().optional() } : {}),
        }),
      ]);
      return z.object({
        address: z.literal(`${type}.audit[0]`),
        mode: z.literal("managed"),
        type: z.literal(type),
        name: z.literal("audit"),
        index: z.literal(0),
        provider_name: z.literal(provider),
        change: z.object({
          before: attributes(type, instance).nullable(),
          after: attributes(type, instance).nullable(),
          before_sensitive: mask,
          after_sensitive: mask,
        }),
      });
    }),
  );
}

export function applicationAuditState(instance: string) {
  return z.union(
    [routerToken, link].map((type) =>
      z.object({
        module: z.undefined().optional(),
        mode: z.literal("managed"),
        type: z.literal(type),
        name: z.literal("audit"),
        provider: z.literal(`provider["${provider}"]`),
        instances: z
          .array(
            z.object({
              index_key: z.literal(0),
              attributes: attributes(type, instance),
              sensitive_attributes: z
                .array(
                  z.tuple([
                    z.strictObject({
                      type: z.literal("get_attr"),
                      value:
                        type === link
                          ? z.enum(["access_token", "access_token_wo"])
                          : z.literal("access_token"),
                    }),
                  ]),
                )
                .optional(),
            }),
          )
          .max(1),
      }),
    ),
  );
}
