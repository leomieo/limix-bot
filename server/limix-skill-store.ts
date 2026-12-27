import { INDUSTRY_PROFILES } from "../shared/industry-profiles.ts";
// Limix Bot keeps the upstream native skills as defaults. Extra skills come from explicit user/plugin assignment.
// Older bundled sources remain for existing explicit picks and tool/template compatibility; they are not advertised
// in the default store and are never enabled just because a bot is the main bot.
//
// Three kinds of skill can be added to a bot from the store:
//   bundled  — shipped in skills/<id> (ui-ux-pro-max, data-dashboards…): the bot's picks live in
//              <data>/skill-state/<bot>/limix-bundled.json; core ones are always on and cannot be removed.
//   library  — installed from the Limix Skill Hub or pasted in Settings: the bot's assignedSkills.
//   imported — brought in from this computer's Claude Code or Codex: the bot's own switch (opt-in in Limix).
// `/name` calls any skill the bot has, bundled ones included (limixSelectBundled).
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { isSkillName } from "../shared/skill-md.ts";
import { writeFileAtomic } from "./atomic.ts";
import { DATA_DIR } from "./config.ts";
import type { Store } from "./store.ts";
import { importedSkillListings, setImportedSkillEnabled } from "./imported-skills.ts";
import {
  listLibrarySkills, loadBundledSkills, mergeSkills, readSkillLibraryIndex, selectBundledSkills, setLibrarySkillEveryBot,
  setLibrarySkillOptOut, setLibrarySkillReviewState, unassignLibrarySkill, type BundledSkill,
} from "./skill-library.ts";
import { lxs } from "./limix-lang.ts";

/** Only upstream OpenMausBot skills already shipped here are default for every bot.
 * Limix-specific skill sources are retained for explicitly configured legacy bots, not advertised as defaults.
 * Their current replacements should be installed and assigned as plugins or user skills.
 */
export const LIMIX_CORE_SKILLS: ReadonlySet<string> = new Set([
  "create-verification-skill", "data-dashboards", "phone-connection", "phone-harness", "social-posts",
]);

/** What a shipped skill does, in the app's language (the manifest has one language; the skill itself is unchanged). */
const BUNDLED_TEXT: Record<string, [vi: string, en: string]> = {
  "obsidian-markdown": ["Soạn ghi chú Obsidian với liên kết nội bộ, nội dung nhúng, khung chú thích và thuộc tính.", "Write Obsidian notes with internal links, embeds, callouts and properties."],
  "obsidian-bases": ["Tạo và chỉnh sửa tệp .base để lọc ghi chú, lập công thức và chọn cách hiển thị dữ liệu.", "Create and edit .base files to filter notes, define formulas and choose data views."],
  "json-canvas": ["Tạo và chỉnh sửa sơ đồ .canvas trong Obsidian với thẻ, nhóm và đường nối.", "Create and edit Obsidian .canvas diagrams with cards, groups and connections."],
  "obsidian-cli": ["Thao tác với kho ghi chú qua dòng lệnh khi ứng dụng Obsidian đang chạy.", "Work with a vault from the command line while the Obsidian desktop app is running."],
  "obsidian-headless": ["Đồng bộ hoặc xuất bản kho ghi chú từ máy chủ bằng Obsidian Headless.", "Sync or publish vaults from a server with Obsidian Headless."],
  defuddle: ["Trích nội dung chính của trang web thành Markdown để lưu vào Obsidian bằng Defuddle.", "Extract the main content of a web page as an Obsidian note with Defuddle."],
  knap: ["Tạo ghi chú Obsidian từ mẫu Markdown và dữ liệu JSON hoặc CSV bằng Knap.", "Generate Obsidian notes from Markdown templates and JSON or CSV data with Knap."],
  superpowers: ["Lập kế hoạch, viết kiểm thử, gỡ lỗi, đánh giá mã và xác minh kết quả trước khi bàn giao.", "Plan, test, debug and review software, then verify the outcome before handoff."],
  "video-workflow": ["Lên kịch bản phân cảnh, tạo dự án video Hypit và kiểm tra phim xuất ra.", "Storyboard short videos, author Hypit projects and verify rendered files."],
  "limix-bot-factory": ["Tạo bản nháp bot và kỹ năng, kiểm tra quyền và xuất gói mẫu.", "Draft bots and skills, check permissions and export template packages."],
  "agent-reach": ["Tìm và đọc (chỉ đọc) X/Twitter, Reddit, YouTube (phụ đề), GitHub, Bilibili, XiaoHongShu, V2EX, LinkedIn… bằng lệnh agent-reach.", "Read-only search and reading on X/Twitter, Reddit, YouTube (subtitles), GitHub, Bilibili, XiaoHongShu, V2EX, LinkedIn and more through the agent-reach command."],
  "create-verification-skill": ["Viết một kĩ năng kiểm chứng cho một ứng dụng hoặc dự án cụ thể.", "Write one verification skill for a specific app or project."],
  "data-dashboards": ["Dựng trang và bảng số liệu nhanh, đẹp, ngay trong chat hoặc ở một đường link công khai.", "Build fast, good-looking pages and data dashboards, in the chat or at a public link."],
  "phone-connection": ["Vì sao điện thoại không kết nối được với máy tính, và cách khắc phục.", "Why the phone can't reach the person's computer, and what fixes it."],
  "phone-harness": ["Điều khiển điện thoại Android thật nối qua USB (gỡ lỗi USB đã cho phép).", "Control a physical Android phone connected over authorized USB debugging."],
  "rea-video": ["Mổ xẻ cách một video được làm, từng cảnh (quay thật, AI, 3D, quay màn hình…), phụ đề, âm thanh, dựng phim, và cách làm lại.", "Reverse-engineers how a video was made, shot by shot (live action, AI, 3D, screen recording...), its subtitles, sound and editing, and how to remake it."],
  "reverse-engineer-anything": ["Dùng REA để kiểm tra tệp phần mềm được phép phân tích và đối chiếu các bản phát hành.", "Inspect authorized software artifacts and compare releases with REA."],
  "social-posts": ["Xem trước bài đăng trông thế nào trên Instagram, LinkedIn, X, Threads, Facebook, TikTok, Reels và Shorts.", "Show how a social post will look on Instagram, LinkedIn, X, Threads, Facebook, TikTok, Reels and Shorts."],
  "ui-ux-pro-max": ["Trợ lý thiết kế UI/UX: phong cách, bảng màu, cặp phông chữ, luật UX và hướng dẫn theo nền tảng, tra bằng script Python trên máy.", "Design intelligence for UI/UX: styles, colour palettes, font pairings, UX rules and stack guidance, searched with a local Python script."],
  "windows-computer-automation": ["Điều khiển Windows an toàn: đọc màn hình, thao tác cửa sổ, nhập liệu, trình duyệt, ứng dụng, tệp và tiến trình qua Agent Desktop và Windows-MCP; chọn đúng công cụ, xác minh kết quả, chống lặp thao tác.", "Control Windows safely: read the screen, work windows, type, browse, and manage apps, files and processes through Agent Desktop and Windows-MCP; pick the right tool, check the result, never repeat an action blindly."],
};

