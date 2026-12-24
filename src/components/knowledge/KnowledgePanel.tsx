import { useCallback, useState } from "react";
import { BookOpen, Globe, Layers, Network, NotebookPen, Settings2 } from "lucide-react";
import { lx } from "@/lib/limix-text";
import { api, useStore } from "@/state/store";
import { Switch } from "../SettingsPrimitives";
import { openBotSettings } from "../bot-panel/panel-link";
import { KnowledgePluginSetup } from "../KnowledgePluginSetup";
import { KnowledgeDocuments } from "./KnowledgeDocuments";
import { KnowledgeTransfer } from "./KnowledgeTransfer";
import { KnowledgeTemplate } from "./KnowledgeTemplate";
import { KnowledgeGraph, KnowledgeMemory, KnowledgeSources } from "./KnowledgeViews";
import { button, caption, card, field, knowledgeUrl, useKnowledgeCall, useOperation, useResource, type Call, type Flag, type Settings } from "./client";

export function KnowledgePanel() {
  const { state, dispatch } = useStore();
  const bots = state.bots.filter(bot => !bot.hidden && !bot.movedTo);
  const [chosen, setChosen] = useState("");
  const selected = bots.find(bot => bot.id === chosen);
  return <section aria-label={lx("Kho Tri Thức", "Knowledge Vault")} className="space-y-4 text-ink">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div><h3 className="flex items-center gap-2 text-xl font-semibold"><BookOpen size={21}/>{lx("Kho Tri Thức", "Knowledge Vault")}</h3>
        <p className="mt-1 text-sm text-ink-secondary">{lx("Chọn bot để quản lý tài liệu, nguồn và bộ nhớ của bot.", "Choose a bot to manage its documents, sources and memory.")}</p>
      </div>
      <select className={field + " sm:w-56"} aria-label={lx("Chọn bot", "Choose a bot")} value={selected?.id ?? ""} onChange={e => setChosen(e.target.value)}>
        <option value="">{lx("Chọn bot…", "Choose a bot…")}</option>
        {bots.map(bot => <option key={bot.id} value={bot.id}>{bot.name}</option>)}
      </select>
    </div>
    <KnowledgePluginSetup cloud={state.config?.cloudHome === true}/>
    {!bots.length && <p className={caption}>{lx("Chưa có bot trong danh sách của bạn.", "You have no bots in this workspace.")}</p>}
    {selected && <BotKnowledge key={selected.id} botId={selected.id} openMemory={() => {
      dispatch({ type: "togglePlugins", open: false });
      openBotSettings(dispatch, "memory", { botId: selected.id });
    }}/>}
  </section>;
}

