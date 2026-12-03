import { createHash } from "node:crypto";
import { addAbortListener } from "node:events";
import { request as httpRequest, type IncomingMessage } from "node:http";
import { request as httpsRequest } from "node:https";
import { isIP } from "node:net";
import { redactSecretsInText } from "../shared/redact.ts";
import { boxRefusal } from "./bot-box/egress-gate.ts";
import { resolveTarget } from "./browser/egress/gate.ts";

export const MAX_PAGE_BYTES = 1_048_576;
const PRIVATE_PARAMETER = /(?:token|api.?key|secret|password|passwd|cookie|credential|auth|signature|^sig$|^code$|session|x-amz-|x-goog-)/i;

export function publicSourceUrl(input: string): URL {
  if (typeof input !== "string" || input.length > 2048) throw new Error("Invalid source URL");
  let url: URL;
  try { url = new URL(input); } catch { throw new Error("Invalid source URL"); }
  if (!["http:", "https:"].includes(url.protocol) || url.port || url.username || url.password
      || !url.hostname.includes(".") && !isIP(url.hostname.replace(/^\[|\]$/g, ""))
      || [...url.searchParams.keys()].some(key => PRIVATE_PARAMETER.test(key))
      || redactSecretsInText(decodeURIComponent(url.href)) !== decodeURIComponent(url.href)) {
    throw new Error("Source must be a public HTTP(S) URL without credentials");
  }
  url.hash = "";
  return url;
}

export type FetchedPage = { html: string; content_hash: string; fetched_at: string; source_url: string };

async function abortable<T>(work: Promise<T>, signal: AbortSignal) {
  signal.throwIfAborted();
  let stop: ReturnType<typeof addAbortListener> | undefined;
  try {
    return await Promise.race([work, new Promise<never>((_, fail) => {
      stop = addAbortListener(signal, () => fail(new Error("Collection interrupted")));
    })]);
  } finally { stop?.[Symbol.dispose](); }
}

export async function fetchKnowledgePage(input: string, signal: AbortSignal): Promise<FetchedPage> {
  let url = publicSourceUrl(input);
  const visited = new Set<string>();
  while (visited.size < 5) {
    if (visited.has(url.href)) throw new Error("Source redirects in a loop");
    visited.add(url.href);
    const host = url.hostname.replace(/^\[|\]$/g, "");
    const addresses = await abortable(resolveTarget(host), signal);
    const port = url.protocol === "https:" ? 443 : 80;
    if (!addresses.length || await boxRefusal({ host, port }, addresses)) throw new Error("Source blocked by network policy");
    signal.throwIfAborted();
    // Connect to the checked literal. Keep the original host only for HTTP Host and TLS certificate verification.
    const response = await new Promise<IncomingMessage>((resolve, reject) => {
      const request = (port === 443 ? httpsRequest : httpRequest)({
        hostname: addresses[0]!.address, port, agent: false, signal,
        ...(port === 443 ? { servername: isIP(host) ? undefined : host } : {}),
        path: url.pathname + url.search, headers: {
          host: url.host, accept: "text/html", "accept-encoding": "identity", "user-agent": "LimixBot-Knowledge/1",
        },
      }, resolve);
      request.once("error", () => reject(new Error("Source connection failed")));
      request.end();
    });
    try {
      const status = response.statusCode ?? 0;
      if ([301, 302, 303, 307, 308].includes(status) && response.headers.location) {
        const next = publicSourceUrl(new URL(response.headers.location, url).href);
        if (url.protocol === "https:" && next.protocol === "http:") throw new Error("Insecure source redirect");
        url = next;
        continue;
      }
      if (status !== 200) throw new Error("Source returned HTTP " + status);
      if (!/^text\/html(?:;|$)/i.test(response.headers["content-type"] ?? "")
          || !["identity", undefined].includes(response.headers["content-encoding"])) throw new Error("Source must return uncompressed HTML");
      if (Number(response.headers["content-length"]) > MAX_PAGE_BYTES) throw new Error("Source exceeds size limit");
      const chunks: Buffer[] = [];
      let bytes = 0;
      for await (const chunk of response) {
        bytes += chunk.length;
        if (bytes > MAX_PAGE_BYTES) throw new Error("Source exceeds size limit");
        chunks.push(Buffer.from(chunk));
      }
      const body = Buffer.concat(chunks);
      const charset = /charset=["']?([a-z0-9_-]+)/i.exec(response.headers["content-type"] ?? "")?.[1] ?? "utf-8";
      return { html: new TextDecoder(charset).decode(body), source_url: url.href,
        content_hash: createHash("sha256").update(body).digest("hex"), fetched_at: new Date().toISOString() };
    } finally { response.destroy(); }
  }
  throw new Error("Too many source redirects");
}
