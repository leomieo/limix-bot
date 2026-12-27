import { WorkingFolders, workingFolderSourceName } from "./WorkingFolders";
import type { WorkingFolder } from "../../shared/working-folders";
import { SharedFolderPicker } from "./SharedFolderPicker";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import {
  applyTeamPlan,
  planAccess,
  planNeedsLocalAutoConsent,
  planTeamChange,
  teamBots,
  teamEffortChoices,
  teamModelChoices,
  teamResultCounts,
  type TeamApprovalMode,
  type TeamChange,
  type TeamPlanRow,
  type TeamResultRow,
} from "@/lib/team-bulk-settings";
import { api, desktopApprovalBridge, persistBotUpdate, useStore } from "@/state/store";
import { useTeamPeople } from "@/state/team-people";
import { EFFORT_LEVELS, type EffortLevel } from "../../shared/wire";
import { saveAccess } from "./bot-access/access";
import { useTeamName } from "./bot-access/ShareBotButton";
import { approvalModeOptions } from "./ApprovalModeSelector";
import { LocalComputerAutoWarning } from "./LocalComputerAutoWarning";
import { effortLabel } from "./ModelPicker";
import { Select } from "./Select";
import { TeamPlugins } from "./BotPlugins";

type Tab = "workspace" | "approval" | "model" | "access" | "plugins";
const KEEP = "";
const ENGINE_DEFAULT = "default";
const ADD = "chat";
const REMOVE = "remove";

export function TeamSettingsRows({ rows }: { rows: ReadonlyArray<TeamPlanRow | TeamResultRow> }) {
  return (
    <ul className="flex flex-col gap-1" data-testid="team-settings-rows">
      {rows.map((row) => {
        const [label, tone] = row.status === "apply" ? [t("teamSettings.row.willChange"), "text-accent"]
          : row.status === "applied" ? [t("teamSettings.row.applied"), "text-success"]
            : row.status === "unchanged" ? [t("teamSettings.row.unchanged"), "text-ink-secondary"]
              : [t("teamSettings.row.skipped", { reason: row.reason }), "text-warning"];
        return (
          <li key={row.bot.id} className="flex items-start justify-between gap-3 rounded-lg bg-inset px-3 py-1.5 text-[13px]">
            <span className="min-w-0 truncate text-ink">{row.bot.name}</span>
            <span className={cn("max-w-[65%] text-right text-[12px]", tone)}>{label}</span>
          </li>
        );
      })}
    </ul>
  );
}

