export const scultaChoices = {
  unit: ["mm","cm","m"], format: ["stl","glb","obj","step","3mf"],
  size: [256,512,768], seconds: [3,5,10], memory: [64,96,128], repairs: [0,1,2,3],
} as const;

export const scultaDefaults = { unit: "mm", format: "stl", size: 512, seconds: 10, memory: 128, repairs: 3, folder: "sculta" };
export type ScultaPreferences = typeof scultaDefaults;

export function parseScultaOptions(input: unknown): ScultaPreferences | undefined {
  if (input === undefined) return { ...scultaDefaults };
  if (!input || typeof input !== "object" || Array.isArray(input)) return;
  const options = { ...scultaDefaults };
  for (const [key, value] of Object.entries(input)) {
    if (key === "folder") {
      if (typeof value !== "string" || !/^[a-z][a-z0-9-]{0,39}$/.test(value) || /^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/i.test(value)) return;
    } else if (!Object.hasOwn(scultaChoices,key) || !(scultaChoices[key as keyof typeof scultaChoices] as readonly unknown[]).includes(value)) return;
    Object.assign(options,{ [key]: value });
  }
  return options;
}
