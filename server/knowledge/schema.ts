import { z } from "zod";

const id = z.uuid();
const title = z.string().trim().min(1).max(180);
const body = z.string().min(1).max(131_072);
const tags = z.array(z.string().trim().min(1).max(64)).max(24);
const version = z.number().int().positive();
const visibility = z.enum(["private", "shared"]);
const status = z.enum(["verified", "unverified", "rejected"]);
const properties = z.record(z.string().regex(/^[\p{L}\p{N} _-]{1,64}$/u), z.union([z.string().max(500), z.number().finite(), z.boolean(), z.array(z.string().max(200)).max(12)]));
const query = z.string().trim().min(1).max(400);
const limit = z.number().int().min(1).max(100).optional();
const docRef = z.strictObject({ document_id: id });
const versioned = docRef.extend({ version });
const list = z.strictObject({ limit, offset: z.number().int().min(0).max(100_000).optional(), tags: tags.optional(), verified_only: z.boolean().optional() });
const empty = z.strictObject({});

export const documentReaders = versioned.extend({ bot_ids: z.array(z.string().regex(/^[\w-]{1,128}$/)).max(24) });

export const knowledgeSchemas = {
  create: z.strictObject({ title, body, tags: tags.optional(), visibility: visibility.optional(),
    source_type: z.enum(["note", "web", "import", "analysis"]).optional(),
    source_url: z.httpUrl().max(2048).optional(), source_hash: z.string().regex(/^[a-f0-9]{64}$/).optional(),
    archive_id: id.optional(), fetched_at: z.iso.datetime({ offset: true }).optional(), author: z.string().max(200).optional(),
    format: z.enum(["md", "canvas", "base"]).optional(), properties: properties.optional() }),
  read: docRef.extend({ version: version.optional() }),
  update: versioned.extend({ title: title.optional(), body: body.optional(), tags: tags.optional(), properties: properties.optional() }),
  delete: versioned,
  search: list.extend({ query, token_budget: z.number().int().min(64).max(4000).optional() }),
  list, list_sources: list, history: docRef,
  verify_source: versioned.extend({ verification_status: status }),
  link: versioned.extend({ target_id: id }),
  backlinks: docRef, graph: z.strictObject({ document_id: id.optional(), limit }), index: empty,
  memory_store: z.strictObject({ text: z.string().trim().min(1).max(1000) }),
  memory_recall: z.strictObject({ query, limit }), memory_consolidate: empty,
  export: z.strictObject({ document_id: id.optional(), limit, offset: z.number().int().min(0).max(100_000).optional() }),
  import: z.strictObject({ files: z.array(z.strictObject({ path: z.string().min(1).max(260), content: z.string().min(1).max(150_000) })).min(1).max(64), dry_run: z.boolean().optional() }),
  get_stats: empty,
};

export type KnowledgeAction = keyof typeof knowledgeSchemas;
export type CreateDocument = z.infer<typeof knowledgeSchemas.create>;
export type ListDocuments = z.infer<typeof list>;
export type KnowledgeScope = {
  workspaceId: string;
  ownerId: string;
  botId: string;
  canWrite?: boolean;
  readShared?: boolean;
  writeShared?: boolean;
  review?: boolean;
  memoryEnabled?: boolean;
  memoryWrite?: boolean;
  memoryId?: string;
};

export type KnowledgeDocument = {
  document_id: string; workspace_id: string; owner_id: string; bot_id: string; visibility: "private" | "shared";
  title: string; body: string; source_type: NonNullable<CreateDocument["source_type"]>; source_url: string | null;
  source_hash: string | null; archive_id: string | null; author: string | null; format: "md" | "canvas" | "base";
  content_hash: string; created_at: string; updated_at: string; fetched_at: string | null;
  verification_status: "unverified" | "verified" | "rejected"; confidence: number | null;
  tags: string[]; version: number; retention_policy: "manual"; warnings: string[]; summary: string; entities: string[];
  properties?: NonNullable<CreateDocument["properties"]>;
  reader_bot_ids?: string[];
  category?: string; quality?: { has_source: boolean; has_substance: boolean; needs_review: boolean };
};

export class KnowledgeError extends Error {
  readonly status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}
