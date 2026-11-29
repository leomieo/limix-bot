import { X } from "lucide-react";
import type { FailedComposerSend } from "@/lib/drafts";
import { t } from "@/lib/i18n";
import { lx } from "@/lib/limix-text";

export function ComposerDraftNotices({ hasDocument, onUseDocument, failedSends, onRetry, onDismiss }: {
  hasDocument: boolean;
  onUseDocument: () => void;
  failedSends: readonly FailedComposerSend[];
  onRetry: (failed: FailedComposerSend) => void;
  onDismiss: (id: string) => void;
}) {
  return (
    <>
      {hasDocument && (
        <button type="button" onClick={onUseDocument} aria-keyshortcuts="Tab"
          className="mb-2 flex max-w-full items-center gap-2 rounded-lg border border-hairline/60 bg-panel px-3 py-2 text-[13px] text-ink hover:bg-raised">
          {lx("Dùng văn bản vừa soạn", "Use this draft")}
          <kbd aria-hidden="true" className="rounded border border-hairline px-1 text-xs text-ink-secondary">Tab</kbd>
        </button>
      )}
      {failedSends.map((failed) => (
        <div
          key={failed.id}
          className="mb-2 flex items-center gap-2 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-[13px] text-danger"
        >
          <span className="min-w-0 flex-1 truncate">
            {t("composer.failed.notSent", {
              text: failed.text.trim() || t("composer.failed.attachment"),
            })}
          </span>
          <button
            type="button"
            onClick={() => onRetry(failed)}
            className="shrink-0 rounded px-2 py-1 font-medium hover:bg-danger/10"
          >
            {t("chat.retry")}
          </button>
          <button
            type="button"
            onClick={() => onDismiss(failed.id)}
            aria-label={t("composer.failed.dismissAria")}
            title={t("composer.failed.dismiss")}
            className="flex size-5 shrink-0 items-center justify-center rounded hover:bg-danger/10"
          >
            <X size={13} strokeWidth={2.5} />
          </button>
        </div>
      ))}
    </>
  );
}
