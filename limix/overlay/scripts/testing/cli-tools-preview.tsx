import { createRoot } from "react-dom/client";
import { PluginLibrary } from "../../src/components/PluginLibrary";
import { StoreProvider } from "../../src/state/store";
import { loadLocale } from "../../src/lib/i18n";
import { setAnalyticsEnabled } from "../../src/lib/analytics";
import "../../src/styles.css";

setAnalyticsEnabled(false);
await loadLocale("vi");
createRoot(document.getElementById("root")!).render(<StoreProvider><PluginLibrary /></StoreProvider>);
