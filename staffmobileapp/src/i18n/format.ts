/** ICU-lite formatter: `{name}` and `{n, plural, one {...} other {...}}` (with `#`). */
export type Values = Record<string, string | number | null | undefined>;

function pluralCategory(locale: string, n: number): string {
  try {
    return new Intl.PluralRules(locale).select(n);
  } catch {
    return n === 1 ? 'one' : 'other';
  }
}

/** Find the matching closing brace for the `{` at index `start`. */
function matchBrace(s: string, start: number): number {
  let depth = 0;
  for (let i = start; i < s.length; i++) {
    if (s[i] === '{') depth++;
    else if (s[i] === '}') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

export function format(template: string, values: Values | undefined, locale: string): string {
  let out = '';
  let i = 0;
  while (i < template.length) {
    const ch = template[i];
    if (ch !== '{') {
      out += ch;
      i++;
      continue;
    }
    const end = matchBrace(template, i);
    if (end < 0) {
      out += template.slice(i);
      break;
    }
    const inner = template.slice(i + 1, end);
    const parts = inner.split(',');
    const name = parts[0]!.trim();
    if (parts.length >= 3 && parts[1]!.trim() === 'plural') {
      const n = Number(values?.[name] ?? 0);
      const body = parts.slice(2).join(',');
      const options: Record<string, string> = {};
      const re = /\s*(=?\w+)\s*\{/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(body))) {
        const open = m.index + m[0].length - 1;
        const close = matchBrace(body, open);
        if (close < 0) break;
        options[m[1]!] = body.slice(open + 1, close);
        re.lastIndex = close + 1;
      }
      const chosen = options[`=${n}`] ?? options[pluralCategory(locale, n)] ?? options.other ?? '';
      out += format(chosen.replace(/#/g, String(n)), values, locale);
    } else {
      const v = values?.[name];
      out += v === undefined || v === null ? '' : String(v);
    }
    i = end + 1;
  }
  return out;
}

