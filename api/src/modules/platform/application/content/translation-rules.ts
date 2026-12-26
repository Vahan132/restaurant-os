/**
 * AI-1 / CONTENT-1 — pure helpers shared by the Gemini translator and the
 * content editor: language names, prompt text and the safety checks that stop a
 * translation (or a manual edit) from breaking the page it renders on.
 */

/** i18next = `{{name}}` placeholders and `_one/_other` plural keys (customer mobile app). */
export type ContentFormat = 'text' | 'icu' | 'markdown' | 'i18next';

export const LANGUAGE_NAMES: Record<string, string> = {
  en: 'English',
  hy: 'Armenian (Eastern Armenian, Armenian script)',
  ru: 'Russian',
  ka: 'Georgian',
  fr: 'French',
  de: 'German',
  es: 'Spanish',
  it: 'Italian',
  ar: 'Arabic',
  fa: 'Persian',
  tr: 'Turkish',
  uk: 'Ukrainian',
  zh: 'Chinese (Simplified)',
};

export function languageName(locale: string): string {
  return LANGUAGE_NAMES[locale] ?? locale;
}

export const TRANSLATOR_SYSTEM_INSTRUCTION = [
  'You are a professional software localizer for ArtRestOS, a restaurant management platform',
  '(POS, kitchen display, tables, reservations, QR menu, reports) made in Armenia.',
  'Translate user-interface and marketing text naturally and idiomatically for native speakers,',
  'keeping the tone, length and meaning of the source. Rules:',
  '- Keep the brand names "ArtRestOS" and "Restaurant OS" and all product/feature proper names unchanged.',
  '- Keep every placeholder in curly braces exactly as written: {name}, {count}, {brand}, and',
  '  double-brace ones such as {{count}} (never translate or change the name inside the braces).',
  '- ICU messages ({n, plural, one {...} other {...}} / {x, select, ...}): keep the argument name,',
  '  the keyword (plural/select) and the selector keys (one, few, many, other, month, ...) in English;',
  '  translate only the text inside the inner braces, and use the plural categories the target language needs.',
  '- Keep HTML/JSX tags such as <em>, <b>, <link>, <Steps>, <Step title="..."> exactly; you may translate',
  '  human-readable attribute values such as title="...".',
  '- In Markdown/MDX keep headings, lists, links, URLs, code, `inline code`, import/export lines and',
  '  component names unchanged; translate only the human text.',
  '- Never add explanations, quotes or notes. Answer with JSON only, in the exact shape requested.',
].join('\n');

/** Removes ICU apostrophe-quoted literals ('{', '{literal}', '') so they aren't parsed. */
function stripIcuQuotes(text: string): string {
  return text.replace(/''/g, '').replace(/'[{}#|][^']*'?/g, '');
}

/**
 * ICU argument names used by a message: "{name}", "{n, plural, one {# item}
 * other {# items}}" → name, n. Branch bodies of plural/select are parsed as
 * nested messages, so their text (e.g. "{day}") is never taken for an argument.
 * Any argument name, including non-Latin ones, is reported.
 */
export function icuArguments(text: string): Set<string> {
  const out = new Set<string>();
  const s = stripIcuQuotes(text);
  let i = 0;

  const skipWs = () => {
    while (i < s.length && /\s/.test(s[i])) i++;
  };
  const readUntil = (stops: string) => {
    const from = i;
    while (i < s.length && !stops.includes(s[i])) i++;
    return s.slice(from, i).trim();
  };
  // Skips a balanced {...} block starting at s[i] === '{'.
  const skipBlock = () => {
    let depth = 0;
    for (; i < s.length; i++) {
      if (s[i] === '{') depth++;
      else if (s[i] === '}' && --depth === 0) {
        i++;
        return;
      }
    }
  };
  // Parses message text until an unmatched '}' (or the end).
  const parseMessage = (): void => {
    while (i < s.length) {
      if (s[i] === '}') return;
      if (s[i] === '{') parseArgument();
      else i++;
    }
  };
  const parseArgument = (): void => {
    i++; // '{'
    const name = readUntil(',}');
    if (name) out.add(name);
    if (s[i] === '}') {
      i++;
      return;
    }
    i++; // ','
    const type = readUntil(',}');
    if (s[i] === '}') {
      i++;
      return;
    }
    i++; // ','
    if (type === 'plural' || type === 'select' || type === 'selectordinal') {
      for (;;) {
        skipWs();
        if (i >= s.length) return;
        if (s[i] === '}') {
          i++;
          return;
        }
        readUntil('{} \t\n\r'); // selector (one, other, =0, offset:1)
        skipWs();
        if (s[i] === '{') {
          i++;
          parseMessage();
          if (s[i] === '}') i++;
        } else if (s[i] === '}') {
          i++;
          return;
        }
      }
    }
    // number/date/time with a style: skip to the argument's closing brace.
    let depth = 1;
    for (; i < s.length; i++) {
      if (s[i] === '{') (skipBlock(), i--);
      else if (s[i] === '}' && --depth === 0) {
        i++;
        return;
      }
    }
  };

  parseMessage();
  while (i < s.length) {
    i++; // stray '}' — keep scanning the rest
    parseMessage();
  }
  return out;
}

