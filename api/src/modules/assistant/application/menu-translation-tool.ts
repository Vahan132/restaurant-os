/**
 * AI-4 — menu translations always go through Gemini, never the chat model.
 * The Confirm card is built from Gemini's actual output, and those exact texts
 * are stored with the pending change, so what is saved is what the user saw.
 */
import type { AssistantTool, ToolEnv } from './assistant-tools';

export const MENU_LOCALES = ['hy', 'ru', 'en'] as const;
type Loc = (typeof MENU_LOCALES)[number];
const FIELD: Record<'name' | 'description', Record<Loc, string>> = {
  name: { hy: 'nameHy', ru: 'nameRu', en: 'nameEn' },
  description: { hy: 'descriptionHy', ru: 'descriptionRu', en: 'descriptionEn' },
};
const ALLOWED_FIELDS = new Set(Object.values(FIELD).flatMap((f) => Object.values(f)));

/** Most strings one card translates; the rest on the next request. */
const MAX_STRINGS = 150;
const MAX_PREVIEW_LINES = 40;

interface I18n {
  hy?: string | null;
  ru?: string | null;
  en?: string | null;
}
interface Translatable {
  id: string;
  name: string;
  description: string | null;
  nameI18n?: I18n;
  descriptionI18n?: I18n;
  categoryId?: string;
}

export interface TranslationPlanEntry {
  type: 'item' | 'category';
  id: string;
  label: string;
  set: Record<string, string>;
}

/** The language of a menu text from its script: Armenian, Cyrillic, else English. */
export function detectLocale(text: string): Loc {
  if (/[Ա-֏]/.test(text)) return 'hy';
  if (/[Ѐ-ӿ]/.test(text)) return 'ru';
  return 'en';
}

function list<T>(data: unknown): T[] {
  return Array.isArray(data) ? (data as T[]) : [];
}

const strArr = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, 300) : [];

async function loadMenu(
  a: Record<string, unknown>,
  env: ToolEnv,
): Promise<{ items: Translatable[]; categories: Translatable[] }> {
  const categoryId = typeof a.categoryId === 'string' ? a.categoryId : undefined;
  const itemIds = new Set(strArr(a.itemIds));
  const items: Translatable[] = [];
  for (let page = 1; page <= 5; page++) {
    const rows = list<Translatable>(
      await env.api.get('/menu/items', { page, limit: 100, categoryId }),
    );
    items.push(...rows);
    if (rows.length < 100) break;
  }
  const categories =
    a.includeCategories === false || itemIds.size > 0
      ? []
      : list<Translatable>(await env.api.get('/menu/categories', { includeInactive: true })).filter(
          (c) => !categoryId || c.id === categoryId,
        );
  return {
    items: itemIds.size ? items.filter((i) => itemIds.has(i.id)) : items,
    categories,
  };
}

interface Job {
  key: string;
  entry: TranslationPlanEntry;
  field: 'name' | 'description';
  source: Loc;
  text: string;
  targets: Loc[];
}

/** Builds the plan: copies for the source language, Gemini for the rest. */
export async function buildTranslationPlan(
  a: Record<string, unknown>,
  env: ToolEnv,
): Promise<{ plan: TranslationPlanEntry[]; skipped: number; failed: number }> {
  if (!env.translate) throw new Error('Menu translation is not available here.');
  const wanted = strArr(a.targets).filter((l): l is Loc =>
    (MENU_LOCALES as readonly string[]).includes(l),
  );
  const targets: Loc[] = wanted.length ? wanted : [...MENU_LOCALES];
  const onlyMissing = a.onlyMissing !== false;
  const withDescriptions = a.includeDescriptions !== false;
  const { items, categories } = await loadMenu(a, env);

  const entries: TranslationPlanEntry[] = [];
  const jobs: Job[] = [];
  const consider = (type: 'item' | 'category', t: Translatable) => {
    const entry: TranslationPlanEntry = { type, id: t.id, label: t.name, set: {} };
    const fields: ['name' | 'description', string | null, I18n | undefined][] = [
      ['name', t.name, t.nameI18n],
      ...(withDescriptions
        ? ([['description', t.description, t.descriptionI18n]] as [
            'description',
            string | null,
            I18n | undefined,
          ][])
        : []),
    ];
    for (const [field, base, i18n] of fields) {
      const text = (base ?? '').trim();
      if (!text) continue;
      const source = detectLocale(text);
      const need: Loc[] = [];
      for (const l of targets) {
        const current = (i18n?.[l] ?? '').trim();
        if (l === source) {
          if (!current) entry.set[FIELD[field][l]] = text; // same language: copy, no AI
          continue;
        }
        if (onlyMissing && current && current !== text) continue;
        need.push(l);
      }
      if (need.length)
        jobs.push({ key: `${type}:${t.id}:${field}`, entry, field, source, text, targets: need });
    }
    entries.push(entry);
  };
  for (const c of categories) consider('category', c);
  for (const i of items) consider('item', i);

  // Count strings, keep within one card.
  let strings = 0;
  const taken: Job[] = [];
  for (const j of jobs) {
    if (strings + j.targets.length > MAX_STRINGS) break;
    strings += j.targets.length;
    taken.push(j);
  }
  const skipped = jobs.length - taken.length;

  let failed = 0;
  const bySource = new Map<Loc, Job[]>();
  for (const j of taken) bySource.set(j.source, [...(bySource.get(j.source) ?? []), j]);
  for (const [source, group] of bySource) {
    const groupTargets = [...new Set(group.flatMap((j) => j.targets))];
    const res = await env.translate(
      source,
      groupTargets,
      group.map((j) => ({ id: j.key, text: j.text })),
    );
    for (const j of group) {
      for (const l of j.targets) {
        const value = res.translations[j.key]?.[l];
        if (typeof value === 'string' && value.trim())
          j.entry.set[FIELD[j.field][l]] = value.trim();
        else failed++;
      }
    }
  }
  return { plan: entries.filter((e) => Object.keys(e.set).length > 0), skipped, failed };
}