function BotKnowledge({ botId, openMemory }: { botId: string; openMemory: () => void }) {
  const call = useKnowledgeCall(botId);
  const [revision, setRevision] = useState(0);
  const settingsResult = useResource(useCallback((signal) => api<Settings>(knowledgeUrl(botId) + "settings", { signal }), [botId, revision]));
  const settings = settingsResult?.value;
  const operation = useOperation();
  const [tab, setTab] = useState("documents");
  const chooseFlag = (flag: Flag, value: boolean) => void operation.run(async () => {
    await api(knowledgeUrl(botId) + "settings", { method: "PUT", body: JSON.stringify({ [flag]: value }) });
    if (flag === "enabled") setTab("documents");
    setRevision(previous => previous + 1);
  });
  if (settingsResult?.error) return <div className={card}><p role="alert">{settingsResult.error}</p><button className={button} onClick={() => setRevision(v => v + 1)}>{lx("Thử lại", "Try again")}</button></div>;
  if (!settings) return <p role="status" className={caption}>{lx("Đang tải quyền truy cập…", "Loading access settings…")}</p>;
  const tabs = [
    { id: "documents", label: lx("Tài liệu", "Documents"), icon: BookOpen },
    { id: "sources", label: lx("Nguồn dữ liệu", "Sources"), icon: Globe },
    ...(settings.memory ? [{ id: "memory", label: lx("Bộ nhớ AI", "AI memory"), icon: NotebookPen }] : []),
    { id: "graph", label: lx("Liên kết", "Links"), icon: Network },
    { id: "transfer", label: lx("Nhập và xuất", "Import and export"), icon: Layers },
    { id: "settings", label: lx("Cài đặt", "Settings"), icon: Settings2 },
  ];
  const show = tabs.some(item => item.id === tab) ? tab : "documents";
  const switchRow = (flag: Flag, label: string, description: string) => <div key={flag} className="flex items-center justify-between gap-4">
    <div><p className="text-sm font-medium">{label}</p><p className={caption}>{description}</p></div>
    <Switch aria-label={label} checked={settings[flag]} disabled={!settings.canManage || operation.busy} onClick={() => chooseFlag(flag, !settings[flag])}/>
  </div>;
  return <>
    {operation.error && <p role="alert" className="text-sm text-danger">{operation.error}</p>}
    {(!settings.enabled || show === "settings") && <div className={card}>
      {switchRow("enabled", lx("Bật Kho Tri Thức cho bot", "Enable Knowledge Vault for this bot"), lx("Lưu trữ và truy xuất tài liệu trong không gian làm việc này.", "Store and retrieve documents in this workspace."))}
      {!settings.canManage && <p className={caption}>{lx("Quản trị viên của không gian làm việc có thể thay đổi cài đặt này.", "A workspace administrator can change these settings.")}</p>}
    </div>}
    {settings.enabled && <>
      <nav aria-label={lx("Chức năng Kho Tri Thức", "Knowledge Vault sections")} className="flex flex-wrap gap-1 border-b border-hairline pb-2">
        {tabs.map(({ id, label, icon: Icon }) => <button key={id} type="button" aria-pressed={show === id} onClick={() => setTab(id)}
          className={"inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-sm " + (show === id ? "bg-raised font-medium text-ink" : "text-ink-secondary hover:bg-control")}><Icon size={15}/>{label}</button>)}
      </nav>
      {show === "documents" && <KnowledgeDocuments call={call} settings={settings}/>}
      {show === "sources" && <KnowledgeSources call={call} settings={settings}/>}
      {show === "memory" && <KnowledgeMemory call={call} settings={settings} openMemory={openMemory}/>}
      {show === "graph" && <KnowledgeGraph call={call}/>}
      {show === "transfer" && <><KnowledgeTransfer call={call} canWrite={settings.canWrite}/>{settings.collection && settings.canWrite && <KnowledgeTemplate call={call}/>}</>}
      {show === "settings" && <>
        <div className={card}>
          {switchRow("collection", lx("Thu thập website", "Collect websites"), lx("Cho phép nhập nội dung từ một URL công khai.", "Allow importing content from a public URL."))}
          {switchRow("archive", lx("Lưu bản HTML", "Keep HTML archives"), lx("Lưu thêm bản xem ngoại tuyến khi thu thập website.", "Keep an offline copy when collecting a website."))}
          {switchRow("memory", lx("Truy cập bộ nhớ AI", "Access AI memory"), lx("Dùng bộ nhớ hiện có của bot qua Kho Tri Thức.", "Use the bot’s existing memory through Knowledge Vault."))}
          {switchRow("shared", lx("Tài liệu dùng chung", "Shared documents"), lx("Cho phép bot sử dụng tài liệu dùng chung theo quyền được cấp.", "Let the bot use shared workspace documents according to its permissions."))}
          {switchRow("semantic", lx("Tìm kiếm ngữ nghĩa", "Semantic search"), lx("Cho phép gửi trích đoạn tới nhà cung cấp embedding đã cấu hình khi tìm kiếm.", "Allow search to send excerpts to the configured embedding provider."))}
        </div>
        <VaultStats call={call}/>
      </>}
    </>}
  </>;
}

function VaultStats({ call }: { call: Call }) {
  const result = useResource(useCallback((signal) => call<{ documents: number; verified: number; sources: number; bytes: number; quota_bytes: number; embedding_tokens?: number | null; embedding_requests?: number }>("get_stats", {}, signal), [call]));
  if (result?.error) return <p role="alert" className="text-danger">{result.error}</p>;
  if (!result?.value) return <p role="status" className={caption}>{lx("Đang tính dung lượng…", "Loading storage usage…")}</p>;
  const stats = result.value;
  return <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
    {[[lx("Tài liệu", "Documents"), stats.documents], [lx("Đã duyệt", "Verified"), stats.verified], [lx("Nguồn", "Sources"), stats.sources],
      [lx("Dung lượng", "Storage"), (stats.bytes / 1048576).toFixed(2) + " / " + (stats.quota_bytes / 1048576).toFixed(1) + " MiB"],
      ...(stats.embedding_requests === undefined ? [] : [[lx("Lượt gọi embedding", "Embedding requests"), stats.embedding_requests]]),
      ...(stats.embedding_tokens == null ? [] : [[lx("Token embedding", "Embedding tokens"), stats.embedding_tokens]])].map(([label, value]) =>
      <div key={label} className="rounded-xl border border-hairline p-3"><dt className={caption}>{label}</dt><dd className="font-medium">{value}</dd></div>)}
  </dl>;
}
