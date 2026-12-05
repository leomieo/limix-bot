import { PluginIcon } from "../PluginIcon";
import { useOwnerOrAdmin } from "@/lib/use-owner-or-admin";
import { AppWindow, Brain, ChevronRight, FileText, Folder, Globe, Zap } from "lucide-react";
import { useMemo, useState } from "react";

import { t } from "@/lib/i18n";
import { usePageOpener } from "@/lib/page-open";
import { shortPath } from "@/lib/short-path";
import { SIDEBAR_INLINE, useMediaQuery } from "@/lib/use-media-query";
import { useStore, visibleMessages, type Bot, type Message } from "@/state/store";
import { AttachedFileChip } from "../AttachmentPreview";
import { recentChangedFiles, sharedFileReferences } from "../ComputerFilesPane";
import { useDesktopCapabilities } from "../DesktopCapabilities";
import { skillSwitchOn, useManagedSkills } from "../bot-settings/SkillsSection";
import type { SimplePageId } from "./page-registry";
import { Card, CardLabel, NavRow } from "./rows";
import { panelMemoryNotes } from "./memory-notes";
import { useMemoryDoc } from "./use-memory-doc";

export interface LibraryItems {
  pages: Array<{ messageId: string; title: string; url: string }>;
  apps: Array<{ messageId: string; title: string }>;
  shared: Array<NonNullable<ReturnType<ReturnType<typeof sharedFileReferences>["get"]>>>;
  unshared: string[];
}

/** What the bot made in the open conversation, newest first: its live published pages, its apps, and its files. */
export function libraryItems(bot: Bot, messages: readonly Message[] = visibleMessages(bot)): LibraryItems {
  const pages: LibraryItems["pages"] = [];
  const apps: LibraryItems["apps"] = [];
  const seenPages = new Set<string>();
  for (const message of [...messages].reverse()) {
    const page = message.publishedPage;
    if (page?.state === "live" && page.url && !seenPages.has(page.url)) {
      seenPages.add(page.url);
      pages.push({ messageId: message.id, title: page.title || page.url, url: page.url });
    }
    if (message.kind === "app" && message.app?.doc) apps.push({ messageId: message.id, title: message.app.title });
  }
  const references = sharedFileReferences(bot);
  const shared: LibraryItems["shared"] = [];
  const seenFiles = new Set<string>();
  for (const reference of references.values()) {
    if (seenFiles.has(reference.file.path)) continue;
    seenFiles.add(reference.file.path);
    shared.push(reference);
  }
  const unshared = recentChangedFiles(bot).filter((path) => !references.has(path));
  return { pages, apps, shared, unshared };
}

