import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  AmbientLight, Box3, DirectionalLight, GridHelper, LoadingManager, Mesh, MeshBasicMaterial, Object3D,
  PerspectiveCamera, Scene, Texture, Vector3, WebGLRenderer, type Material,
} from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { lx } from "@/lib/limix-text";
import { requestMessageFile, type MessageAttachmentContext } from "./AttachmentPreview";

const limit = 16 * 1024 * 1024;

function validateGlb(bytes: ArrayBuffer) {
  if (bytes.byteLength < 20) throw Error("Invalid GLB header");
  const view = new DataView(bytes);
  const jsonLength = view.getUint32(12, true);
  if (view.getUint32(0, true) !== 0x46546c67 || view.getUint32(4, true) !== 2 || view.getUint32(8, true) !== bytes.byteLength ||
    view.getUint32(16, true) !== 0x4e4f534a || jsonLength > bytes.byteLength - 20 || jsonLength > 2 * 1024 * 1024) throw Error("Invalid GLB container");
  const model = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 20, jsonLength)));
  if (model.buffers?.some((buffer: { uri?: string }) => buffer.uri !== undefined) ||
    model.images?.some((image: { uri?: string }) => image.uri !== undefined)) throw Error("Embedded resources required");
  const nodes = model.nodes ?? [];
  const accessors = model.accessors ?? [];
  if (nodes.length > 4096 || accessors.some(({ count }: { count: number }) => !Number.isSafeInteger(count) || count < 0) ||
    accessors.reduce((total: number, item: {count: number}) => total + item.count, 0) > 4_000_000) throw Error("Mesh exceeds preview limits");
  const parents = new Set<number>();
  for (const node of nodes) for (const child of node.children ?? []) {
    if (parents.has(child)) throw Error("Invalid shared node");
    parents.add(child);
  }
  for (const scene of model.scenes ?? []) {
    const roots = scene.nodes ?? [];
    if (new Set(roots).size !== roots.length || roots.some((index: number) => !nodes[index] || parents.has(index))) throw Error("Invalid scene roots");
  }
  const seen = new Set<number>();
  const visiting = new Set<number>();
  function visit(index: number, depth: number) {
    if (depth > 128 || !nodes[index] || visiting.has(index)) throw Error("Invalid node hierarchy");
    if (seen.has(index)) return;
    visiting.add(index);
    for (const child of nodes[index].children ?? []) visit(child, depth + 1);
    visiting.delete(index);
    seen.add(index);
  }
  nodes.forEach((_node: unknown, index: number) => visit(index, 0));
}

async function readGlb(response: Response) {
  const reader = response.body?.getReader();
  if (!reader) throw Error("Empty response");
  const chunks: Uint8Array[] = [];
  let count = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      count += value.byteLength;
      if (count > limit) throw Error("GLB exceeds preview limits");
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
  const bytes = new Uint8Array(count);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  validateGlb(bytes.buffer);
  return bytes.buffer;
}

function release(object: Object3D) {
  const materials = new Set<Material>();
  object.traverse(node => {
    if (!(node instanceof Mesh)) return;
    node.geometry.dispose();
    for (const material of Array.isArray(node.material) ? node.material : [node.material]) materials.add(material);
  });
  const textures = new Set<Texture>();
  for (const material of materials) {
    for (const resource of Object.values(material)) if (resource instanceof Texture) textures.add(resource);
    material.dispose();
  }
  for (const texture of textures) {
    if (typeof ImageBitmap !== "undefined" && texture.image instanceof ImageBitmap) texture.image.close();
    texture.dispose();
  }
}

