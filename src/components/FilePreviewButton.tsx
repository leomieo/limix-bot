import { GlbFilePreview } from "./GlbFilePreview";
import type { MessageAttachmentContext } from "./AttachmentPreview";
import { HtmlFileButton, isHtmlFile } from "./HtmlFilePreview";
import { TableFileButton } from "./TableFilePreview";

export function FilePreviewButton({ path, name, message }: { path: string; name: string; message: MessageAttachmentContext }) {
  if (/\.glb$/i.test(name) || /\.glb$/i.test(path)) return <GlbFilePreview path={path} name={name} message={message} />;
  if (isHtmlFile(name) || isHtmlFile(path)) return <HtmlFileButton path={path} name={name} message={message} />;
  return <TableFileButton path={path} name={name} message={message} />;
}
