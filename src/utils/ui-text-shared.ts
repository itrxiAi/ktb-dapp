export type UiTextValues = Record<string, string | number>;

type UiTextEntry = {
  source?: unknown;
  text?: unknown;
};

/**
 * Creates a gettext-style lookup for reference-site copy.
 *
 * Entries are stored as objects instead of using the source copy as a message
 * key because next-intl rejects keys containing dots (e.g. "0.5" or "...").
 */
export function createUiTextTranslator(entries: unknown) {
  const translations = new Map<string, string>();

  if (Array.isArray(entries)) {
    for (const entry of entries as UiTextEntry[]) {
      if (typeof entry?.source === 'string' && typeof entry?.text === 'string') {
        translations.set(entry.source, entry.text);
      }
    }
  }

  return (source: string, values?: UiTextValues) => {
    let text = translations.get(source) ?? source;
    if (!values) return text;
    for (const [key, value] of Object.entries(values)) {
      text = text.replaceAll(`{${key}}`, String(value));
    }
    return text;
  };
}
