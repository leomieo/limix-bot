import json
import subprocess
from pathlib import Path
from typing import Callable


ICONS = {
    "limix-mark.svg": ("build/icon.svg", "public/app-icon.svg"),
    "icon-1024.png": ("build/icon-1024.png",),
    "icon-512.png": ("public/app-icon-512.png",),
    "icon-192.png": ("public/app-icon-192.png",),
    "apple-touch-icon.png": ("public/apple-touch-icon.png",),
    "app-icon.png": ("electron/resources/app-icon.png",),
    "icon.ico": ("build/icon.ico",),
    "icon.icns": ("build/icon.icns",),
}
WORKFLOWS = ("limix-windows", "limix-npm", "limix-cloudflare", "limix-site", "limix-docker")
CORE_LAYERS = ("cloud-navigation", "workspace-read", "browser-stream-recovery", "team-workspace-selection", "team-room-sections", "cli-anything", "sculta-3d", "cloud-workspace-branding", "chat-retry-211", "release-199-211", "openai-local-video", "managed-update-ui", "main-bot-responsibilities")

POST_LAYERS = ("release-198-199-index", "host-shell-routing", "telegram-outbound")

def apply_layer(source, edits, label):
    for edit in edits:
        if edit["after"] in source:
            continue
        if source.count(edit["before"]) != 1:
            raise RuntimeError(f"rebrand: patch drift in {label}: {edit['before'][:100]!r}")
        source = source.replace(edit["before"], edit["after"], 1)
    return source


def remove_sidebar_gateway(source, edits):
    if "limixGateway" not in source and "present(connectItem)" not in source:
        return source
    for edit in edits:
        source = source.replace(edit["before"], edit["after"], 1)
    source = source.replace("...phone, ...present(connectItem), support, settings,", "...phone, support, settings,")
    source = source.replace("[...present(usageItem), ...present(connectItem), settings]", "[...present(usageItem), settings]")
    if "limixGateway" in source or "present(connectItem)" in source:
        raise RuntimeError("rebrand: retired gateway wiring remains in SidebarProfileMenu.tsx")
    return source


