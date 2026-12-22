import { useEffect, useState } from "react";

import { t } from "@/lib/i18n";
import { setLocalCallProvider, useLocalCallProvider } from "@/lib/local-call-provider";
import type { LimixVoiceRoute } from "../../shared/limix-voice";
import { api, useStore, type ConfigStatus } from "@/state/store";
import type { LiveProvider, LiveSettings } from "../../shared/wire";
import { Select } from "./Select";

type ProviderPatch = Partial<Pick<LiveSettings, "provider" | "azureEndpoint" | "azureDeployment">>;

const FIELD = "w-full rounded-lg border border-hairline bg-inset px-2.5 py-1.5 text-[13px] text-ink outline-none focus:border-accent/60";

export function LiveProviderSettings() {
  const { state, dispatch } = useStore();
  const live: LiveSettings = state.config?.live ?? { configured: false, voice: "", readTypedReplies: true, idleMinutes: 5 };
  const provider: LiveProvider = live.provider ?? "openai";
  const local = useLocalCallProvider();
  const route = state.config?.tts?.limixVoiceRoute;
  const [account, setAccount] = useState<{ access: "internal" | "customer" | "guest" | "local" | "unknown"; ready: boolean } | null>(null);
  useEffect(() => {
    if (route === undefined) return;
    let pending = true;
    api<{ access: "internal" | "customer" | "guest" | "local" | "unknown"; ready: boolean }>("/api/tts/limix-account")
      .then((data) => { if (pending) setAccount(data); })
      .catch(() => { if (pending) setAccount(null); });
    return () => { pending = false; };
  }, [route, state.config?.tts?.limixVoicePublicReady, state.config?.tts?.limixVoicePrivateReady]);
  const localConfigured = account?.ready ?? (state.config?.tts?.dedicatedLocalCall === true);
  const privateAllowed = account?.access === "internal" || account?.access === "local";
  const setVoiceRoute = async (next: LimixVoiceRoute) => {
    setSaving(true);
    setError(null);
    try {
      const config = await api<ConfigStatus>("/api/config", { method: "PUT", body: JSON.stringify({ tts: { limixVoiceRoute: next } }) });
      dispatch({ type: "configStatus", config });
    } catch (error) {
      setError(error instanceof Error ? error.message : String(error));
    } finally {
      setSaving(false);
    }
  };
  const [endpoint, setEndpoint] = useState(live.azureEndpoint ?? "");
  const [deployment, setDeployment] = useState(live.azureDeployment ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const azureChanged = endpoint.trim() !== (live.azureEndpoint ?? "") || deployment.trim() !== (live.azureDeployment ?? "");

  const save = async (patch: ProviderPatch) => {
    setSaving(true);
    setError(null);
    try {
      const body = await api<{ live: LiveSettings }>("/api/live/settings", { method: "PATCH", body: JSON.stringify(patch) });
      if (state.config) dispatch({ type: "configStatus", config: { ...state.config, live: body.live } });
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : String(saveError));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <label className="flex items-center justify-between gap-2">
        <span className="text-[13px] text-ink-secondary">{t("call.live.provider")}</span>
        <Select
          size="sm"
          value={local ? "vietnamese" : provider}
          disabled={saving}
          onChange={(event) => {
            const next = event.target.value;
            if (next === "vietnamese") {
              if (localConfigured) setLocalCallProvider(true);
              return;
            }
            setLocalCallProvider(false);
            if (next === "openai" || next === "azure") void save({ provider: next });
          }}
        >
          <option value="openai">{t("call.live.provider.openai")}</option>
          <option value="azure">{t("call.live.provider.azure")}</option>
          <option value="vietnamese" disabled={!localConfigured}>{t("call.live.provider.vietnamese")}</option>
        </Select>
      </label>
      <div className="text-[12px] text-ink-tertiary">
        {t(localConfigured ? "call.live.provider.vietnamese.hint" : "call.live.provider.vietnamese.pending")}
      </div>
      {route !== undefined && (
        <label className="flex items-center justify-between gap-2">
          <span className="text-[13px] text-ink-secondary">{t("call.live.voiceRoute")}</span>
          <Select size="sm" value={route} disabled={saving} onChange={(event) => {
            const mode = event.target.value;
            if (mode === "auto" || mode === "private" || mode === "public") void setVoiceRoute(mode);
          }}>
            <option value="auto">{t("call.live.voiceRoute.auto")}</option>
            <option value="private" disabled={!state.config?.tts?.limixVoicePrivateReady || !privateAllowed}>{t("call.live.voiceRoute.private")}</option>
            <option value="public" disabled={!state.config?.tts?.limixVoicePublicReady}>{t("call.live.voiceRoute.public")}</option>
          </Select>
        </label>
      )}
      {route !== undefined && <div className="text-[12px] text-ink-tertiary">
        {account?.access === "internal" ? t("call.live.voiceRoute.internalAccount") :
          account?.access === "customer" ? t("call.live.voiceRoute.customerAccount") : t("call.live.voiceRoute.hint")}
      </div>}
      {!local && provider === "azure" && (
        <form
          className="flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void save({ azureEndpoint: endpoint.trim(), azureDeployment: deployment.trim() });
          }}
        >
          <label className="flex flex-col gap-1">
            <span className="text-[12px] text-ink-secondary">{t("call.live.azureEndpoint")}</span>
            <input
              type="url"
              inputMode="url"
              autoComplete="off"
              spellCheck={false}
              value={endpoint}
              placeholder="https://my-resource.openai.azure.com"
              onChange={(event) => setEndpoint(event.target.value)}
              className={FIELD}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[12px] text-ink-secondary">{t("call.live.azureDeployment")}</span>
            <input
              type="text"
              autoComplete="off"
              spellCheck={false}
              value={deployment}
              placeholder="gpt-live-1"
              onChange={(event) => setDeployment(event.target.value)}
              className={FIELD}
            />
          </label>
          <div className="text-[12px] text-ink-tertiary">{t("call.live.azureHint")}</div>
          {azureChanged && (
            <button
              type="submit"
              disabled={saving}
              className="self-start rounded-lg bg-accent px-3 py-1.5 text-[13px] font-medium text-white hover:brightness-110 disabled:opacity-50"
            >
              {t("common.save")}
            </button>
          )}
        </form>
      )}
      {error && <div className="text-[12px] text-danger">{error}</div>}
    </div>
  );
}
