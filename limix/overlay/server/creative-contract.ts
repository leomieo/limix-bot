import { z } from "zod";
import { CREATIVE_OPERATIONS } from "../shared/creative-templates.ts";

const line = (max: number) => z.string().trim().min(1).max(max).regex(/^[^\p{Cc}\p{Cs}]+$/u);
const color = z.string().regex(/^#[a-fA-F0-9]{6}$/);
export const creativeInput = z.object({
  operation: z.enum(CREATIVE_OPERATIONS),
  title: line(84),
  caption: line(160).optional(),
  items: z.array(line(120)).max(6).optional(),
  foreground: color.optional(),
  background: color.optional(),
  accent: color.optional(),
  language: z.enum(["en", "vi"]).optional(),
  aspect: z.enum(["wide", "vertical", "square"]).optional(),
  duration: z.number().int().min(1).max(8).optional(),
  quality: z.enum(["draft", "preview"]).optional(),
  shape: z.enum(["cube", "pyramid"]).optional(),
  output: z.enum(["preview", "source", "captions", "svg"]).optional(),
  image_attachment: line(180).optional(),
  voice_attachment: line(180).optional(),
  music_attachment: line(180).optional(),
  music_gain: z.number().min(0).max(1).optional(),
}).strict().superRefine((input, ctx) => {
  const issue = (field: string, message: string) => ctx.addIssue({ code: "custom", path: [field], message });
  if (input.image_attachment && (input.operation !== "graphic" || input.output === "svg")) issue("image_attachment", "Use a PNG preview or source with the graphic operation.");
  if (input.voice_attachment && input.operation !== "video") issue("voice_attachment", "Audio is available with the video operation.");
  if (input.music_attachment && input.operation !== "video") issue("music_attachment", "Audio is available with the video operation.");
  if (input.music_gain !== undefined && !input.music_attachment) issue("music_gain", "Music gain requires a music attachment.");
});

export type CreativeInput = z.infer<typeof creativeInput>;
const { properties, required } = z.toJSONSchema(creativeInput, { target: "draft-7" });
export const creativeToolSchema = {
  type: "object", additionalProperties: false, properties: properties ?? {}, required,
};


export class CreativeError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
