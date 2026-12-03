const RAW_SHORTCODE = /\{\{\s*[<%]\s*\/?\s*raw(?=[\s>%/])/i;
const SHORTCODE_START = /\{\{\s*[<%]/;

export function containsRawShortcode(value: string): boolean {
  return RAW_SHORTCODE.test(value);
}

export function containsShortcode(value: string): boolean {
  return SHORTCODE_START.test(value);
}

function escapeOpeningDelimiter(open: "<" | "%"): string {
  return open === "<" ? "{{&lt;" : "{{&#37;";
}

/**
 * Hugo processes shortcodes even inside code fences. Since post bodies are
 * untrusted input, turn every shortcode into literal text before committing it.
 * Hugo's own `/* *\/` escape syntax keeps the text readable on the rendered page.
 */
export function escapeShortcodes(value: string): string {
  let result = "";
  let index = 0;

  while (index < value.length) {
    const angle = value.indexOf("{{<", index);
    const percent = value.indexOf("{{%", index);
    const start =
      angle === -1 ? percent : percent === -1 ? angle : Math.min(angle, percent);

    if (start === -1) {
      result += value.slice(index);
      break;
    }

    result += value.slice(index, start);
    const open = value[start + 2] as "<" | "%";

    // Preserve shortcodes the author already escaped with Hugo's comment syntax.
    if (value.startsWith(open === "<" ? "{{</*" : "{{%/*", start)) {
      const escapedClose = open === "<" ? "*/>}}" : "*/%}}";
      const escapedEnd = value.indexOf(escapedClose, start + 5);
      if (escapedEnd !== -1) {
        const end = escapedEnd + escapedClose.length;
        result += value.slice(start, end);
        index = end;
        continue;
      }
    }

    const closeToken = open === "<" ? ">}}" : "%}}";
    const close = value.indexOf(closeToken, start + 3);

    if (close === -1) {
      result += escapeOpeningDelimiter(open);
      index = start + 3;
      continue;
    }

    const inner = value.slice(start + 3, close);

    // A newline or `*/` could break Hugo's escape-comment syntax. Break the
    // opening delimiter instead; the remaining text is still inert.
    if (/[\r\n]/.test(inner) || inner.includes("*/")) {
      result += escapeOpeningDelimiter(open);
      index = start + 3;
      continue;
    }

    result +=
      open === "<" ? `{{</*${inner}*/>}}` : `{{%/*${inner}*/%}}`;
    index = close + closeToken.length;
  }

  return result;
}
