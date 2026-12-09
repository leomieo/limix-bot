import { createContext, useMemo, type ReactNode } from "react";
import type { Message } from "@/state/store";
import { collectMessageFiles, fileIdentity, splitMessageAttachments } from "./AttachmentGallery";

export interface TranscriptGlb {
  path: string;
  name: string;
  messageId: string;
}

export const GlbTranscript = createContext<readonly TranscriptGlb[]>([]);

export function GlbTranscriptProvider({ messages, children }: { messages: readonly Message[]; children: ReactNode }) {
  const models = useMemo(() => {
    const result: TranscriptGlb[] = [];
    for (const message of messages) {
      if (message.role !== "bot" || message.kind !== "text") continue;
      const { files } = splitMessageAttachments(message.attachments);
      const links = /\.glb\b/i.test(message.text ?? "") ? collectMessageFiles(message.text ?? "", files.map(file => file.path)) : [];
      for (const file of [...files, ...links]) {
        if (/\.glb$/i.test(file.name) || /\.glb$/i.test(fileIdentity(file.path))) {
          result.push({ path: file.path, name: file.name, messageId: message.id });
        }
      }
    }
    return result;
  }, [messages]);
  return <GlbTranscript value={models}>{children}</GlbTranscript>;
}