export default function GlbViewer({ path, message, download }: { path: string; message: MessageAttachmentContext; download: ReactNode }) {
  const viewport = useRef<HTMLDivElement>(null);
  const controls = useRef<{ reset(): void; grid(value: boolean): void; wire(value: boolean): void } | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [gridOn, setGrid] = useState(true);
  const [wireOn, setWire] = useState(false);
  const [details, setDetails] = useState<{ dimensions: number[]; materials: string[] }>();
  const { threadId, messageId } = message;

  useEffect(() => {
    const target = viewport.current;
    if (!target) return;
    const cancel = new AbortController();
    let cleanup = () => {};
    setStatus("loading");
    setGrid(true);
    setWire(false);
    void (async () => {
      const bytes = await readGlb(await requestMessageFile(path, {threadId, messageId}, cancel.signal));
      // GLTFLoader turns embedded image buffer views into object URLs. Every other URL is forbidden.
      const manager = new LoadingManager().setURLModifier(url => {
        if (!url.startsWith("blob:")) throw Error("External model resource");
        return url;
      });
      const { scene: model } = await new GLTFLoader(manager).parseAsync(bytes, "");
      if (cancel.signal.aborted) { release(model); return; }
      cleanup = () => release(model);
      const bounds = new Box3().setFromObject(model);
      const size = bounds.getSize(new Vector3());
      const scale = Math.max(size.x, size.y, size.z);
      if (bounds.isEmpty() || !Number.isFinite(scale) || scale <= 0) throw Error("Invalid model dimensions");
      model.position.sub(bounds.getCenter(new Vector3()));
      const scene = new Scene();
      scene.add(model, new AmbientLight(0xffffff, 2));
      const light = new DirectionalLight(0xffffff, 2.5);
      light.position.set(2, 4, 3);
      scene.add(light);
      const grid = new GridHelper(scale * 3, 16, 0x72839a, 0x9aabba);
      grid.position.y = -size.y / 2;
      scene.add(grid);
      const camera = new PerspectiveCamera(40, 1, scale / 1000, scale * 100);
      camera.position.set(1, 0.75, 1.4).multiplyScalar(scale * 1.55);
      const renderer = new WebGLRenderer({ antialias: true, alpha: true });
      const orbit = new OrbitControls(camera, renderer.domElement);
      const originals = new Map<Mesh, Mesh["material"]>();
      const wireframe = new MeshBasicMaterial({ color: 0x83caff, wireframe: true });
      cleanup = () => {
        for (const [mesh, material] of originals) mesh.material = material;
        wireframe.dispose();
        observer.disconnect(); orbit.dispose(); renderer.dispose(); renderer.forceContextLoss();
        renderer.domElement.remove(); grid.dispose(); release(model);
      };
      renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
      renderer.domElement.setAttribute("aria-label", lx("Mô hình GLB", "GLB model"));
      renderer.domElement.tabIndex = 0;
      target.append(renderer.domElement);
      const draw = () => { renderer.render(scene, camera); };
      const resize = () => {
        camera.aspect = target.clientWidth / Math.max(1, target.clientHeight);
        camera.updateProjectionMatrix();
        renderer.setSize(target.clientWidth, target.clientHeight);
        draw();
      };
      const observer = new ResizeObserver(resize);
      orbit.minDistance = scale / 3;
      orbit.maxDistance = scale * 20;
      orbit.listenToKeyEvents(renderer.domElement);
      orbit.update();
      orbit.saveState();
      orbit.addEventListener("change", draw);
      const materials = new Set<string>();
      model.traverse(node => {
        if (!(node instanceof Mesh)) return;
        originals.set(node, node.material);
        for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
          const color = "color" in material ? material.color as { getHexString(): string } : undefined;
          materials.add(material.name || (color ? "#" + color.getHexString() : material.type));
        }
      });
      controls.current = {
        reset: () => { orbit.reset(); draw(); },
        grid: value => { grid.visible = value; draw(); },
        wire: value => {
          for (const [mesh, material] of originals) mesh.material = value ? wireframe : material;
          draw();
        },
      };
      observer.observe(target);
      resize();
      setDetails({ dimensions: size.toArray(), materials: [...materials] });
      setStatus("ready");
    })().catch(() => { cleanup(); cleanup = () => {}; if (!cancel.signal.aborted) setStatus("error"); });
    return () => { cancel.abort(); controls.current = null; cleanup(); };
  }, [path, threadId, messageId]);

  const millimeters = details && Math.max(...details.dimensions) < 1;
  const button = "rounded-md border border-hairline px-3 py-1.5 text-sm hover:bg-raised aria-pressed:bg-control disabled:opacity-50";
  return <div className="space-y-3 p-3">
    <div className="flex flex-wrap items-center gap-2">
      <button className={button} disabled={status !== "ready"} onClick={() => controls.current?.reset()}>{lx("Đặt lại góc nhìn", "Reset view")}</button>
      <button className={button} disabled={status !== "ready"} aria-pressed={gridOn} onClick={() => { controls.current?.grid(!gridOn); setGrid(!gridOn); }}>{lx("Lưới", "Grid")}</button>
      <button className={button} disabled={status !== "ready"} aria-pressed={wireOn} onClick={() => { controls.current?.wire(!wireOn); setWire(!wireOn); }}>{lx("Khung dây", "Wireframe")}</button>
      <span className="ms-auto">{download}</span>
    </div>
    {status === "loading" && <p role="status">{lx("Đang tải mô hình…", "Loading model…")}</p>}
    {status === "error" && <p role="alert">{lx("Không mở được mô hình 3D. Bạn có thể tải tệp hoặc xem ảnh PNG trong chat.", "This 3D model could not be opened. Download the file or use its PNG in chat.")}</p>}
    <div ref={viewport} data-glb-viewer={status} className={status === "error" ? "hidden" : "h-[min(55vh,480px)] overflow-hidden rounded-lg bg-inset"} />
    {status === "ready" && details && <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm text-ink-secondary">
      <span>{lx("Kích thước", "Dimensions")} {details.dimensions.map(value => Number((value * (millimeters ? 1000 : 1)).toPrecision(4))).join(" × ")} {millimeters ? "mm" : "m"} (X × Y × Z)</span>
      {!!details.materials.length && <span>{lx("Vật liệu", "Materials")} {details.materials.join(", ")}</span>}
    </div>}
  </div>;
}
