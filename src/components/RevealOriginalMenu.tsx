// Right-click on a file a bot attached shows the original it was copied from in Finder or the file manager, never the
// app's own copy: an original that moved or is gone says so. Only the desktop app on the computer that holds the file
// offers it; a phone, the web or a window connected to another computer gets no menu.
import { useEffect, useRef, useState, type MouseEvent } from "react";
import { createPortal } from "react-dom";
import { Copy, Download, Eye, FolderOpen } from "lucide-react";
import { copyText } from "@/lib/copy-text";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/cn";
import { MENU_ITEM, MENU_SHEET } from "./menu-recipe";

const REVEALABLE_PATH = /^(?:\/(?!\/)|[a-zA-Z]:[\\/])/;
const ITEM_CLASS = `${MENU_ITEM} text-ink hover:bg-menu-hover [&>svg]:text-ink-secondary`;

type Reveal = NonNullable<NonNullable<Window["ogb"]>["revealInFolder"]>;

function revealBridge(): Reveal | undefined {
  const ogb = typeof window === "undefined" ? undefined : window.ogb;
  return ogb?.remoteClient?.active ? undefined : ogb?.revealInFolder;
}

type OpenFolder = NonNullable<NonNullable<Window["ogb"]>["openFolder"]>;

/** Opens a linked folder in Finder or Explorer on the desktop app that holds it; false lets the caller fall back. */
export async function openLinkedFolder(folderPath: string, open: OpenFolder | undefined = openFolderBridge()): Promise<boolean> {
  if (!open || !REVEALABLE_PATH.test(folderPath)) return false;
  try {
    return await open(folderPath) === "opened";
  } catch {
    return false;
  }
}

function openFolderBridge(): OpenFolder | undefined {
  const ogb = typeof window === "undefined" ? undefined : window.ogb;
  return ogb?.remoteClient?.active ? undefined : ogb?.openFolder;
}

export function canRevealOriginal(source: string | undefined, reveal: Reveal | undefined = revealBridge()): source is string {
  return Boolean(reveal) && typeof source === "string" && REVEALABLE_PATH.test(source);
}

export function revealOriginalLabel(platform: string | undefined): string {
  return t(platform === "darwin" ? "attach.showInFinder" : "attach.showInFolder");
}

/** Empty when shown; otherwise what to tell the person. */
export async function revealOriginal(source: string, reveal: Reveal): Promise<string> {
  try {
    const result = await reveal(source);
    return result === "shown" ? "" : t(result === "missing" ? "attach.originalMissing" : "attach.revealFailed");
  } catch {
    return t("attach.revealFailed");
  }
}

type InlineFileActions = { path: string; save: () => void; preview?: (event: { currentTarget: HTMLElement }) => void; saving?: boolean };

export function useRevealOriginalMenu(actions?: InlineFileActions) {
  const [at, setAt] = useState<{ left: number; top: number; source?: string; problem?: string } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  // Escape or a successful reveal removes the menu while its button has focus: give focus back to where it was.
  const returnFocus = useRef<HTMLElement | null>(null);
  const closeAndRestoreFocus = () => {
    setAt(null);
    const target = returnFocus.current;
    returnFocus.current = null;
    if (target?.isConnected) target.focus();
  };
  useEffect(() => {
    if (!at) return;
    menuRef.current?.querySelector<HTMLButtonElement>("button")?.focus();
    const close = (event: Event) => { if (!(event.target instanceof Node && menuRef.current?.contains(event.target))) setAt(null); };
    window.addEventListener("mousedown", close);
    window.addEventListener("scroll", close, true);
    return () => { window.removeEventListener("mousedown", close); window.removeEventListener("scroll", close, true); };
  }, [at]);
  const reveal = revealBridge();
  const label = revealOriginalLabel(typeof window === "undefined" ? undefined : window.ogb?.platform);
  const show = async (source: string) => {
    // Inline folder links open the folder itself through the bridge's directory-only checks.
    // Files (including executables) still use reveal, which never launches them.
    const opened = actions ? await openLinkedFolder(source) : false;
    const problem = opened ? "" : reveal ? await revealOriginal(source, reveal) : t("attach.revealFailed");
    if (!problem && menuRef.current?.contains(document.activeElement)) return closeAndRestoreFocus();
    setAt((current) => current?.source !== source ? current : problem ? { ...current, problem } : null);
  };
  return {
    /** Spread onto the element that holds one attachment. */
    targetProps: (source: string | undefined) => !actions && !canRevealOriginal(source, reveal) ? {} : {
      onContextMenu: (event: MouseEvent<HTMLElement>) => {
        event.preventDefault();
        event.stopPropagation();
        const active = document.activeElement;
        returnFocus.current = actions
          ? (event.target instanceof Element ? event.target.closest<HTMLElement>("button") : null) ?? event.currentTarget.querySelector<HTMLElement>("button") ?? event.currentTarget
          : active instanceof HTMLElement && active !== document.body ? active : event.currentTarget;
        setAt({ left: Math.max(8, Math.min(event.clientX, window.innerWidth - 268)), top: Math.max(8, Math.min(event.clientY, window.innerHeight - (actions ? 220 : 110))), source });
      },
    },
    menu: at && createPortal(
      <div ref={menuRef} role="group" aria-label={actions ? t("chat.file.actions") : label} style={{ left: at.left, top: at.top }}
        className={cn("fixed z-50 w-[260px]", MENU_SHEET)}
        onKeyDown={(event) => { if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); closeAndRestoreFocus(); } }}>
        {canRevealOriginal(at.source, reveal) && <button type="button" onClick={() => void show(at.source!)} title={at.source} className={ITEM_CLASS}>
          <FolderOpen size={16} />{label}
        </button>}
        {actions?.preview && <button type="button" onClick={() => { const opener = returnFocus.current; closeAndRestoreFocus(); if (opener?.isConnected) actions.preview?.({ currentTarget: opener }); }} className={ITEM_CLASS}>
          <Eye size={16} />{t("chat.file.preview")}
        </button>}
        {actions && <>
          <button type="button" disabled={actions.saving} onClick={() => { closeAndRestoreFocus(); actions.save(); }} className={ITEM_CLASS}>
            <Download size={16} />{t("chat.file.saveCopy")}
          </button>
          <button type="button" onClick={async () => {
            const opened = at;
            const result = await copyText(actions.path);
            if (result === "copied") {
              if (menuRef.current?.contains(document.activeElement)) closeAndRestoreFocus();
              else setAt(current => current === opened ? null : current);
            } else setAt(current => current === opened ? {...current, problem: t("common.copyFailed")} : current);
          }} className={ITEM_CLASS}><Copy size={16} />{t("chat.file.copyPath")}</button>
        </>}
        {at.problem && <p role="alert" className="px-2 pb-1 text-[13px] leading-[18px] text-danger">{at.problem}</p>}
      </div>,
      document.body,
    ),
  };
}