/**
 * Tag names used by a message: <em>…</em>, <Step title="x">…</Step>, <br/>.
 * Only real tags count — ones that are closed or self-closing — so plain text
 * like "http://<hub address>/setup" is not mistaken for a tag.
 */
export function tagNames(text: string): Set<string> {
  const closed = new Set<string>();
  for (const m of text.matchAll(/<\/([A-Za-z][A-Za-z0-9.]*)\s*>/g)) closed.add(m[1] as string);
  const out = new Set<string>();
  for (const m of text.matchAll(/<([A-Za-z][A-Za-z0-9.]*)\b[^<>]*?(\/?)>/g)) {
    const name = m[1] as string;
    if (m[2] === '/' || closed.has(name)) out.add(name);
  }
  for (const name of closed) out.add(name);
  return out;
}

/** True when every `{` has a matching `}` (apostrophe-quoted text ignored). */
export function bracesBalanced(text: string): boolean {
  let depth = 0;
  for (const ch of stripIcuQuotes(text)) {
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth < 0) return false;
    }
  }
  return depth === 0;
}

function missing(a: Set<string>, b: Set<string>): string[] {
  return [...a].filter((x) => !b.has(x));
}

/**
 * Checks a candidate value against the source (bundled/default-locale) value.
 * `strict` (AI output) requires the same placeholders and tags; non-strict
 * (manual edits) only forbids ones the page doesn't provide, which would crash
 * rendering. Returns an error message or null when the value is safe.
 */
export function checkValue(
  source: string,
  candidate: string,
  format: ContentFormat,
  strict: boolean,
): string | null {
  if (format === 'i18next') {
    const src = doubleBraceArguments(source);
    const cand = doubleBraceArguments(candidate);
    const extra = missing(cand, src);
    if (extra.length) return `Unknown placeholder(s): ${extra.map((a) => `{{${a}}}`).join(', ')}.`;
    if (strict) {
      const lost = missing(src, cand);
      if (lost.length) return `Missing placeholder(s): ${lost.map((a) => `{{${a}}}`).join(', ')}.`;
    }
    return checkTags(source, candidate, strict);
  }
  if (format === 'icu' || format === 'text') {
    if (format === 'icu' && !bracesBalanced(candidate)) return 'Unbalanced { } braces.';
    const srcArgs = icuArguments(source);
    const candArgs = icuArguments(candidate);
    const extraArgs = missing(candArgs, srcArgs);
    if (extraArgs.length)
      return `Unknown placeholder(s): ${extraArgs.map((a) => `{${a}}`).join(', ')}.`;
    if (strict) {
      const lost = missing(srcArgs, candArgs);
      if (lost.length) return `Missing placeholder(s): ${lost.map((a) => `{${a}}`).join(', ')}.`;
    }
  }
  return checkTags(source, candidate, strict);
}

function checkTags(source: string, candidate: string, strict: boolean): string | null {
  const srcTags = tagNames(source);
  const candTags = tagNames(candidate);
  const extraTags = missing(candTags, srcTags);
  if (extraTags.length) return `Unknown tag(s): ${extraTags.map((t) => `<${t}>`).join(', ')}.`;
  if (strict) {
    const lostTags = missing(srcTags, candTags);
    if (lostTags.length) return `Missing tag(s): ${lostTags.map((t) => `<${t}>`).join(', ')}.`;
  }
  return null;
}

/** i18next placeholders: "{{count}} selected", "{{ name, uppercase }}" → count, name. */
export function doubleBraceArguments(text: string): Set<string> {
  const out = new Set<string>();
  const re = /\{\{\s*([^{}\s,]+)[^{}]*\}\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) out.add(m[1]);
  return out;
}

export interface TranslationItem {
  id: string;
  text: string;
  format: ContentFormat;
  /** Optional hint for the model, e.g. the content key "home.hero.title". */
  context?: string;
}

export function buildTranslatePrompt(
  sourceLocale: string,
  targetLocales: string[],
  items: TranslationItem[],
): string {
  const input: Record<string, { text: string; format: ContentFormat; context?: string }> = {};
  for (const it of items) {
    input[it.id] = {
      text: it.text,
      format: it.format,
      ...(it.context ? { context: it.context } : {}),
    };
  }
  const shape = `{"<id>": {${targetLocales.map((l) => `"${l}": "<translation>"`).join(', ')}}}`;
  return [
    `Translate each item from ${languageName(sourceLocale)} (${sourceLocale}) into: ${targetLocales
      .map((l) => `${languageName(l)} (${l})`)
      .join(', ')}.`,
    '"context" is the item\'s location on the site — use it to pick the right wording, never translate it.',
    `Return one JSON object with exactly these ids, shaped: ${shape}`,
    '',
    'Items:',
    JSON.stringify(input),
  ].join('\n');
}

/** Splits items into prompt-sized batches (long Markdown documents go alone). */
export function chunkItems(
  items: TranslationItem[],
  maxChars = 8_000,
  maxItems = 60,
): TranslationItem[][] {
  const chunks: TranslationItem[][] = [];
  let current: TranslationItem[] = [];
  let size = 0;
  for (const it of items) {
    const len = it.text.length + (it.context?.length ?? 0) + 40;
    if (current.length && (size + len > maxChars || current.length >= maxItems)) {
      chunks.push(current);
      current = [];
      size = 0;
    }
    current.push(it);
    size += len;
  }
  if (current.length) chunks.push(current);
  return chunks;
}