export function TeamSettingsDialog({ team, onClose }: { team: string; onClose: () => void }) {
  const { state, dispatch } = useStore();
  const [tab, setTab] = useState<Tab>("workspace");
  const [folder, setFolder] = useState<string | null>(null);
  const [workingFolders, setWorkingFolders] = useState<WorkingFolder[]>([]);
  const [workspaceTarget, setWorkspaceTarget] = useState(KEEP);
  const folderSelection = useRef(0);
  const [target, setTarget] = useState(KEEP);
  const [folderError, setFolderError] = useState("");
  const [mode, setMode] = useState<TeamApprovalMode | null>(null);
  const [model, setModel] = useState<string>(KEEP);
  const [effort, setEffort] = useState<string>(KEEP);
  const [everyone, setEveryone] = useState<string>(KEEP);
  const [person, setPerson] = useState<string>(KEEP);
  const [personAction, setPersonAction] = useState<string>(ADD);
  const teamName = useTeamName();
  const teamPeople = useTeamPeople();
  // Admins and owners always edit every bot, so only Users are offered.
  const members = useMemo(() => (teamPeople?.people ?? []).filter((one) => one.role === "member").sort((a, b) => a.name.localeCompare(b.name)), [teamPeople]);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [results, setResults] = useState<TeamResultRow[] | null>(null);
  const [consent, setConsent] = useState(false);
  const dialog = useRef<HTMLDivElement>(null);

  const bots = useMemo(() => teamBots(state.bots, team), [state.bots, team]);
  const latestBots = useRef(state.bots);
  latestBots.current = state.bots;
  const models = useMemo(() => teamModelChoices(bots, state.instances), [bots, state.instances]);
  const efforts = useMemo(() => teamEffortChoices(bots, state.instances, EFFORT_LEVELS), [bots, state.instances]);
  const commonFolder = bots.length && bots.every(bot => bot.cwd === bots[0].cwd) ? bots[0].cwd ?? "" : "";
  const selectedBot = bots.find(bot => bot.id === workspaceTarget);
  const workspaceFolder = folder ?? (workspaceTarget ? selectedBot?.cwd ?? "" : commonFolder);
  const teamFolders = [...new Set(bots.flatMap(bot => bot.cwd ? [bot.cwd] : []))];
  const selectWorkspaceTarget = (id: string) => {
    if (id === workspaceTarget) return;
    folderSelection.current++;
    setWorkspaceTarget(id);
    setFolder(null);
    setWorkingFolders([]);
    setFolderError("");
  };
  const selection = folderSelection.current;
  const chooseWorkspaceFolder = (path: string) => {
    if (folderSelection.current === selection) setFolder(path);
  };
  const chooseFolder = async () => {
    setFolderError("");
    try {
      const chosen = await window.ogb?.pickFolder?.(workspaceFolder);
      if (chosen) chooseWorkspaceFolder(chosen);
    } catch (error) {
      if (folderSelection.current === selection) setFolderError(error instanceof Error ? error.message : String(error));
    }
  };
  const nextPrimary = folder?.trim();
  const change: TeamChange | null = tab === "plugins" ? null : tab === "workspace"
    ? nextPrimary || workingFolders.length ? { kind: "workspace", cwd: nextPrimary, folders: workingFolders } : null
    : tab === "approval"
    ? mode ? { kind: "approval", mode } : null
    : tab === "access" ? everyone === KEEP && person === KEEP ? null
      : {
        kind: "access",
        ...(everyone === KEEP ? {} : { everyone: everyone === ADD ? "chat" : "none" }),
        ...(person === KEEP ? {} : { person: { email: person, level: personAction === REMOVE ? null : "chat" } }),
      }
    : model === KEEP && effort === KEEP ? null
      : {
        kind: "model",
        ...(model === KEEP ? {} : { model }),
        ...(effort === KEEP ? {} : { effort: effort === ENGINE_DEFAULT ? null : effort as EffortLevel }),
      };
  const targetId = tab === "workspace" ? workspaceTarget : tab === "approval" ? target : KEEP;
  const targets = targetId ? bots.filter(bot => bot.id === targetId) : bots;
  const plan = change ? planTeamChange(targets, state.instances, change) : [];
  const applying = plan.filter((row) => row.status === "apply").length;

  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialog.current?.querySelector<HTMLElement>("button")?.focus();
    return () => { if (opener?.isConnected) opener.focus(); };
  }, []);

  const run = async (acknowledgeLocalAuto: boolean) => {
    if (running || !applying) return;
    setRunning(true);
    setProgress(0);
    const outcome = await applyTeamPlan(plan, async (bot, patch) => {
      const saved = await persistBotUpdate(bot.id, patch, new AbortController().signal, api, desktopApprovalBridge(), bot);
      dispatch({ type: "botPatched", bot: saved });
    }, {
      acknowledgeLocalAuto, onProgress: setProgress,
      share: async (bot) => {
        const latest = latestBots.current.find((one) => one.id === bot.id) ?? bot;
        const row = change?.kind === "access" ? planAccess(latest, change) : null;
        if (row?.status === "skip") throw new Error(row.reason);
        if (row?.status === "unchanged") return "unchanged";
        if (row?.status === "apply" && "access" in row) dispatch({ type: "botPatched", bot: await saveAccess(bot.id, row.access) });
      },
    });
    setResults(outcome);
    setRunning(false);
  };
  const apply = () => {
    if (planNeedsLocalAutoConsent(plan)) setConsent(true);
    else void run(false);
  };
  const close = () => { if (!running) onClose(); };
  const counts = results ? teamResultCounts(results) : null;
  const tabClass = (active: boolean) => cn("flex-1 rounded-md px-2.5 py-1.5 text-[13px] font-medium",
    active ? "bg-raised text-ink" : "text-ink-secondary hover:text-ink");

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onMouseDown={(event) => event.stopPropagation()}>
      <div ref={dialog} role="dialog" aria-modal="true" aria-labelledby="team-settings-title" data-testid="team-settings-dialog"
        className="max-h-[90vh] w-full max-w-[620px] overflow-y-auto rounded-2xl border border-hairline/50 bg-panel p-5 text-ink shadow-2xl"
        onKeyDown={(event) => { if (event.key === "Escape" && !consent) { event.stopPropagation(); close(); } }}>
        <div className="mb-2 flex items-center justify-between gap-3">
          <h2 id="team-settings-title" className="text-[17px] font-semibold">{t("teamSettings.title", { name: team || t("teamSettings.general") })}</h2>
          <button type="button" aria-label={t("teamSettings.close")} disabled={running} onClick={close} className="rounded-lg p-1.5 text-ink-secondary hover:bg-raised"><X size={18} /></button>
        </div>
        {results && counts ? (
          <>
            <p role="status" className="mb-3 text-[13px] text-ink-secondary">
              {t("teamSettings.summary", { applied: counts.applied, unchanged: counts.unchanged, skipped: counts.skipped })}
            </p>
            <TeamSettingsRows rows={results} />
            <div className="mt-4 flex justify-end">
              <button type="button" onClick={onClose} className="rounded-lg bg-accent px-4 py-2 text-[13px] font-medium text-white">{t("teamSettings.done")}</button>
            </div>
          </>
        ) : (
          <>
            {tab !== "workspace" && <p className="mb-3 text-[13px] leading-relaxed text-ink-secondary">{t("teamSettings.intro", { count: bots.length })}</p>}
            <div className="mb-3 flex flex-wrap gap-1 rounded-lg bg-inset p-0.5" role="tablist">
              <button type="button" role="tab" aria-selected={tab === "workspace"} disabled={running} className={tabClass(tab === "workspace")} onClick={() => setTab("workspace")}>{t("teamSettings.workspace")}</button>
              <button type="button" role="tab" aria-selected={tab === "approval"} disabled={running} className={tabClass(tab === "approval")} onClick={() => setTab("approval")}>{t("teamSettings.tab.approval")}</button>
              <button type="button" role="tab" aria-selected={tab === "model"} disabled={running} className={tabClass(tab === "model")} onClick={() => setTab("model")}>{t("teamSettings.tab.model")}</button>
              <button type="button" role="tab" aria-selected={tab === "plugins"} disabled={running} className={tabClass(tab === "plugins")} onClick={() => setTab("plugins")}>Plugin</button>
              {teamName && <button type="button" role="tab" aria-selected={tab === "access"} disabled={running} className={tabClass(tab === "access")} onClick={() => setTab("access")}>{t("teamSettings.tab.access")}</button>}
            </div>
            {tab === "plugins" ? <TeamPlugins key={team} team={team} bots={bots} onOpenLibrary={onClose} /> : tab === "workspace" ? (
              <div className="space-y-3">
                <p className="text-[13px] text-ink-secondary">{t("teamSettings.workspaceHint")}</p>
                <div role="group" aria-label={t("teamSettings.workspaceTarget")} className="space-y-2">
                  <button type="button" className="ui-button" disabled={running} aria-pressed={!workspaceTarget}
                    onClick={() => selectWorkspaceTarget(KEEP)}>{t("teamSettings.allMembers")}</button>
                  <ul className="max-h-36 space-y-2 overflow-y-auto sm:max-h-48">{bots.map(bot => (
                    <li key={bot.id}>
                      <button type="button" aria-pressed={workspaceTarget === bot.id} disabled={running}
                        onClick={() => selectWorkspaceTarget(bot.id)}
                        className={cn("w-full rounded-lg border p-2 text-left text-[13px]", workspaceTarget === bot.id ? "border-accent bg-raised" : "border-transparent bg-inset hover:bg-raised")}>
                        <strong>{bot.name}</strong>
                        <span className="block break-all font-mono text-ink-secondary">{bot.cwd || t("botPanel.folder.private")}</span>
                        {bot.workingFolders?.map(item => (
                          <span key={JSON.stringify([item.source, item.account, item.path])} className="block break-all text-ink-secondary">
                            {workingFolderSourceName(item.source)} · <span className="font-mono">{item.path}</span>
                          </span>
                        ))}
                      </button>
                    </li>
                  ))}</ul>
                </div>
                <label className="block text-[13px]">{selectedBot ? t("teamSettings.botWorkspace", { name: selectedBot.name }) : t("teamSettings.workspace")}
                  <input disabled={running || Boolean(workspaceTarget && !selectedBot)} className="mt-1 w-full rounded-lg border border-hairline bg-inset p-2 font-mono" value={workspaceFolder} onChange={event => setFolder(event.target.value)} />
                </label>
                {selectedBot && teamFolders.length > 0 && (
                  <label className="block text-[13px]">{t("teamSettings.reuseWorkspace")}
                    <Select className="mt-1 w-full" disabled={running} value={teamFolders.includes(workspaceFolder) ? workspaceFolder : KEEP}
                      onChange={event => chooseWorkspaceFolder(event.target.value)}>
                      <option value={KEEP} disabled>{t("teamSettings.chooseWorkspace")}</option>
                      {teamFolders.map(path => <option key={path} value={path}>{path}</option>)}
                    </Select>
                  </label>
                )}
                {window.ogb?.pickFolder && <button type="button" disabled={running || !targets.length} className="ui-button" onClick={() => void chooseFolder()}>{t("room.folder.choose")}</button>}
                <WorkingFolders key={"folders:" + workspaceTarget} folders={workingFolders} disabled={running || !targets.length}
                  onChange={setWorkingFolders} appendOnly allowRemote />
                <SharedFolderPicker key={"shared:" + workspaceTarget} value={workspaceFolder} disabled={running || !targets.length} onChoose={path => {
                    if (folderSelection.current !== selection) return;
                    const source = state.config?.cloudHome ? "cloud" : "local";
                    setWorkingFolders(previous => previous.some(item => !item.account && item.path === path)
                      ? previous : [...previous, { source, path }]);
                  }} />
                {folderError && <p role="alert" className="text-danger">{folderError}</p>}
              </div>
            ) : tab === "approval" ? (
              <fieldset disabled={running} className="flex flex-col gap-1">
                <legend className="sr-only">{t("teamSettings.tab.approval")}</legend>
                <label className="mb-2 text-[13px]">{t("teamSettings.permissionTarget")}
                  <Select aria-label={t("teamSettings.permissionTarget")} className="mt-1 w-full" value={target} onChange={event => { setTarget(event.target.value); setMode(null); }}>
                    <option value="">{t("teamSettings.allMembers")}</option>
                    {bots.map(bot => <option key={bot.id} value={bot.id}>{bot.name}</option>)}
                  </Select>
                </label>
                {approvalModeOptions().filter((option) => ["ask", "auto", "full"].includes(option.mode)).map((option) => (
                  <label key={option.mode} className={cn("flex cursor-pointer items-start gap-2 rounded-lg px-3 py-2", mode === option.mode ? "bg-raised" : "hover:bg-raised/60")}>
                    <input type="radio" name="team-approval" className="mt-1" checked={mode === option.mode}
                      onChange={() => setMode(option.mode as TeamApprovalMode)} />
                    <span>
                      <span className="block text-[14px] text-ink">{option.label}</span>
                      <span className="block text-[12px] text-ink-secondary">{option.description}</span>
                    </span>
                  </label>
                ))}
                <p className="mt-1 text-[12px] text-ink-secondary">{t("teamSettings.allThreads")} {t("teamSettings.customPerBot")}</p>
              </fieldset>
            ) : tab === "access" && teamName ? (
              <fieldset disabled={running} className="flex flex-col gap-3">
                <label className="text-[13px] text-ink-secondary">{t("teamSettings.everyone", { team: teamName })}
                  <Select className="mt-1 w-full" aria-label={t("teamSettings.everyone", { team: teamName })} value={everyone} onChange={(event) => setEveryone(event.target.value)}>
                    <option value={KEEP}>{t("teamSettings.keepEveryone")}</option>
                    <option value={ADD}>{t("botAccess.everyoneUse", { team: teamName })}</option>
                    <option value="none">{t("botAccess.onlyAdded")}</option>
                  </Select>
                </label>
                <div className="flex gap-2">
                  <label className="min-w-0 flex-1 text-[13px] text-ink-secondary">{t("teamSettings.person")}
                    <Select className="mt-1 w-full" aria-label={t("teamSettings.person")} value={person} onChange={(event) => setPerson(event.target.value)}>
                      <option value={KEEP}>{t("teamSettings.noPerson")}</option>
                      {members.map((one) => <option key={one.email} value={one.email}>{one.name === one.email ? one.email : `${one.name} · ${one.email}`}</option>)}
                    </Select>
                  </label>
                  <label className="w-[40%] text-[13px] text-ink-secondary">{t("teamSettings.personAction")}
                    <Select className="mt-1 w-full" aria-label={t("teamSettings.personAction")} value={personAction} disabled={person === KEEP} onChange={(event) => setPersonAction(event.target.value)}>
                      <option value={ADD}>{t("teamSettings.addPerson")}</option>
                      <option value={REMOVE}>{t("teamSettings.removePerson")}</option>
                    </Select>
                  </label>
                </div>
                <p className="text-[12px] text-ink-secondary">{t("teamSettings.accessHint")}</p>
              </fieldset>
            ) : (
              <fieldset disabled={running} className="flex flex-col gap-3">
                <label className="text-[13px] text-ink-secondary">{t("teamSettings.model")}
                  <Select className="mt-1 w-full" aria-label={t("teamSettings.model")} value={model} onChange={(event) => setModel(event.target.value)}>
                    <option value={KEEP}>{t("teamSettings.keepModel")}</option>
                    {models.map((choice) => <option key={choice.id} value={choice.id}>{`${choice.label} · ${choice.engines.join(", ")}`}</option>)}
                  </Select>
                </label>
                <label className="text-[13px] text-ink-secondary">{t("teamSettings.effort")}
                  <Select className="mt-1 w-full" aria-label={t("teamSettings.effort")} value={effort} onChange={(event) => setEffort(event.target.value)}>
                    <option value={KEEP}>{t("teamSettings.keepEffort")}</option>
                    <option value={ENGINE_DEFAULT}>{t("teamSettings.engineDefaultEffort")}</option>
                    {efforts.map((level) => <option key={level} value={level}>{effortLabel(level)}</option>)}
                  </Select>
                </label>
                <p className="text-[12px] text-ink-secondary">{t("teamSettings.threadModels")}</p>
              </fieldset>
            )}
            {change && (
              <div className="mt-4">
                <div className="mb-1 text-[12px] font-medium text-ink-secondary">{t("teamSettings.preview")}</div>
                <TeamSettingsRows rows={plan} />
              </div>
            )}
            <div className="mt-4 flex items-center justify-end gap-2">
              {running && <span role="status" className="mr-auto text-[12px] text-ink-secondary">{t("teamSettings.progress", { done: progress, count: plan.length })}</span>}
              <button type="button" disabled={running} onClick={close} className="rounded-lg px-3 py-2 text-[13px] text-ink-secondary hover:bg-raised">{t("common.cancel")}</button>
              {tab !== "plugins" && <button type="button" disabled={running || !applying} onClick={apply}
                className="rounded-lg bg-accent px-4 py-2 text-[13px] font-medium text-white disabled:opacity-40">
                {t(applying === 1 ? "teamSettings.applyOne" : "teamSettings.applyMany", { count: applying })}
              </button>}
            </div>
          </>
        )}
      </div>
      <LocalComputerAutoWarning
        open={consent}
        onCancel={() => setConsent(false)}
        onConfirm={() => { setConsent(false); void run(true); }}
      />
    </div>, document.body,
  );
}
