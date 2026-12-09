import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Info, Loader2, Plus } from "lucide-react";
import { TemplateDetails } from "./TemplateDetails";
import { stoppedAtBotLimit } from "@/lib/bot-limit";
import { MausAvatar } from "./Avatar";
import { NewBotDialog } from "./lazy-screens";
import { READY_BOT_CATEGORIES, READY_BOTS, readyBot, readyBotCopy, type ReadyBot, type ReadyBotCategory } from "@/lib/ready-bots";
import { CREATIVE_BOTS, CREATIVE_GROUP, creativeRole, creativeTemplate } from "../../shared/creative-templates";
import { INDUSTRY_BOTS, INDUSTRY_CARE_SKILL, industrySkillsForTemplate, industryTemplate } from "../../shared/industry-templates";
import { SCULTA_BOT, SCULTA_SKILL } from "../../shared/sculta-template";
import { INDUSTRY_PROFILES } from "../../shared/industry-profiles";
import { cn } from "@/lib/cn";
import { industrySkillLabel } from "@/lib/team-catalog";
import { industryLabel } from "../../shared/industry-display";
import { activeLocale, t } from "@/lib/i18n";
import type { LocaleKey } from "@/locales";

/** A template's own skills go on the new bot from the store; one not installed on this computer is skipped. */
async function addTemplateSkills(botId: string, names: string[] | undefined): Promise<void> {
  for (const name of names ?? []) {
    await fetch(`/api/limix/skill-store/${encodeURIComponent(botId)}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name, add: true }) }).catch(() => undefined);
  }
}
import { api, useStore, type Bot } from "@/state/store";
import type { TemplateMascotLook } from "../../shared/template-mascot";
import { lx } from "@/lib/limix-text";

/** Templates > Khám phá > Bot dựng sẵn, read from github.com/leomieo/limix-bot-templates: the page loads only the light list,
 * and a bot's full template is fetched when the person presses "Dùng mẫu". Offline, the bots built into the app show. */

const APP_LABELS: Record<string, string> = {
  gmail: "Gmail", github: "GitHub", discord: "Discord", slack: "Slack", googlecalendar: "Google Calendar",
  notion: "Notion", linear: "Linear", figma: "Figma", gong: "Gong", hubspot: "HubSpot", postiz: "Postiz",
};

const CATEGORY_KEYS: Record<ReadyBotCategory, LocaleKey> = {
  development: "readyBots.category.development", everyday: "readyBots.category.everyday", work: "readyBots.category.work", writing: "readyBots.category.writing",
  design: "readyBots.category.design", sales: "readyBots.category.sales", personal: "readyBots.category.personal",
};

interface Card {
  id: string;
  name: string;
  title: string;
  category: ReadyBotCategory;
  description: string;
  try: string;
  look: TemplateMascotLook;
  apps: string[];
  routines: number;
  /** From the app itself (offline): opened by id, nothing to download. */
  builtIn: boolean;
}

function builtInCard(bot: ReadyBot): Card {
  bot = industryTemplate(bot.id, activeLocale()) ?? bot;
  const copy = readyBotCopy(bot);
  return { id: bot.id, name: bot.name, title: copy.title, category: bot.category, description: copy.description, try: copy.tryAsking,
    look: bot.look, apps: bot.apps, routines: bot.routines?.length ?? 0, builtIn: true };
}

export function templateCards(bots: Omit<Card, "builtIn">[]): Card[] {
  const general = bots.length
    ? [builtInCard(SCULTA_BOT), builtInCard(readyBot("video-workflow")!), builtInCard(readyBot("cli-tool-builder")!), ...bots.filter((bot) => bot.id !== SCULTA_BOT.id && bot.id !== "cli-tool-builder" && bot.id !== "video-workflow" && !creativeRole(bot.id) && !industryTemplate(bot.id)).map((bot) => ({ ...bot, builtIn: false }))]
    : READY_BOTS.map(builtInCard);
  return [...CREATIVE_BOTS.map(builtInCard), ...INDUSTRY_BOTS.map(builtInCard), ...general];
}

let remembered: Card[] | null = null;

export async function refreshTemplateBots(): Promise<number> {
  const { bots } = await api<{ bots: Omit<Card, "builtIn">[] }>("/api/limix/bots/refresh", { method: "POST" });
  remembered = bots.length ? templateCards(bots) : null;
  return (remembered ?? templateCards([])).length;
}

const matches = (card: Card, query: string) => {
  const needle = query.trim().toLowerCase();
  const group = creativeRole(card.id) ? [CREATIVE_GROUP.id, CREATIVE_GROUP.en, CREATIVE_GROUP.vi] : [];
  return !needle || [card.name, card.title, card.description, card.category, ...group].some((field) => field.toLowerCase().includes(needle));
};

export function LimixBotGallery({ search, onDialog, onAdded, revision = 0, suggestion }: {
  search: string;
  revision?: number;
  suggestion?: "department" | "support";
  /** The New bot dialog is open over Templates, so Templates must leave its keys alone. */
  onDialog: (open: boolean) => void;
  onAdded: (bot: Bot) => void;
}) {
  const { state, dispatch } = useStore();
  const [category, setCategory] = useState<ReadyBotCategory | null>(null);
  const [creativeOnly, setCreativeOnly] = useState(false);
  const [industry, setIndustry] = useState("");
  const [cards, setCards] = useState<Card[]>(() => remembered ?? templateCards([]));
  const [offline, setOffline] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [adding, setAdding] = useState<{ id: string; data?: ReadyBot; skills?: string[] } | null>(null);

  useEffect(() => {
    if (revision > 0) {
      setCards(remembered ?? templateCards([]));
      setOffline(false);
      return;
    }
    let live = true;
    api<{ bots: Omit<Card, "builtIn">[] }>("/api/limix/bots")
      .then(({ bots }) => {
        if (!live) return;
        const next = templateCards(bots);
        remembered = bots.length ? next : null;
        setCards(next);
        setOffline(false);
      })
      .catch(() => { if (live) { setCards(remembered ?? templateCards([])); setOffline(!remembered); } });
    return () => { live = false; };
  }, [revision]);

  const close = () => { setAdding(null); onDialog(false); };
  const [details, setDetails] = useState<{ card: Card; bot?: ReadyBot & { skills?: string[] }; error?: string } | null>(null);
  const detailedCreative = details ? creativeRole(details.card.id) : undefined;
  const [dependencyStatus, setDependencyStatus] = useState<{
    ffmpeg: "ready" | "missing" | "incompatible";
    rembg: "missing" | "configured" | "ready";
  } | null>(null);
  const videoStatus = dependencyStatus?.ffmpeg;
  const matteStatus = dependencyStatus?.rembg;
  useEffect(() => {
    if (!detailedCreative?.tools.includes("FFmpeg") && detailedCreative?.id !== "limix-graphic-designer") return;
    let current = true;
    api<NonNullable<typeof dependencyStatus>>("/api/limix/creative/dependencies").then(
      (status) => { if (current) setDependencyStatus(status); },
      () => { if (current) setDependencyStatus(null); },
    );
    return () => { current = false; };
  }, [detailedCreative]);

  const showDetails = (card: Card) => {
    setDependencyStatus(null);
    onDialog(true);
    if (card.builtIn) { setDetails({ card, bot: creativeTemplate(card.id, activeLocale()) ?? industryTemplate(card.id, activeLocale()) ?? readyBot(card.id) }); return; }
    setDetails({ card });
    api<{ bot: ReadyBot & { skills?: string[] } }>(`/api/limix/bots/${card.id}`).then(
      ({ bot }) => setDetails((open) => (open?.card.id === card.id ? { card, bot } : open)),
      (cause: unknown) => setDetails((open) => (open?.card.id === card.id ? { card, error: cause instanceof Error ? cause.message : String(cause) } : open)));
  };
  const hideDetails = () => { setDetails(null); onDialog(false); };

  const use = async (card: Card) => {
    if (busy || stoppedAtBotLimit(state)) return;
    setError("");
    // A paired device may not read the host's New bot defaults that the review is filled from.
    if (window.ogb?.remoteClient?.active) {
      if (card.id === SCULTA_BOT.id) {
        onDialog(false);
        setError(lx("Mở bản mẫu trên máy chủ Limix Bot để chọn engine và workspace.", "Open this template on the Limix Bot host to choose its engine and workspace."));
      } else if (creativeRole(card.id)) {
        onDialog(false);
        setError(lx("Hãy mở mẫu này trên máy chủ Limix Bot bằng tài khoản quản trị.", "Open this template as an administrator on the Limix Bot host."));
      } else if (industryTemplate(card.id)) {
        onDialog(false);
        setError(lx("Hãy mở mẫu này trên máy chủ Limix Bot để cài bộ công cụ CSKH.", "Open this template on the Limix Bot host to install its customer care tools."));
      } else {
        dispatch({ type: "newBot", onCreated: onAdded });
      }
      return;
    }
    if (card.builtIn) { setAdding({ id: card.id, ...(card.id === "cli-tool-builder" ? {skills:["cli-tool-builder"]} : {}) }); onDialog(true); return; }
    setBusy(card.id);
    try {
      const { bot } = await api<{ bot: ReadyBot }>(`/api/limix/bots/${card.id}`);
      setAdding({ id: card.id, data: bot, skills: (bot as ReadyBot & { skills?: string[] }).skills });
      onDialog(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(null);
    }
  };

  const visible = cards.map(card => {
    const bot = card.builtIn && (creativeTemplate(card.id, activeLocale()) ?? industryTemplate(card.id));
    return bot ? builtInCard(bot) : card;
  }).filter(card => {
    if (suggestion === "support") return card.builtIn && card.id === INDUSTRY_CARE_SKILL && matches(card, search);
    if (suggestion === "department" && (!card.builtIn || card.id === INDUSTRY_CARE_SKILL || !industryTemplate(card.id))) return false;
    return (!creativeOnly || Boolean(creativeRole(card.id))) && (!category || card.category === category) && matches(card, search)
      && (!industry || (card.builtIn && (card.id === INDUSTRY_CARE_SKILL || card.id.startsWith(`industry-${industry}-`))));
  });
  const creative = visible.filter(card => card.builtIn && creativeRole(card.id));
  const general = visible.filter(card => !card.builtIn || !creativeRole(card.id));
  if (!creativeOnly && !industry && search.trim() && visible.length === 0) return null;
  const renderCards = (entries: Card[]) => <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,280px),1fr))] gap-3">
      {entries.map(renderCard)}
    </div>;
  function renderCard(card: Card) {
    return <article key={card.id} data-ready-bot={card.id} className="flex min-w-0 flex-col rounded-2xl border border-hairline/40 bg-card p-4 [overflow-wrap:anywhere]">
        <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
          <MausAvatar color={card.look.color} bodyId={card.look.mascotBody} state={card.look.mascotExpression ?? "idle"} size={40} animated={false} label={card.name} />
          <div className="min-w-0 flex-1">
            <h4 className="text-[14px] font-medium text-ink">{card.name}</h4>
            <p className="text-[12px] text-ink-secondary">{card.title} · {t(CATEGORY_KEYS[card.category])}</p>
          </div>
        </div>
        <p className="mt-3 text-[13px] leading-[1.45] text-ink-secondary">{card.description}</p>
        <p className="mt-2 text-[12px] italic text-ink-tertiary">{t("readyBots.try", { prompt: card.try })}</p>
        <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-3">
          <button type="button" data-ready-bot-details={card.id} onClick={() => showDetails(card)} aria-label={lx(`Xem thêm về ${card.name}`, `More about ${card.name}`)}
            className="flex w-fit items-center gap-1 text-[12px] font-medium text-accent-text hover:underline focus-visible:outline-2 focus-visible:outline-accent">
            <Info size={13} aria-hidden="true" />{lx("Xem thêm", "See more")}
          </button>
          <button type="button" onClick={() => void use(card)} disabled={busy !== null} aria-label={lx(`Dùng mẫu ${card.name}, ${card.title}`, `Use template ${card.name}, ${card.title}`)}
            className="flex h-8 shrink-0 items-center gap-1 rounded-full bg-raised px-3 text-[13px] font-medium text-ink hover:bg-raised-hover disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-accent">
            {busy === card.id ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : <Plus size={14} aria-hidden="true" />}{lx("Dùng mẫu", "Use template")}
          </button>
        </div>
        {(card.apps.length > 0 || card.routines > 0) && <p className="pt-2 text-[12px] text-ink-tertiary">
          {[card.apps.length > 0 && t("readyBots.worksWith", { apps: card.apps.map((app) => APP_LABELS[app] ?? app).join(", ") }),
            card.routines > 0 && t("readyBots.pausedRoutine")].filter(Boolean).join(" · ")}
        </p>}
      </article>;
  }

  return <section className="mb-8" aria-labelledby="ready-bots-title">
    <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2">
      <h3 id="ready-bots-title" className="text-[12px] font-medium text-ink-secondary">{t("readyBots.title")}</h3>
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-[12px] text-ink-tertiary" role="status" aria-live="polite">{offline ? lx("Đang dùng bản có sẵn trong ứng dụng (chưa tải được kho mẫu).", "Showing the bots built into the app (the template library could not be loaded).") : t("readyBots.subtitle")}</p>
      </div>
    </div>
    <div className="mb-3 mt-2 flex flex-wrap gap-1.5" role="group" aria-label={t("readyBots.categories")}>
      {!suggestion && [null, ...READY_BOT_CATEGORIES].map((value) => <button key={value ?? "all"} type="button" aria-pressed={!creativeOnly && category === value}
        onClick={() => { setCategory(value); setIndustry(""); setCreativeOnly(false); }}
        className={cn("rounded-full px-3 py-1 text-[13px] transition-colors",
          !creativeOnly && category === value ? "bg-ink text-panel" : "bg-raised/70 text-ink-secondary hover:text-ink")}>
        {value ? t(CATEGORY_KEYS[value]) : t("readyBots.all")}
      </button>)}
      {!suggestion && <button type="button" aria-pressed={creativeOnly}
        onClick={() => { setCreativeOnly(true); setCategory(null); setIndustry(""); }}
        className={cn("rounded-full px-3 py-1 text-[13px] transition-colors",
          creativeOnly ? "bg-ink text-panel" : "bg-raised/70 text-ink-secondary hover:text-ink")}>
        {lx(CREATIVE_GROUP.vi, CREATIVE_GROUP.en)}
      </button>}
      {suggestion !== "support" && <select value={industry} aria-label={lx("Lọc mẫu bot theo ngành", "Filter bot templates by industry")}
        className="rounded-full border border-hairline bg-panel px-3 py-1 text-[13px] text-ink"
        onChange={(event) => { setIndustry(event.target.value); setCategory(null); setCreativeOnly(false); }}>
        <option value="">{lx("Tất cả ngành", "All industries")}</option>
        {INDUSTRY_PROFILES.map((profile) => <option key={profile.slug} value={profile.slug}>{industryLabel(profile, activeLocale()).name}</option>)}
      </select>}
    </div>
    {error && <p role="alert" className="mb-3 rounded-xl bg-danger/10 px-3 py-2 text-[13px] text-danger">{error}</p>}
    {creative.length > 0 && <section id={CREATIVE_GROUP.id} aria-labelledby="creative-stack-title" className="mb-6">
      <h4 id="creative-stack-title" className="text-[15px] font-semibold text-ink">{lx(CREATIVE_GROUP.vi, CREATIVE_GROUP.en)}</h4>
      <p className="text-[12px] text-ink-secondary">{lx(CREATIVE_GROUP.en, CREATIVE_GROUP.vi)}</p>
      <p className="mb-3 mt-1 text-[13px] text-ink-secondary">{lx(
        "Thiết kế giao diện, làm website, dựng video và hoạt hình 3D, thiết kế đồ họa và kiểm định sáng tạo.",
        "Design interfaces, build websites, produce video and 3D animation, create graphics, and review the results.",
      )}</p>
      {renderCards(creative)}
    </section>}
    {general.length > 0 && renderCards(general)}
    {creativeOnly && creative.length === 0 && <p className="text-[13px] text-ink-secondary">{lx("Không có mẫu phù hợp.", "No matching templates.")}</p>}
    {details && <TemplateDetails
      title={details.card.name}
      subtitle={`${details.card.title} · ${t(CATEGORY_KEYS[details.card.category])}`}
      icon={<MausAvatar color={details.card.look.color} bodyId={details.card.look.mascotBody} state={details.card.look.mascotExpression ?? "idle"} size={44} animated={false} label={details.card.name} />}
      loading={!details.bot && !details.error}
      error={details.error}
      sections={[
        { label: lx("Bot này làm gì", "What it does"), body: details.bot?.description ?? details.card.description },
        { label: lx("Cách bot làm việc", "How it works"), body: detailedCreative ? lx(
          "Gửi brief, kích thước và định dạng cần xuất. Bot lên phương án, tạo bản xem trước, kiểm tra kết quả và xuất tệp. Chỉ bàn giao cho bot khác khi cần.",
          "Send a brief, the target dimensions and the output format. The bot plans, previews, checks and exports the work. It only calls a specialist when needed.",
        ) : details.bot?.soul ?? "" },
        { label: lx("Bạn có thể hỏi", "Things to ask"), body: details.bot?.tryAsking ?? [details.card.try] },
        { label: lx("Năng lực", "Capabilities"), body: detailedCreative ? lx(detailedCreative.capabilities[1], detailedCreative.capabilities[0]) : "" },
        { label: lx("Định dạng đầu ra", "Output formats"), body: detailedCreative?.outputs ?? [] },
        { label: lx("Công nghệ tích hợp", "Integrated technology"), body: detailedCreative?.tools ?? [] },
        { label: lx("Phụ thuộc và quyền truy cập", "Dependencies and access"), body: detailedCreative ? [
          ...(detailedCreative.tools.includes("FFmpeg") ? ["FFmpeg · " + (videoStatus === "ready" ? lx("Sẵn sàng (đã thử H.264)", "Ready (H.264 encode checked)")
            : videoStatus === "missing" ? lx("Chưa cài đặt trên máy chủ", "Not installed on the host")
              : videoStatus === "incompatible" ? lx("Không tương thích với bản render H.264", "Incompatible with the H.264 renderer")
                : lx("Chưa xác minh", "Unverified"))] : []),
          ...detailedCreative.optional.map(name => name + " · " + (name === "Figma MCP"
            ? lx("Kết nối creative-figma và cấp quyền đọc cho bot", "Connect creative-figma and grant the bot read access")
            : name === "Blender MCP" ? lx("Kết nối creative-blender để đọc cảnh", "Connect creative-blender to inspect scenes")
              : name === "rembg" && detailedCreative.id === "limix-graphic-designer"
                ? matteStatus === "ready" ? lx("Đã tách nền thành công trên máy chủ", "Background removal verified on the host")
                  : matteStatus === "configured" ? lx("Đã cấu hình, cần chạy thử", "Configured, test required")
                    : lx("Cần cấu hình Python và model trên máy chủ", "Requires Python and model configuration on the host")
                : lx("Tùy chọn, cần cấu hình riêng", "Optional, separate setup required"))),
        ] : [] },
        { label: lx("Ngoại tuyến và tài nguyên", "Offline and resources"), body: detailedCreative
          ? (detailedCreative.tools.includes("FFmpeg")
            ? lx("Công cụ chạy ngoại tuyến trên máy chủ sau khi có FFmpeg. CPU, ít nhất 256 MiB RAM khả dụng, tối đa 8 giây mỗi bản xem trước. Mô hình bot dùng theo cấu hình của bạn.", "The host runs the tool offline after FFmpeg is available. CPU, at least 256 MiB free RAM, up to 8 seconds per preview. The bot uses your configured model.")
            : lx("Xuất tệp trên máy chủ không cần Internet hoặc GPU. Mô hình bot dùng theo cấu hình của bạn.", "File export on the host requires no Internet or GPU. The bot uses your configured model."))
          : "" },
        { label: lx("Kỹ năng đi kèm", "Skills included"), body: details.card.id === SCULTA_BOT.id ? [SCULTA_SKILL] : industryTemplate(details.card.id) ? industrySkillsForTemplate(details.card.id).map(industrySkillLabel) : details.bot?.skills ?? [] },
        { label: lx("Kênh chăm sóc khách hàng", "Customer service channels"), body: industryTemplate(details.card.id)
          ? lx("Sau khi tạo bot, mở Cài đặt của bot để kết nối Zalo, Facebook Page, Messenger hoặc Telegram.", "After creating the bot, open its settings to connect Zalo, a Facebook Page, Messenger or Telegram.") : "" },
        { label: lx("Ứng dụng nên kết nối", "Apps it works with"), body: (details.bot?.apps ?? details.card.apps).map((app) => APP_LABELS[app] ?? app) },
        { label: lx("Lịch định kỳ (tạo ở trạng thái tạm dừng)", "Routines (created paused)"), body: (details.bot?.routines ?? []).map((routine) => routine.schedule && "time" in routine.schedule && routine.schedule.time ? `${routine.name} · ${routine.schedule.time}` : routine.name) },
      ]}
      useLabel={lx("Dùng mẫu", "Use template")}
      onUse={() => { const card = details.card; setDetails(null); void use(card); }}
      onClose={hideDetails}
    />}
    {adding && createPortal(<NewBotDialog readyBotId={adding.id} readyBotData={adding.data} onClose={close} onCreated={(bot) => { onDialog(false); void addTemplateSkills(bot.id, adding.skills); onAdded(bot); }} />, document.body)}
  </section>;
}
