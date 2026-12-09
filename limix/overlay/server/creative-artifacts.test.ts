import { describe, expect, it } from "vitest";
import { renderCreative } from "./creative-artifacts.ts";
import { creativeInput } from "./creative-contract.ts";

const signal = new AbortController().signal;

describe("Creative Stack renderer", () => {
  it("accepts Vietnamese text and rejects paths, extra commands, oversized media settings and XML control characters", () => {
    expect(creativeInput.safeParse({ operation: "website", title: "Mẫu giao diện" }).success).toBe(true);
    for (const input of [
      { operation: "scene", title: "3D", duration: 9 },
      { operation: "video", title: "Video", path: "../assets.mp4" },
      { operation: "graphic", title: "Graphics", command: "custom" },
      { operation: "design", title: "Invalid\0" },
      { operation: "website", title: "Invalid", background: "url(https://example.invalid)" },
    ]) expect(creativeInput.safeParse(input).success, JSON.stringify(input)).toBe(false);
  });

  it("treats contrast as measured evidence and uses the unrounded threshold", async () => {
    const audit = async (foreground: string) => {
      const { data } = await renderCreative({ operation: "audit", title: "Contrast", foreground, background: "#ffffff" }, signal);
      return JSON.parse(data.toString());
    };
    expect((await audit("#767676")).checks[0]).toMatchObject({ pass: true, threshold: 4.5 });
    const fail = await audit("#777777");
    expect(fail.checks[0]).toMatchObject({ pass: false, threshold: 4.5 });
    expect(fail.unchecked).toContain("responsive layout");
  });

  it("keeps SRT timing and editable source available without starting a render", async () => {
    const input = { operation: "video", title: "Video", duration: 2, items: ["Bắt đầu", "Kết thúc"] } as const;
    const base = { ...input, items: [...input.items] };
    const [captions, source] = await Promise.all([
      renderCreative({ ...base, output: "captions" }, signal),
      renderCreative({ ...base, output: "source" }, signal),
    ]);
    expect(captions.data.toString()).toBe("1\n00:00:00,000 --> 00:00:01,000\nBắt đầu\n\n2\n00:00:01,000 --> 00:00:02,000\nKết thúc\n");
    expect(JSON.parse(source.data.toString())).toMatchObject({ ...base, output: "preview", schemaVersion: 1 });
    await expect(renderCreative(base, AbortSignal.abort(new Error("Cancelled")))).rejects.toThrow("Cancelled");
  });
});