const industrySkills = new Map(INDUSTRY_PROFILES.map(p => [`industry-${p.slug}`, p]));

export function limixSkillText(id: string, fallback: string): string {
  const industry = industrySkills.get(id);
  if (industry) return lxs(industry.vi.description, industry.description);
  const text = BUNDLED_TEXT[id];
  return text ? lxs(text[0], text[1]) : fallback;
}

const BOT_ID = /^[\w-]+$/;
const picksPath = (botId: string) => join(DATA_DIR, "skill-state", botId, "limix-bundled.json");

export function bundledPicks(botId: string): Set<string> {
  if (!BOT_ID.test(botId)) return new Set();
  try {
    const parsed: unknown = JSON.parse(readFileSync(picksPath(botId), "utf8"));
    return new Set(Array.isArray(parsed) ? parsed.filter((name): name is string => typeof name === "string" && isSkillName(name)) : []);
  } catch {
    return new Set();
  }
}

function setBundledPick(botId: string, id: string, on: boolean): void {
  if (!BOT_ID.test(botId) || !isSkillName(id)) return;
  const picks = bundledPicks(botId);
  if (picks.has(id) === on) return;
  if (on) picks.add(id);
  else picks.delete(id);
  mkdirSync(join(DATA_DIR, "skill-state", botId), { recursive: true, mode: 0o700 });
  writeFileAtomic(picksPath(botId), `${JSON.stringify([...picks].sort(), null, 2)}\n`, { mode: 0o600 });
}

/** The shipped skills one bot has: the core ones and the ones a person added to it. */
export function limixBundledFor(botId: string, skills: readonly BundledSkill[], helperFactory = false): BundledSkill[] {
  const picks = bundledPicks(botId);
  // The main/default bot no longer receives Limix Bot Factory implicitly.
  // The legacy argument remains for existing callers; only deliberate picks survive.
  void helperFactory;
  return skills.filter(({ manifest }) => LIMIX_CORE_SKILLS.has(manifest.id) || picks.has(manifest.id));
}

const slashCalled = (text: string, id: string) => new RegExp(`(^|\\s)/${id.replace(/[-]/g, "\\-")}(?=$|[\\s.,:;!?])`, "m").test(text);

