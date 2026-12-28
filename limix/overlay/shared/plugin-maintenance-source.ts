// Never trust a URL supplied by upstream metadata or an imported plugin.
export function officialPluginUpdateUrls(repository: string) {
  const normalized = repository.toLowerCase();
  return {
    release: `https://github.com/${repository}/releases/latest`,
    tags: `https://github.com/${repository}/tags`,
    ...(normalized === "greensock/gsap" ? { npm: "https://www.npmjs.com/package/gsap" } : {}),
    ...(normalized === "blender/blender" ? { publisher: "https://www.blender.org/download/" } : {}),
  };
}
