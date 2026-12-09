import { lazy, Suspense, use, useState, type MouseEvent } from "react";
import { Box } from "lucide-react";
import { lx } from "@/lib/limix-text";
import { fileIdentity } from "./AttachmentGallery";
import { useLocalFileSave, type MessageAttachmentContext } from "./AttachmentPreview";
import { GlbTranscript, type TranscriptGlb } from "./GlbTranscript";
import { SaveIconButton } from "./HtmlFilePreview";
import { TableDialog } from "./RichTable";

const Viewer = lazy(() => import("./GlbViewer"));

function modelKey(model: { path: string; messageId: string }): string {
  return JSON.stringify([model.messageId, fileIdentity(model.path)]);
}

function ModelDialog({ path, name, message, trigger, onClose }: {
  path: string;
  name: string;
  message: MessageAttachmentContext;
  trigger: HTMLButtonElement;
  onClose: () => void;
}) {
  const transcript = use(GlbTranscript);
  const original = { path, name, messageId: message.messageId };
  const originalKey = modelKey(original);
  const options = transcript.some(model => modelKey(model) === originalKey) ? transcript : [...transcript, original];
  const [choice, setChoice] = useState(originalKey);
  const selected = options.find(model => modelKey(model) === choice) ?? original;
  const scope = { threadId: message.threadId, messageId: selected.messageId };
  const save = useLocalFileSave(selected.path, selected.name, scope);
  const label = lx("Mô hình trong cuộc trò chuyện", "Models in this conversation");
  const caption = (model: TranscriptGlb, index: number) => {
    const revision = /(?:^|[\\/])([0-9a-f]{8})-[0-9a-f-]{27}[\\/]model\.glb$/i.exec(fileIdentity(model.path))?.[1];
    return `${index + 1}. ${model.name}${revision ? ` · ${revision}` : ""}`;
  };
  return <TableDialog title={selected.name} returnFocus={trigger} onClose={onClose}>
    {options.length > 1 && <label className="flex flex-wrap items-center gap-2 px-3 pb-2 text-sm text-ink-secondary">
      <span>{label}</span>
      <select className="min-w-0 max-w-full rounded-md border border-hairline bg-panel px-2 py-1 text-ink"
        value={modelKey(selected)} onChange={event => setChoice(event.target.value)}>
        {options.map((model, index) => <option key={modelKey(model)} value={modelKey(model)}>{caption(model, index)}</option>)}
      </select>
    </label>}
    <Suspense fallback={<p role="status" className="p-4">{lx("Đang mở mô hình…", "Opening model…")}</p>}>
      <Viewer key={modelKey(selected)} path={selected.path} message={scope} download={<SaveIconButton name={selected.name} save={save} retryable={save.retryable} />} />
    </Suspense>
  </TableDialog>;
}

export function GlbFilePreview({ path, name, message }: { path: string; name: string; message: MessageAttachmentContext }) {
  const [trigger, setTrigger] = useState<HTMLButtonElement | null>(null);
  const label = lx("Xem mô hình 3D", "View 3D model");
  return <>
    <button type="button" className="table-action" title={label} aria-label={label} onClick={(event: MouseEvent<HTMLButtonElement>) => setTrigger(event.currentTarget)}><Box size={15} /></button>
    {trigger && <ModelDialog key={message.threadId} path={path} name={name} message={message} trigger={trigger} onClose={() => setTrigger(null)} />}
  </>;
}
