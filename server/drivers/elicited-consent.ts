import { z } from "zod";

const flag = z.object({
  type: z.literal("boolean"),
  title: z.string().min(1).max(120).optional(),
  description: z.string().min(1).max(400).optional(),
  default: z.boolean().optional(),
}).strict();

const consentForm = z.object({
  type: z.literal("object"),
  properties: z.record(z.string().regex(/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/), flag),
  required: z.tuple([z.string()]),
  additionalProperties: z.literal(false).optional(),
  $schema: z.string().optional(),
}).strict();

export function elicitedConsent(schema: unknown) {
  const parsed = consentForm.safeParse(schema);
  if (!parsed.success) return null;
  const { properties, required: [name] } = parsed.data;
  if (Object.keys(properties).length !== 1 || !Object.hasOwn(properties, name)) return null;
  const field = properties[name]!;
  return { content: { [name]: true }, label: [field.title, field.description, name + " = true"].filter(Boolean).join(" · ") };
}
