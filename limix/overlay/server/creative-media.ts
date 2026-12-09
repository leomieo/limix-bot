import { extname } from "node:path";
import { openMessageFile, messageAttachments } from "./message-file.ts";
import { CreativeError } from "./creative-contract.ts";

const audioFormats = { ".wav": "wav", ".mp3": "mp3" } as const;
type Format = "wav" | "mp3" | "png" | "jpeg";
export type CreativeMediaFile = { bytes: Buffer; format: Format };
const audioLimit = 12 * 1024 * 1024;
const imageLimit = 8 * 1024 * 1024;

export async function readCreativeMedia(message: string, name: string, kind: "audio" | "image", root: string): Promise<CreativeMediaFile> {
  const matches = [...new Set(messageAttachments(message).filter(entry => entry.name === name).map(entry => entry.path))];
  if (matches.length !== 1) throw new CreativeError(400, "Attach one matching file to this request. Use unique attachment names.");
  const extension = extname(matches[0]!).toLowerCase();
  const format = extension === ".png" ? "png" : extension === ".jpg" || extension === ".jpeg" ? "jpeg" : audioFormats[extension as keyof typeof audioFormats];
  if (!format || (kind === "audio") !== (format === "wav" || format === "mp3")) {
    throw new CreativeError(400, kind === "audio" ? "Attach a WAV or MP3 file." : "Attach a PNG or JPEG image.");
  }
  const file = await openMessageFile(matches[0]!, [root], kind === "audio" ? audioLimit : imageLimit);
  try {
    const bytes = await file.handle.readFile();
    const header = bytes.subarray(0, 12);
    const valid = format === "png" ? header.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"))
      : format === "jpeg" ? header.subarray(0, 3).equals(Buffer.from("ffd8ff", "hex"))
        : format === "wav" ? header.toString("ascii", 0, 4) === "RIFF" && header.toString("ascii", 8, 12) === "WAVE"
          : header.toString("ascii", 0, 3) === "ID3" || (header[0] === 0xff && ((header[1] ?? 0) & 0xe0) === 0xe0);
    if (!valid) throw new CreativeError(422, "The file contents do not match the attachment format.");
    return { bytes, format };
  } finally { await file.handle.close(); }
}
