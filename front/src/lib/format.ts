// No imports: unit tests and the pure modules load this without the locale files.

/**
 * Fills `{{name}}` placeholders. The typographic apostrophe and ellipsis are applied to the
 * template only, so inserted values (names, typed text) come out exactly as given.
 */
export function format(template: string, params: Record<string, string | number> = {}): string {
  return template
    .replace(/'/g, "’")
    .replace(/\.\.\./g, "…")
    .replace(/\{\{(\w+)\}\}/g, (placeholder, key: string) =>
      Object.hasOwn(params, key) ? String(params[key]) : placeholder,
    );
}
