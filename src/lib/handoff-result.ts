import { fromMarkdown } from "mdast-util-from-markdown";
import type { Message } from "@/state/store";
import { windowsPathDestinations } from "../../shared/markdown-windows-paths";

const PREVIEW_MAX = 140;

export interface HandoffResult {
  preview: string;
  more: string | null;
}

type MarkdownNode = { type: string; children?: readonly MarkdownNode[]; value?: string; alt?: string | null };

function previewText(node: MarkdownNode): string {
  if (node.children) return node.children.map(previewText).join("");
  if (node.type === "text" || node.type === "inlineCode") return node.value ?? "";
  if (node.type === "image" || node.type === "imageReference") return node.alt ?? "";
  return "";
}

export function handoffResult(message: Pick<Message, "roomRequest" | "tool">): HandoffResult | null {
  if (message.roomRequest?.phase !== "result") return null;
  const body = message.tool?.output?.trim();
  if (!body) return null;
  const [first = "", ...rest] = body.split("\n");
  const line = previewText(fromMarkdown(first, { mdastExtensions: [windowsPathDestinations] })).trim();
  if (line.length > PREVIEW_MAX) return { preview: `${line.slice(0, PREVIEW_MAX - 1).trimEnd()}…`, more: body };
  if (line !== first.trim()) return { preview: line, more: body };
  const remainder = rest.join("\n").trim();
  return { preview: line, more: remainder || null };
}