def rebuild_checkout(root: Path, assets: Path, cloud_switch: Callable[[str], str]):
    overlay = root / "limix/overlay"
    if not overlay.is_dir():
        raise RuntimeError(f"rebrand: overlay directory missing from {root}")
    planned = {}
    for path in sorted(overlay.rglob("*")):
        if path.is_file():
            planned[path.relative_to(overlay).as_posix()] = path.read_bytes()

    for name, destinations in ICONS.items():
        for destination in destinations:
            planned[destination] = (assets / name).read_bytes()
    for size in (16, 32, 64, 128, 256, 512):
        for scale, suffix in ((1, ""), (2, "@2x")):
            icon = f"build/icon.iconset/icon_{size}x{size}{suffix}.png"
            planned[icon] = (assets / f"icon-{size * scale}.png").read_bytes()
    for name in WORKFLOWS:
        planned[f".github/workflows/{name}.yml"] = (assets / f"{name}.yml").read_bytes()

    reverted = {}
    def source(rel):
        contents = planned[rel] if rel in planned else reverted[rel] if rel in reverted else (root / rel).read_bytes()
        return contents.decode("utf-8").replace("\r\n", "\n")

    studio_input = json.loads((root / "limix/patches/studio-input.json").read_text(encoding="utf-8"))
    for rel, edits in studio_input.items():
        current = source(rel)
        for edit in reversed(edits):
            if current.count(edit["after"]) == 1:
                current = current.replace(edit["after"], edit["before"], 1)
            elif current.count(edit["before"]) != 1:
                raise RuntimeError(f"rebrand: patch drift reversing studio-input/{rel}")
        (planned if rel in planned else reverted)[rel] = current.encode("utf-8")

    plugin_read = json.loads((root / "limix/patches/plugin-read-03215.json").read_text(encoding="utf-8"))
    for rel, edits in plugin_read.items():
        current = source(rel)
        for edit in reversed(edits):
            if current.count(edit["after"]) == 1:
                current = current.replace(edit["after"], edit["before"], 1)
            elif current.count(edit["before"]) != 1:
                raise RuntimeError(f"rebrand: patch drift reversing plugin-read-03215/{rel}")
        (planned if rel in planned else reverted)[rel] = current.encode("utf-8")

    reliability = json.loads((root / "limix/patches/turn-reliability-03214.json").read_text(encoding="utf-8"))
    for rel, edits in reliability.items():
        current = source(rel)
        for edit in reversed(edits):
            if current.count(edit["after"]) == 1:
                current = current.replace(edit["after"], edit["before"], 1)
            elif current.count(edit["before"]) != 1:
                raise RuntimeError(f"rebrand: patch drift reversing turn-reliability-03214/{rel}")
        (planned if rel in planned else reverted)[rel] = current.encode("utf-8")

    # Current plugin fixes touch composed source. Reverse them only on files
    # that were not restored from overlay, then replay after the old layers.
    plugin_ui = json.loads((root / "limix/patches/plugin-ui-03211.json").read_text(encoding="utf-8"))
    for rel, edits in plugin_ui.items():
        if rel in planned:
            continue
        current = source(rel)
        for edit in reversed(edits):
            if current.count(edit["after"]) == 1:
                current = current.replace(edit["after"], edit["before"], 1)
            elif current.count(edit["before"]) != 1:
                raise RuntimeError(f"rebrand: patch drift reversing plugin-ui-03211/{rel}")
        reverted[rel] = current.encode("utf-8")

    # Releases 0.3.198/0.3.199 changed the already-composed server index.
    # Reverse those exact edits before reconstructing older layers; replay
    # them after the complete composition. Fail on unknown drift.
    for layer in reversed(POST_LAYERS):
        patches = json.loads((root / f"limix/patches/{layer}.json").read_text(encoding="utf-8"))
        for rel, edits in patches.items():
            current = source(rel)
            for edit in reversed(edits):
                if current.count(edit["after"]) == 1:
                    current = current.replace(edit["after"], edit["before"], 1)
                elif current.count(edit["before"]) != 1:
                    raise RuntimeError(f"rebrand: patch drift reversing {layer}/{rel}")
            (planned if rel in planned else reverted)[rel] = current.encode("utf-8")

    # Restore the preceding layers before replaying features which patch already branded source.
    for layer in ("managed-update-ui",):
        dependent = json.loads((root / f"limix/patches/{layer}.json").read_text(encoding="utf-8"))
        for rel, edits in dependent.items():
            current = source(rel)
            previous = current
            for edit in reversed(edits):
                if edit["after"] in previous:
                    previous = previous.replace(edit["after"], edit["before"], 1)
            if previous != current:
                (planned if rel in planned else reverted)[rel] = previous.encode("utf-8")

    creative = json.loads((root / "limix/patches/ai-creative-stack.json").read_text(encoding="utf-8"))
    for rel, edits in creative.items():
        if rel in planned:
            continue
        text = source(rel)
        for edit in reversed(edits):
            if text.count(edit["after"]) == 1:
                text = text.replace(edit["after"], edit["before"], 1)
        planned[rel] = text.encode("utf-8")

    for layer in ("cloud-workspace-branding", "sculta-3d"):
        changes = json.loads((root / f"limix/patches/{layer}.json").read_text(encoding="utf-8"))
        for rel, edits in changes.items():
            current = source(rel)
            for edit in reversed(edits):
                if edit["after"] in current:
                    current = current.replace(edit["after"], edit["before"], 1)
            planned[rel] = current.encode("utf-8")

    sidebar = "src/components/SidebarProfileMenu.tsx"
    retired = json.loads((root / "limix/patches/messaging-module.json").read_text(encoding="utf-8"))
    planned[sidebar] = remove_sidebar_gateway(source(sidebar), retired[sidebar]).encode("utf-8")
    main = "electron/main.mjs"
    planned[main] = cloud_switch(source(main)).encode("utf-8")
    for layer in (*CORE_LAYERS, "ai-creative-stack", "host-shell", *POST_LAYERS, "project-goal-plan"):
        patches = json.loads((root / f"limix/patches/{layer}.json").read_text(encoding="utf-8"))
        for rel, edits in patches.items():
            planned[rel] = apply_layer(source(rel), edits, f"{layer}/{rel}").encode("utf-8")

    # Keep only upstream defaults in the public bundled skill catalog after all layers.
    rel = "server/routes/bot-skills.ts"
    planned[rel] = source(rel).replace(
        "const skills = loadBundledSkills().map(({ manifest }) =>",
        "const skills = loadBundledSkills().filter(({ manifest }) => LIMIX_CORE_SKILLS.has(manifest.id)).map(({ manifest }) =>",
    ).encode("utf-8")

    for rel, edits in plugin_ui.items():
        planned[rel] = apply_layer(source(rel), edits, f"plugin-ui-03211/{rel}").encode("utf-8")

    for rel, edits in reliability.items():
        planned[rel] = apply_layer(source(rel), edits, f"turn-reliability-03214/{rel}").encode("utf-8")

    for rel, edits in plugin_read.items():
        planned[rel] = apply_layer(source(rel), edits, f"plugin-read-03215/{rel}").encode("utf-8")

    for rel, edits in studio_input.items():
        planned[rel] = apply_layer(source(rel), edits, f"studio-input/{rel}").encode("utf-8")

    changed = []
    for rel, contents in sorted(planned.items()):
        target = root / rel
        if target.is_file():
            current = target.read_bytes()
            if current == contents:
                continue
            if target.suffix not in {".png", ".icns", ".ico", ".wasm", ".zip", ".ttf", ".woff2"}:
                try:
                    if current.decode("utf-8").replace("\r\n", "\n") == contents.decode("utf-8").replace("\r\n", "\n"):
                        continue
                except UnicodeDecodeError:
                    pass
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(contents)
        changed.append(rel)

    catalog = root / "shared/mascot-bodies.ts"
    before = catalog.read_bytes() if catalog.is_file() else None
    subprocess.run(["node", "--experimental-strip-types", "--no-warnings", "scripts/gen-mascot-bodies.ts"],
                   cwd=root, check=True, stdout=subprocess.DEVNULL)
    if catalog.read_bytes() != before:
        changed.append(catalog.relative_to(root).as_posix())

    print(f"rebrand: {len(changed)} files changed")
    for rel in changed:
        print("  " + rel)
