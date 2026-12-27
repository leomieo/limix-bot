import { useState } from "react";
import { ChartNoAxesColumn, SquarePlay, Headphones, Search, ShoppingBag, Workflow } from "lucide-react";
import { isPluginServiceIcon, pluginServiceIcons, pluginIconDataUri, type PluginIconKind } from "../../shared/plugin-hub";
import { ServiceIcon } from "./ServiceIcon";
import { PluginIcon } from "./PluginIcon";
import reaVideoIcon from "../assets/rea-video-official.svg";
import reaIcon from "../assets/rea-official.png";

const designs = {
  video: [SquarePlay, "bg-red-500/10 text-red-500"],
  research: [Search, "bg-cyan-500/10 text-cyan-600 dark:text-cyan-400"],
  support: [Headphones, "bg-violet-500/10 text-violet-600 dark:text-violet-400"],
  commerce: [ShoppingBag, "bg-amber-500/10 text-amber-700 dark:text-amber-400"],
  data: [ChartNoAxesColumn, "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"],
  automation: [Workflow, "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400"],
  plugin: [PluginIcon, "bg-control"],
} as const;

export function PluginBadge({ icon = "plugin", iconImage, compact = false }: { icon?: PluginIconKind; iconImage?: unknown; compact?: boolean }) {
  const src = pluginIconDataUri(iconImage);
  const [failed, setFailed] = useState<string>();
  if(src && failed!==src) return <span aria-hidden="true" data-plugin-icon="embedded" className={"grid shrink-0 place-items-center overflow-hidden rounded-xl " + (compact ? "size-8" : "size-10")}><img src={src} alt="" onError={()=>setFailed(src)} className="size-full object-contain" /></span>;
  if (isPluginServiceIcon(icon)) {
    return <span aria-hidden="true" data-plugin-icon={icon} className="shrink-0">
      <ServiceIcon key={icon} card={{ ...pluginServiceIcons[icon], logo: icon === "rea-video" ? reaVideoIcon : icon === "rea" ? reaIcon : null }} className={compact ? "size-8" : "size-10"} />
    </span>;
  }
  const [Glyph, tone] = designs[icon];
  return (
    <span aria-hidden="true" data-plugin-icon={icon} className={`grid shrink-0 place-items-center rounded-xl ${compact ? "size-8" : "size-10"} ${tone}`}>
      <Glyph size={compact ? 17 : 21} strokeWidth={1.75} />
    </span>
  );
}
