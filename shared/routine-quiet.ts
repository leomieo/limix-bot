const QUIET = /^[\s*_`"'.!-]*nothing new[\s*_`"'.!-]*$/i;

export function endsWithNothingNew(text: string): boolean {
  return QUIET.test(text.trim().split(/\r?\n/).at(-1) ?? "");
}

/** The watch reports source failures to the person but never carries them as observations. */
export function sourceUnavailableBody(text: string): string | null {
  const [first, ...body] = text.trim().split(/\r?\n/);
  return /^SOURCE UNAVAILABLE$/i.test(first?.trim() ?? "") ? body.join("\n").trim() : null;
}
