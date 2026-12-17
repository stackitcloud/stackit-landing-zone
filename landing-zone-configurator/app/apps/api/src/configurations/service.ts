import { randomUUID } from "node:crypto";
import {
  type EditorDraft,
  importTfvarsValues,
  readEditorDraft,
} from "@lzc/domain";
import type pg from "pg";
import { z } from "zod";
import { buildAssistantKnowledge } from "../assistant/knowledge.js";
import type { Session } from "../auth/store.js";
import { withTenant } from "../storage/database.js";
import { parseTfvarsImport } from "./tfvars-import.js";

export class ConfigurationError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code);
  }
}

type Row = {
  id: string;
  name: string;
  revision: number;
  updated_at: Date;
  document: unknown;
  state_keys?: string[];
  deletion_blocker?: string | null;
};

function summary(row: Row) {
  return {
    id: row.id,
    name: row.name,
    revision: row.revision,
    updatedAt: row.updated_at.toISOString(),
    ...(row.state_keys ? { stateKeys: row.state_keys } : {}),
    canDelete: !row.deletion_blocker,
    deletionBlocker: row.deletion_blocker ?? null,
  };
}

function document(input: unknown): EditorDraft {
  try {
    const draft = readEditorDraft(input);
    z.string().trim().min(1).max(64).parse(draft.name);
    return draft;
  } catch {
    throw new ConfigurationError(400, "invalid_configuration_document");
  }
}

export class Configurations {
  constructor(
    private readonly pool: pg.Pool,
    private readonly parseImport = parseTfvarsImport,
  ) {}

  async importPreview(
    session: Session,
    input: { content: string; format: "hcl" | "json"; name: string },
  ) {
    await this.work(session, async () => {});
    const result = await this.parseImport(input.content, input.format);
    if (result.issues?.length) return { issues: result.issues };
    return importTfvarsValues(result.values, randomUUID(), input.name);
  }

  forgetPreview(session: Session, id: string, revision: number) {
    return withTenant(
      this.pool,
      session,
      async (client) =>
        (
          await client.query(
            "SELECT lzc_auth.configuration_forget_preview($1,$2,$3) AS value",
            [
              session.id,
              z.uuid().parse(id),
              z.number().int().positive().parse(revision),
            ],
          )
        ).rows[0].value,
    );
  }

  forget(
    session: Session,
    id: string,
    revision: number,
    sha256: string,
    name: string,
  ) {
    return withTenant(this.pool, session, async (client) => {
      await client.query(
        "SELECT lzc_auth.configuration_forget($1,$2,$3,$4,$5)",
        [
          session.id,
          z.uuid().parse(id),
          z.number().int().positive().parse(revision),
          z
            .string()
            .regex(/^[a-f0-9]{64}$/)
            .parse(sha256),
          z.string().min(1).max(64).parse(name),
        ],
      );
    });
  }

  private work<T>(
    session: Session,
    task: (client: pg.PoolClient) => Promise<T>,
  ) {
    return withTenant(this.pool, session, async (client) => {
      await client.query(
        "SELECT lzc_auth.authorize_application($1,$2,'publish')",
        [session.id, session.tenantId],
      );
      return task(client);
    });
  }

  list(session: Session) {
    return this.work(session, async (client) => {
      const result = await client.query<Row>(
        `SELECT c.id,c.name,c.revision,c.updated_at,lzc.configuration_deletion_blocker(c.id) AS deletion_blocker,
         ARRAY(SELECT s.state_key FROM lzc.platform_states s
           WHERE s.tenant_id=c.tenant_id AND s.configuration_id=c.id::text
           UNION SELECT a.state_key FROM lzc.state_configuration_aliases a
           WHERE a.tenant_id=c.tenant_id AND a.configuration_id=c.id::text) AS state_keys
         FROM lzc.configurations c ORDER BY c.updated_at DESC,c.id DESC LIMIT 200`,
      );
      return result.rows.map(summary);
    });
  }

  get(session: Session, id: string) {
    return this.work(session, async (client) => {
      const result = await client.query<Row>(
        "SELECT *,lzc.configuration_deletion_blocker(id) AS deletion_blocker FROM lzc.configurations WHERE id=$1",
        [z.uuid().parse(id)],
      );
      const row = result.rows[0];
      if (!row) throw new ConfigurationError(404, "configuration_not_found");
      return { ...summary(row), draft: readEditorDraft(row.document) };
    });
  }

  create(
    session: Session,
    input: unknown,
    templateAdvice?: { id: string; revision: number },
  ) {
    const draft = document(input);
    return this.work(session, async (client) => {
      const result = await client.query<Row>(
        "INSERT INTO lzc.configurations(id,tenant_id,created_by,name,document) VALUES($1,$2,$3,$4,$5) RETURNING *",
        [
          randomUUID(),
          session.tenantId,
          session.userId,
          draft.name,
          JSON.stringify(draft),
        ],
      );
      const row = result.rows[0];
      if (!row) throw new ConfigurationError(503, "configuration_save_failed");
      if (templateAdvice) {
        const context = await client.query(
          "INSERT INTO lzc.assistant_configuration_context(configuration_id,advice_id,tenant_id,created_by,advice_revision,expires_at,messages,workspace_shared) SELECT $1,id,tenant_id,created_by,revision,expires_at,messages,true FROM lzc.assistant_template_advice WHERE id=$2 AND revision=$3 AND created_by=$4 AND expires_at>now() AND recommendation->>'knowledgeSha256'=$5 RETURNING configuration_id",
          [
            row.id,
            z.uuid().parse(templateAdvice.id),
            z.number().int().positive().parse(templateAdvice.revision),
            session.userId,
            buildAssistantKnowledge().sha256,
          ],
        );
        if (!context.rowCount)
          throw new ConfigurationError(409, "template_advice_changed");
      }
      return { ...summary(row), draft: readEditorDraft(row.document) };
    });
  }

  update(session: Session, id: string, revision: number, input: unknown) {
    const draft = document(input);
    z.uuid().parse(id);
    z.number().int().positive().parse(revision);
    return this.work(session, async (client) => {
      const result = await client.query<Row>(
        "UPDATE lzc.configurations SET name=$3,document=$4,revision=revision+1,updated_at=now() WHERE id=$1 AND revision=$2 RETURNING *",
        [id, revision, draft.name, JSON.stringify(draft)],
      );
      const row = result.rows[0];
      if (!row) {
        const found = await client.query(
          "SELECT id FROM lzc.configurations WHERE id=$1",
          [id],
        );
        throw new ConfigurationError(
          found.rowCount ? 409 : 404,
          found.rowCount ? "configuration_changed" : "configuration_not_found",
        );
      }
      return { ...summary(row), draft: readEditorDraft(row.document) };
    });
  }

  remove(session: Session, id: string, revision: number) {
    z.uuid().parse(id);
    z.number().int().positive().parse(revision);
    return this.work(session, async (client) => {
      await client.query("SELECT lzc.lock_configuration_deletion()");
      const result = await client.query(
        "DELETE FROM lzc.configurations WHERE id=$1 AND revision=$2 RETURNING id",
        [id, revision],
      );
      if (!result.rowCount) {
        const found = await client.query(
          "SELECT id FROM lzc.configurations WHERE id=$1",
          [id],
        );
        throw new ConfigurationError(
          found.rowCount ? 409 : 404,
          found.rowCount ? "configuration_changed" : "configuration_not_found",
        );
      }
    });
  }
}