/** Vietnamese typed with or without accents ("điều khiển máy tính" / "dieu khien may tinh") matches the same terms. */
export const foldVietnamese = (value: string): string =>
  value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();

/** selectBundledSkills, plus a trigger term matched without accents, plus every skill of `skills` the text calls by
 * `/id`. Only the chosen skills' SKILL.md go into the turn (the rest stay out of the context). */
export function limixSelectBundled(text: string, capabilities: Iterable<string>, skills: readonly BundledSkill[]): BundledSkill[] {
  const available = new Set(capabilities);
  const usable = skills.filter(({ manifest }) => manifest.requiredCapabilities.every((capability) => available.has(capability)));
  const folded = foldVietnamese(text);
  const unaccented = usable.filter(({ manifest }) => manifest.defaultEnabled && manifest.triggerTerms.some((term) => folded.includes(foldVietnamese(term))));
  const called = usable.filter(({ manifest }) => slashCalled(text, manifest.id));
  return mergeSkills(mergeSkills(selectBundledSkills(text, available, skills), unaccented), [...called, ...usable.filter(skill => skill.manifest.id === "superpowers" || skill.manifest.id === "video-workflow" || industrySkills.has(skill.manifest.id))]);
}

export interface BundledListing {
  name: string; description: string; enabled: true; editable: false; source: string; sha256: string; importedAt: string;
  warnings: string[]; skippedFiles: string[]; origin: "bundled"; core: boolean;
}

/** The bot's shipped skills as rows of its Skills page. */
export function limixBundledListings(botId: string, helperFactory = false): BundledListing[] {
  return limixBundledFor(botId, loadBundledSkills(), helperFactory).map(({ manifest }) => ({
    name: manifest.id, description: limixSkillText(manifest.id, manifest.description), enabled: true, editable: false,
    source: LIMIX_CORE_SKILLS.has(manifest.id) ? lxs("Kĩ năng gốc của Limix Bot", "Limix Bot core skill") : lxs("Kho Kĩ Năng (Skills) · có sẵn", "Skills Store · built in"),
    sha256: "", importedAt: "", warnings: [], skippedFiles: [], origin: "bundled", core: LIMIX_CORE_SKILLS.has(manifest.id),
  }));
}

/** A bot's switch for one of its shipped skills: off takes an added one away; a core one stays. Null: not shipped. */
export function limixBundledSwitch(botId: string, name: string, enabled: boolean): { status: number; body: unknown } | null {
  if (!loadBundledSkills().some(({ manifest }) => manifest.id === name)) return null;
  if (LIMIX_CORE_SKILLS.has(name)) {
    return enabled ? { status: 200, body: { skill: limixBundledListings(botId).find((skill) => skill.name === name) } }
      : { status: 409, body: { error: lxs("Kĩ năng gốc của Limix Bot luôn bật cho mọi bot.", "Limix Bot core skills are always on for every bot.") } };
  }
  setBundledPick(botId, name, enabled);
  return { status: 200, body: { skill: { ...limixBundledListings(botId).find((skill) => skill.name === name), name, enabled } } };
}

export function enableCodingWorkflow(botId: string): void {
  if (limixBundledSwitch(botId, "superpowers", true)?.status !== 200) throw new Error("The bundled Superpowers skill is unavailable.");
}

export type StoreBots = Pick<Store, "bot" | "patchBot">;

type Kind = "bundled" | "library" | "imported";
interface StoreItem { name: string; description: string; kind: Kind; added: boolean; core: boolean; ready: boolean; warnings: number; source: string }

function storeItems(bots: StoreBots, botId: string): StoreItem[] {
  const bot = bots.bot(botId)!;
  const assigned = new Set<string>(bot.assignedSkills ?? []);
  const picks = bundledPicks(botId);
  const items = new Map<string, StoreItem>();
  for (const { manifest } of loadBundledSkills()) {
    const core = LIMIX_CORE_SKILLS.has(manifest.id);
    if (!core && !picks.has(manifest.id)) continue;
    items.set(manifest.id, { name: manifest.id, description: limixSkillText(manifest.id, manifest.description), kind: "bundled", added: core || picks.has(manifest.id), core, ready: true, warnings: 0, source: lxs("Có sẵn trong Limix Bot", "Built into Limix Bot") });
  }
  for (const skill of listLibrarySkills()) {
    if (items.has(skill.name)) continue;
    const intact = !skill.warnings.some((warning) => warning.includes("enablement is blocked"));
    items.set(skill.name, {
      name: skill.name, description: skill.description, kind: "library", added: assigned.has(skill.name) && skill.enabled, core: false,
      ready: intact, warnings: skill.warnings.length, source: skill.source.startsWith("limix-hub:") ? lxs("Thư viện kĩ năng Limix", "Limix skill library") : lxs("Đã cài trong Cài đặt", "Installed in Settings"),
    });
  }
  for (const skill of importedSkillListings(botId, new Set())) {
    if (items.has(skill.name)) continue;
    items.set(skill.name, { name: skill.name, description: skill.description, kind: "imported", added: skill.enabled, core: false, ready: true, warnings: skill.warnings.length, source: skill.source || lxs("Từ máy tính này", "From this computer") });
  }
  return [...items.values()].sort((a, b) => Number(b.core) - Number(a.core) || a.name.localeCompare(b.name));
}