/** Re-checks a stored plan before saving (it came from our own preview). */
export function parsePlan(raw: unknown): TranslationPlanEntry[] {
  if (!Array.isArray(raw)) throw new Error('Nothing to save. Ask for the translation again.');
  return raw.map((r) => {
    const o = (r ?? {}) as Record<string, unknown>;
    if (
      (o.type !== 'item' && o.type !== 'category') ||
      typeof o.id !== 'string' ||
      !/^[\w-]{1,64}$/.test(o.id)
    ) {
      throw new Error('Bad translation plan.');
    }
    const set: Record<string, string> = {};
    for (const [k, v] of Object.entries((o.set ?? {}) as Record<string, unknown>)) {
      if (ALLOWED_FIELDS.has(k) && typeof v === 'string' && v.length <= 2000) set[k] = v;
    }
    return { type: o.type, id: o.id, label: String(o.label ?? '').slice(0, 120), set };
  });
}

const LANG_SHORT: Record<string, string> = {
  nameHy: 'hy',
  nameRu: 'ru',
  nameEn: 'en',
  descriptionHy: 'hy description',
  descriptionRu: 'ru description',
  descriptionEn: 'en description',
};

export const MENU_TRANSLATION_TOOL: AssistantTool = {
  name: 'translate_menu',
  kind: 'write',
  description:
    'Translate menu dishes and categories into Armenian (hy), Russian (ru) and/or English (en). ALWAYS use this for any menu translation request: it uses Gemini, and the user confirms the exact texts before they are saved. ' +
    'Never write menu translations yourself. By default it fills only missing translations of the whole menu; narrow it with categoryId or itemIds (from find_dishes / list_menu_categories).',
  inputSchema: {
    type: 'object',
    properties: {
      targets: { type: 'array', items: { type: 'string', enum: [...MENU_LOCALES] }, maxItems: 3 },
      categoryId: { type: 'string', maxLength: 64 },
      itemIds: { type: 'array', items: { type: 'string', maxLength: 64 }, maxItems: 100 },
      onlyMissing: {
        type: 'boolean',
        description: 'Default true. false also replaces existing translations.',
      },
      includeCategories: { type: 'boolean' },
      includeDescriptions: { type: 'boolean' },
    },
    additionalProperties: false,
  },
  async preview(a, env) {
    const { plan, skipped, failed } = await buildTranslationPlan(a, env);
    if (plan.length === 0) {
      throw new Error(
        failed
          ? 'Gemini returned no usable translation. Try again later.'
          : 'Everything selected already has these translations. Use onlyMissing=false to replace them.',
      );
    }
    const lines = plan.slice(0, MAX_PREVIEW_LINES).map((e) => {
      const parts = Object.entries(e.set).map(
        ([k, v]) => `${LANG_SHORT[k] ?? k}: ${v.length > 50 ? `${v.slice(0, 47)}…` : v}`,
      );
      return `${e.type === 'category' ? 'Category ' : ''}${e.label} → ${parts.join(' · ')}`;
    });
    if (plan.length > MAX_PREVIEW_LINES)
      lines.push(`…and ${plan.length - MAX_PREVIEW_LINES} more.`);
    if (skipped)
      lines.push(
        `${skipped} more texts are left for the next request (one card holds ${MAX_STRINGS}).`,
      );
    if (failed)
      lines.push(`${failed} translations did not come back from Gemini and are left out.`);
    lines.push('Translated by Gemini. Exactly these texts will be saved.');
    return {
      title: `Save translations for ${plan.length} menu entr${plan.length === 1 ? 'y' : 'ies'}`,
      details: lines,
      args: { plan },
    };
  },
  async run(a, env) {
    const plan = parsePlan(a.plan);
    let saved = 0;
    const failed: { name: string; error: string }[] = [];
    for (const e of plan) {
      if (!Object.keys(e.set).length) continue;
      const path =
        e.type === 'item'
          ? `/menu/items/${encodeURIComponent(e.id)}`
          : `/menu/categories/${encodeURIComponent(e.id)}`;
      try {
        await env.api.patch(path, e.set);
        saved++;
      } catch (err) {
        failed.push({ name: e.label, error: (err as Error).message });
      }
    }
    return { ok: failed.length === 0, saved, failed };
  },
};
