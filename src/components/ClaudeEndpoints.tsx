import { XINGCHI_URL } from "../../shared/xingchi";
import { useState } from "react";
import { Loader2, Plus, Trash2 } from "lucide-react";

import { api, useStore, type InstanceInfo } from "@/state/store";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/cn";
import { ConfirmDialog } from "./ConfirmDialog";
import { KEY_FIELD } from "./keys/KeyRow";

type Engine = "claude" | "codex";
// Placeholders only: an Anthropic key already has its own engine in Settings → Keys. An empty Codex URL means OpenAI.
const OFFICIAL = { claude: { url: "https://api.anthropic.com", model: "deepseek-chat" }, codex: { url: "https://api.openai.com/v1", model: "" } };
const INPUT = cn(KEY_FIELD, "font-sans");
interface Draft {
  name: string;
  url: string;
  token: string;
  model: string;
}

const EMPTY: Draft = { name: "", url: "", token: "", model: "" };

const draftOf = (instance: InstanceInfo): Draft => ({
  name: instance.displayName,
  url: (instance.claudeEndpoint ?? instance.codexEndpoint)?.baseUrl ?? "",
  token: "",
  model: (instance.claudeEndpoint ?? instance.codexEndpoint)?.model ?? "",
});

export function EndpointForm({ instance, engine, onDone, xingchi = false, fcc }: { xingchi?: boolean; fcc?: "managed" | "external"; instance?: InstanceInfo; engine: Engine; onDone: () => void }) {
  const { dispatch } = useStore();
  const official = OFFICIAL[engine];
  const [draft, setDraft] = useState<Draft>(instance ? draftOf(instance) : fcc ? { ...EMPTY,
    name: engine === "claude" ? "FCC · Claude Code" : "FCC · Codex",
    url: engine === "claude" ? "http://127.0.0.1:8082" : "http://127.0.0.1:8082/v1",
    model: "nvidia_nim/nvidia/nemotron-3-ultra-550b-a55b",
  } : xingchi ? { ...EMPTY, name: "Xingchi (Codex Responses)", url: XINGCHI_URL } : EMPTY);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const field = (key: keyof Draft) => ({
    value: draft[key],
    onChange: (event: { target: { value: string } }) => setDraft((current) => ({ ...current, [key]: event.target.value })),
    spellCheck: false,
    disabled: saving,
  });
  const tokenLabel = t(fcc === "managed" ? "fcc.providerKey" : "claudeEndpoints.token");
  const ready = Boolean(draft.name.trim() && (draft.url.trim() || engine === "codex") && (instance || draft.token.trim()) && (fcc !== "managed" || draft.model.trim()));

  const save = async () => {
    if (saving || !ready) return;
    setSaving(true);
    setError(null);
    const body = {
      displayName: draft.name.trim(),
      ...(xingchi && !instance ? { profile: "xingchi" } : {}),
      baseUrl: draft.url.trim() || official.url,
      ...(draft.token.trim() ? { token: draft.token.trim() } : {}),
      // Empty lets the server read the host's model list.
      ...(draft.model.trim() ? { model: draft.model.trim() } : {}),
    };
    try {
      const result = instance
        ? await api(`/api/instances/${encodeURIComponent(instance.instanceId)}/${engine}-endpoint`, { method: "PATCH", body: JSON.stringify(body) })
        : fcc === "managed"
          ? await api("/api/instances/fcc-endpoint", { method: "POST", body: JSON.stringify({
            engine, displayName: body.displayName, token: body.token, model: draft.model.trim(),
          }) })
          : await api(`/api/instances/${engine}-endpoint`, { method: "POST", body: JSON.stringify(body) });
      if (Array.isArray(result.instances)) dispatch({ type: "instances", instances: result.instances });
      onDone();
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "";
      setError(message.includes("HTTP 403, client_not_allowed")
        ? t("agentEndpoints.modelListClientDenied")
        : message || t("claudeEndpoints.failed"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form data-claude-endpoint-form={engine === "claude" ? instance?.instanceId ?? "new" : undefined} data-codex-endpoint-form={engine === "codex" ? instance?.instanceId ?? "new" : undefined} className="flex flex-col gap-2 rounded-xl border border-hairline/50 bg-inset p-3"
      onSubmit={(event) => { event.preventDefault(); void save(); }}>
      <p className="text-[12px] leading-4 text-ink-secondary">{t(engine === "codex" ? "agentEndpoints.responses" : "agentEndpoints.messages")}</p>
      <label className="flex flex-col gap-1 text-[12px] font-medium text-ink">
        {t("claudeEndpoints.name")}
        <input {...field("name")} maxLength={80} autoFocus aria-label={t("claudeEndpoints.name")} className={INPUT} />
      </label>
      {fcc !== "managed" && <label className="flex flex-col gap-1 text-[12px] font-medium text-ink">
        {t("claudeEndpoints.baseUrl")}
        <input {...field("url")} readOnly={xingchi || instance?.codexEndpoint?.profile === "xingchi"} type="url" maxLength={2048} placeholder={official.url} aria-label={t("claudeEndpoints.baseUrl")} className={cn(INPUT, "font-mono")} />
      </label>}
      <label className="flex flex-col gap-1 text-[12px] font-medium text-ink">
        {tokenLabel}
        <input {...field("token")} type="password" maxLength={4096} autoComplete="off" aria-label={tokenLabel} className={cn(INPUT, "font-mono")}
          placeholder={instance ? t("claudeEndpoints.tokenKeep") : ""} />
      </label>
      <label className="flex flex-col gap-1 text-[12px] font-medium text-ink">
        {t("claudeEndpoints.model")}
        <input {...field("model")} maxLength={160} placeholder={official.model} aria-label={t("claudeEndpoints.model")} className={cn(INPUT, "font-mono")} />
      </label>
      <p className="text-[12px] leading-4 text-ink-secondary">{t(fcc === "managed" ? "fcc.managedHint" : fcc ? "fcc.externalHint" : "claudeEndpoints.modelHint")}</p>
      {error && <p role="alert" className="text-[12px] text-danger">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onDone} disabled={saving} className="rounded-lg px-3 py-1.5 text-[12px] text-ink-secondary hover:bg-control disabled:opacity-50">{t("common.cancel")}</button>
        <button type="submit" disabled={saving || !ready} className="flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-[12px] font-semibold text-white hover:brightness-110 disabled:opacity-50">
          {saving && <Loader2 size={13} className="animate-spin" />}{t("common.save")}
        </button>
      </div>
    </form>
  );
}

export function EndpointManage({ instance, showName = false }: { instance: InstanceInfo; showName?: boolean }) {
  const { state, dispatch } = useStore();
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const usedBy = state.bots.filter((bot) => bot.modelSelection.instanceId === instance.instanceId
    || bot.fallback?.some((candidate) => candidate.instanceId === instance.instanceId)
    || bot.tasks?.some((task) => task.modelSelection?.instanceId === instance.instanceId)).length;
  const endpoint = instance.claudeEndpoint ?? instance.codexEndpoint;
  if (!endpoint || instance.readOnly) return null;
  const remove = async () => {
    setConfirming(false);
    setRemoving(true);
    setError(null);
    try {
      const result = await api(`/api/instances/${encodeURIComponent(instance.instanceId)}?reassign=1`, { method: "DELETE" });
      if (Array.isArray(result.instances)) dispatch({ type: "instances", instances: result.instances });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setRemoving(false);
    }
  };
  if (editing) return <EndpointForm instance={instance} engine={instance.codexEndpoint ? "codex" : "claude"} onDone={() => setEditing(false)} />;
  return (
    <div data-claude-endpoint={instance.claudeEndpoint ? instance.instanceId : undefined} data-codex-endpoint={instance.codexEndpoint ? instance.instanceId : undefined}>
      <div className="flex min-h-9 flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1">
          {showName && <div className="truncate text-[13px] font-medium text-ink" title={instance.displayName}>{instance.displayName}</div>}
          <div className="truncate font-mono text-[11px] text-ink-secondary" title={endpoint.baseUrl}>{endpoint.baseUrl}</div>
          {endpoint.model && <div className="truncate font-mono text-[11px] text-ink-secondary" title={endpoint.model}>{endpoint.model}</div>}
        </div>
        <button type="button" onClick={() => setEditing(true)} disabled={removing} className="ui-button shrink-0">
          {t("claudeEndpoints.edit")}
        </button>
        <button type="button" disabled={removing} onClick={() => setConfirming(true)}
          title={usedBy > 0 ? t("accounts.removeReassign") : t("accounts.remove")}
          aria-label={t("claudeEndpoints.remove", { name: instance.displayName })}
          className="flex min-h-8 shrink-0 items-center justify-center gap-1.5 rounded-lg px-2.5 text-[12px] font-medium text-danger hover:bg-danger/10 disabled:cursor-not-allowed disabled:opacity-50">
          {removing ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
          {t("common.delete")}
        </button>
      </div>
      {usedBy > 0 && <p className="mt-1 text-[12px] text-ink-secondary">{t("accounts.removeReassign")}</p>}
      {error && <p role="alert" className="mt-1 text-[12px] text-danger">{error}</p>}
      <ConfirmDialog open={confirming} title={t("accounts.removeTitle", { name: instance.displayName })}
        body={t("claudeEndpoints.removeBody") + " " + t("accounts.removeReassign")} confirmLabel={t("common.delete")} pending={removing}
        onCancel={() => setConfirming(false)} onConfirm={() => void remove()} />
    </div>
  );
}

function AgentEndpoints({ engine }: { engine: Engine }) {
  const { state } = useStore();
  const endpoints = state.instances.filter((instance) => !instance.readOnly && (engine === "claude" ? instance.claudeEndpoint : instance.codexEndpoint));
  const [adding, setAdding] = useState(false);
  const [fcc, setFcc] = useState(false);
  return (
    <div data-claude-endpoints={engine === "claude" ? "" : undefined} data-codex-endpoints={engine === "codex" ? "" : undefined} className="mt-3 space-y-2">
      <div className="text-[13px] leading-[18px] text-ink">{t(engine === "claude" ? "claudeEndpoints.title" : "agentEndpoints.codexTitle")}</div>
      <p className="text-[12px] leading-4 text-ink-secondary">{t(engine === "claude" ? "claudeEndpoints.hint" : "agentEndpoints.codexHint")}</p>
      {endpoints.length === 0
        ? <p className="text-[12px] leading-4 text-ink-secondary">{t("claudeEndpoints.empty")}</p>
        : <ul className="divide-y divide-hairline/40 rounded-xl border border-hairline/50 bg-panel/40">
          {endpoints.map((instance) => <li key={instance.instanceId} className="px-3 py-2.5"><EndpointManage instance={instance} showName /></li>)}
        </ul>}
      {fcc
        ? <EndpointForm engine={engine} fcc={state.config?.cloudHome ? "managed" : "external"} onDone={() => setFcc(false)} />
        : !adding && <button type="button" className="ui-button" onClick={() => setFcc(true)}>{t("fcc.connect")}</button>}
      {!fcc && (adding
        ? <EndpointForm engine={engine} onDone={() => setAdding(false)} />
        : <button type="button" onClick={() => setAdding(true)} className="flex min-h-8 w-fit items-center gap-1.5 rounded-lg px-2 py-1.5 text-[13px] font-medium text-ink-secondary outline-none hover:bg-control hover:text-ink focus-visible:ring-2 focus-visible:ring-accent">
          <Plus size={14} />{t("claudeEndpoints.add")}
        </button>)}
    </div>
  );
}
export function ClaudeEndpoints() { return <AgentEndpoints engine="claude" />; }
export function CodexEndpoints() { return <AgentEndpoints engine="codex" />; }