/** Add one skill to one bot, or take it away. `kind` may be left out: the store finds the name. */
export function limixStoreSet(bots: StoreBots, botId: string, name: string, add: boolean, kind?: Kind): { ok: true } | { error: string } {
  const bot = bots.bot(botId);
  if (!bot) return { error: lxs("Không tìm thấy bot.", "Bot not found.") };
  if (!isSkillName(name)) return { error: lxs("Tên kĩ năng không hợp lệ.", "Invalid skill name.") };
  const item = storeItems(bots, botId).find((entry) => entry.name === name && (!kind || entry.kind === kind));
  if (!item) return { error: lxs(`Kho chưa có kĩ năng "${name}".`, `The store has no skill "${name}".`) };
  if (item.kind === "bundled") {
    if (item.core) return add ? { ok: true } : { error: lxs("Kĩ năng gốc của Limix Bot luôn bật cho mọi bot.", "Limix Bot core skills are always on for every bot.") };
    setBundledPick(botId, name, add);
    return { ok: true };
  }
  if (item.kind === "imported") {
    const result = setImportedSkillEnabled(botId, name, add);
    return "error" in result ? { error: result.error } : { ok: true };
  }
  const assigned = bot.assignedSkills ?? [];
  if (add) {
    // Adding from the store is the person's choice for this bot, so a skill installed but not yet switched on is switched on.
    const listing = listLibrarySkills().find((skill) => skill.name === name);
    if (listing && !listing.enabled) {
      const approved = setLibrarySkillReviewState(name, "approved");
      if ("error" in approved) return { error: approved.error };
    }
    setLibrarySkillOptOut(botId, name, false);
    if (!assigned.includes(name)) bots.patchBot(botId, { assignedSkills: [...assigned, name] });
    return { ok: true };
  }
  const result = unassignLibrarySkill(botId, name, assigned);
  if ("unassigned" in result && result.assignedSkills) bots.patchBot(botId, { assignedSkills: result.assignedSkills });
  return { ok: true };
}

/** GET /api/limix/skill-store/<bot> lists the store for that bot; POST {name, add, kind?} adds or takes away one skill. */
export function handleLimixSkillStore(bots: StoreBots, method: string, path: string, body: unknown): { status: number; body: unknown } | null {
  const m = path.match(/^\/api\/limix\/skill-store\/([\w-]+)$/);
  if (!m) return null;
  const botId = m[1]!;
  if (!bots.bot(botId)) return { status: 404, body: { error: lxs("Không tìm thấy bot.", "Bot not found.") } };
  if (method === "GET") return { status: 200, body: { skills: storeItems(bots, botId) } };
  if (method === "POST") {
    const raw = (body && typeof body === "object" ? body : {}) as { name?: unknown; add?: unknown; kind?: unknown };
    const kind = raw.kind === "bundled" || raw.kind === "library" || raw.kind === "imported" ? raw.kind : undefined;
    if (typeof raw.name !== "string" || typeof raw.add !== "boolean") return { status: 400, body: { error: lxs("Cần tên kĩ năng và add.", "A skill name and add are required.") } };
    const result = limixStoreSet(bots, botId, raw.name, raw.add, kind);
    return "error" in result ? { status: 422, body: result } : { status: 200, body: { skills: storeItems(bots, botId) } };
  }
  return { status: 405, body: { error: "method not allowed" } };
}

/** Once: skills that earlier versions turned on for every bot go back to the store. */
export function limixSkillDefaultsMigration(): void {
  const marker = join(DATA_DIR, "skill-state", "limix-skill-defaults-v1.json");
  if (existsSync(marker)) return;
  try {
    for (const [name, entry] of Object.entries(readSkillLibraryIndex())) if (entry.everyBot) setLibrarySkillEveryBot(name, false);
    mkdirSync(join(DATA_DIR, "skill-state"), { recursive: true, mode: 0o700 });
    writeFileAtomic(marker, `${JSON.stringify({ at: new Date().toISOString() })}\n`, { mode: 0o600 });
  } catch {
    // Retried at the next start.
  }
}