const FILES_VISIBLE = 6;
const fileName = (path: string) => path.slice(Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\")) + 1);

export function LibraryTab({ bot, onOpen }: { bot: Bot; onOpen: (page: SimplePageId) => void }) {
  const [expandedThread, setExpandedThread] = useState<string | null>(null);
  const showAll = expandedThread === bot.threadId;
  const { dispatch } = useStore();
  const canManagePlugins = useOwnerOrAdmin();
  const { capabilities } = useDesktopCapabilities();
  const openPage = usePageOpener();
  const phone = !useMediaQuery(SIDEBAR_INLINE, true);
  const skills = useManagedSkills(bot);
  const memory = useMemoryDoc(bot);
  const { pages, apps, shared, unshared } = useMemo(() => libraryItems(bot), [bot]);
  const showInChat = (messageId: string) => {
    dispatch({ type: "focusMessage", threadId: bot.threadId, messageId });
    if (phone) dispatch({ type: "toggleSettings", open: false });
  };
  const skillsOn = skills.skills.filter(skillSwitchOn).length;
  const notes = memory.docs ? panelMemoryNotes(memory.docs).length : null;
  const memoryValue = bot.memoryEnabled === false ? t("botPanel.memory.off")
    : notes === null ? (memory.error ? t("botPanel.memory.nothingYet") : undefined)
    : notes === 0 ? t("botPanel.memory.nothingYet")
    : notes === 1 ? t("botPanel.memory.note") : t("botPanel.memory.notes", { count: notes });
  const keeps = (
    <Card anchor="keeps">
      <NavRow data-panel-page="memory" icon={Brain} title={t("botPanel.memoryRow")} value={memoryValue} onClick={() => onOpen("memory")} />
      <NavRow
        data-panel-page="skills"
        icon={Zap}
        title={t("botSettings.simple.skills")}
        value={skills.loading ? undefined : skillsOn > 0 ? skillsOn : t("botPanel.none")}
        onClick={() => onOpen("skills")}
      />
      {canManagePlugins && <NavRow data-panel-page="plugins" icon={PluginIcon} title={t("plugins.botMenu")} onClick={() => onOpen("plugins")} />}
      <NavRow
        data-panel-page="folder"
        icon={Folder}
        title={t("computer.files.folder")}
        value={bot.cwd ? shortPath(bot.cwd, capabilities.host?.homeDir) : t("botPanel.folder.private")}
        onClick={() => onOpen("folder")}
      />
    </Card>
  );

  if (pages.length + apps.length + shared.length + unshared.length === 0) {
    return (
      <div data-panel-tabpanel="library">
        <p data-panel-empty="library" className="px-3 py-7 text-center text-[13px] leading-[18px] text-ink-tertiary">
          {t("botPanel.library.empty")}
        </p>
        {keeps}
      </div>
    );
  }
  return (
    <div data-panel-tabpanel="library">
      {pages.length > 0 && (
        <Card label={t("botPanel.library.pages")} anchor="pages">
          {pages.map((page) => (
            <NavRow key={page.url} data-panel-row="page" icon={Globe} title={<span className="block truncate">{page.title}</span>} hint={<span className="block truncate">{page.url}</span>} onClick={() => openPage(page.url)} />
          ))}
        </Card>
      )}
      {apps.length > 0 && (
        <Card label={t("botPanel.library.apps")} anchor="apps">
          {apps.map((app) => (
            <NavRow key={app.messageId} data-panel-row="app" icon={AppWindow} title={<span className="block truncate">{app.title}</span>} onClick={() => showInChat(app.messageId)} />
          ))}
        </Card>
      )}
      {shared.length + unshared.length > 0 && (
        <section data-panel-card="files">
          <CardLabel>{t("botPanel.library.files")} <span className="font-normal tabular-nums">({shared.length + unshared.length})</span></CardLabel>
          <div className="overflow-hidden rounded-xl border border-hairline/40 bg-inset/50">
            {shared.length > 0 && (
              <ul className="divide-y divide-hairline/40">
                {(showAll ? shared : shared.slice(0, FILES_VISIBLE)).map((reference) => (
                  <li key={reference.file.path} className="min-w-0">
                    <AttachedFileChip dense file={reference.file} message={reference.message} linked={reference.file.linked}
                      className="w-full max-w-none rounded-none border-0 bg-transparent" />
                  </li>
                ))}
              </ul>
            )}
            {shared.length > FILES_VISIBLE && (
              <button type="button" aria-expanded={showAll} onClick={() => setExpandedThread(showAll ? null : bot.threadId)}
                className="block min-h-8 w-full border-t border-hairline/40 px-2.5 text-start text-[12px] text-accent hover:bg-raised/70 focus-visible:outline-focus">
                {showAll ? t("attach.showLess") : t("attach.showMore", { count: shared.length - FILES_VISIBLE })}
              </button>
            )}
            {unshared.length > 0 && (
              <details className={shared.length > 0 ? "group border-t border-hairline/40" : "group"}>
                <summary className="flex min-h-8 cursor-pointer list-none items-center gap-2 px-2.5 text-[12px] text-ink-secondary hover:bg-raised/70 focus-visible:outline-focus">
                  <ChevronRight size={14} className="shrink-0 transition-transform group-open:rotate-90" aria-hidden="true" />
                  <span>{t("computer.files.notShared")}</span>
                  <span className="ms-auto tabular-nums">{unshared.length}</span>
                </summary>
                <p className="px-2.5 pb-2 text-[11px] text-ink-secondary">{t("computer.files.notSharedHint")}</p>
                <ul className="divide-y divide-hairline/40 border-t border-hairline/40">
                  {unshared.map((path) => (
                    <li key={path} title={path} className="flex min-h-8 min-w-0 items-center gap-2 px-2.5 py-1">
                      <FileText size={14} className="shrink-0 text-ink-secondary" aria-hidden="true" />
                      <span className="min-w-0 flex-1 truncate text-[12px] text-ink">{fileName(path)}</span>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </div>
        </section>
      )}
      <p className="mt-3 text-center text-[12px] text-ink-tertiary">{t("botPanel.library.scope")}</p>
      {keeps}
    </div>
  );
}
