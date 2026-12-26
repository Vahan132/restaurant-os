import { Injectable, Logger } from '@nestjs/common';
import { promises as fs } from 'fs';
import * as path from 'path';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../../shared/infrastructure/prisma/prisma.service';
import { AppConfig } from '../../../../shared/infrastructure/config/env.schema';
import {
  ContentCatalogNotSynced,
  ContentInvalidValue,
  ContentSurfaceNotFound,
  ContentSyncFailed,
} from '../application.errors';
import {
  CatalogEntry,
  ContentSurfaceDef,
  CONTENT_SURFACES,
  ContentCatalog,
  findSurface,
  parseCatalog,
} from '../content/content-surfaces';
import { checkValue } from '../content/translation-rules';
import {
  ContentChangeDto,
  ContentEntryView,
  ContentRefDto,
  ContentSurfaceDetail,
  ContentSurfaceView,
  PublicContentResponse,
  TranslateContentDto,
  TranslateContentResponse,
} from '../dto/site-content.dto';
import { PlatformAiService } from './platform-ai.service';

type OverrideRow = {
  locale: string;
  key: string;
  value: string;
  source: string;
  updatedAt: Date;
};

const SYNC_TIMEOUT_MS = 15_000;
const PUBLIC_CACHE_MS = 30_000;

/**
 * CONTENT-1 — editable, translatable app content. The surface (website) ships
 * its strings; Platform Admin edits are stored as per-key overrides that the
 * surface merges over its bundled text at runtime. Translation runs through
 * Gemini (PlatformAiService) and is saved as source "AI".
 */
@Injectable()
export class SiteContentService {
  private readonly logger = new Logger(SiteContentService.name);
  private readonly publicCache = new Map<string, { at: number; body: PublicContentResponse }>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly ai: PlatformAiService,
    private readonly config: ConfigService<AppConfig, true>,
  ) {}

  /* ───────────────────────────── read ───────────────────────────── */

  async listSurfaces(): Promise<ContentSurfaceView[]> {
    const rows = await this.prisma.siteContentCatalog.findMany();
    const counts = await this.prisma.siteContentOverride.groupBy({
      by: ['surface'],
      _count: { _all: true },
    });
    return CONTENT_SURFACES.map((def) => {
      const row = rows.find((r) => r.surface === def.id);
      const catalog = row ? (row.catalog as unknown as ContentCatalog) : null;
      return this.surfaceView(
        def,
        catalog,
        row?.syncedAt ?? null,
        counts.find((c) => c.surface === def.id)?._count._all ?? 0,
      );
    });
  }

  async getSurface(surfaceId: string): Promise<ContentSurfaceDetail> {
    const def = this.surfaceOrThrow(surfaceId);
    let row = await this.prisma.siteContentCatalog.findUnique({ where: { surface: def.id } });
    if (!row) {
      // First visit: try to pull the list from the app automatically.
      try {
        await this.sync(def.id);
      } catch (err) {
        throw ContentCatalogNotSynced((err as { message?: string }).message ?? '');
      }
      row = await this.prisma.siteContentCatalog.findUnique({ where: { surface: def.id } });
      if (!row) throw ContentCatalogNotSynced('');
    }
    const catalog = row.catalog as unknown as ContentCatalog;
    const overrides = await this.overrides(def.id);
    const entries = catalog.entries.map((e) => this.entryView(catalog, e, overrides));
    const view = this.surfaceView(def, catalog, row.syncedAt, overrides.length);
    return { ...view, entries };
  }

  /** Public, cached: the edited values of one locale, for the app to merge. */
  async publicValues(surfaceId: string, locale: string): Promise<PublicContentResponse> {
    const def = this.surfaceOrThrow(surfaceId);
    const cacheKey = `${def.id}:${locale}`;
    const hit = this.publicCache.get(cacheKey);
    if (hit && Date.now() - hit.at < PUBLIC_CACHE_MS) return hit.body;

    const [row, rows] = await Promise.all([
      this.prisma.siteContentCatalog.findUnique({ where: { surface: def.id } }),
      this.prisma.siteContentOverride.findMany({
        where: { surface: def.id, locale },
        select: { key: true, value: true, updatedAt: true },
      }),
    ]);
    const known = row
      ? new Set((row.catalog as unknown as ContentCatalog).entries.map((e) => e.key))
      : null;
    const values: Record<string, string> = {};
    let updatedAt: Date | null = null;
    for (const r of rows) {
      if (known && !known.has(r.key)) continue; // key no longer exists in the app
      values[r.key] = r.value;
      if (!updatedAt || r.updatedAt > updatedAt) updatedAt = r.updatedAt;
    }
    const body = { surface: def.id, locale, values, updatedAt: updatedAt?.toISOString() ?? null };
    this.publicCache.set(cacheKey, { at: Date.now(), body });
    return body;
  }

  /* ───────────────────────────── sync ───────────────────────────── */

  /** Pulls the bundled content list from the app (or its snapshot file) and stores it. */
  async sync(surfaceId: string): Promise<ContentSurfaceView> {
    const def = this.surfaceOrThrow(surfaceId);
    const { catalog, from } = await this.loadCatalog(def);
    const json = catalog as unknown as Prisma.InputJsonValue;
    const row = await this.prisma.siteContentCatalog.upsert({
      where: { surface: def.id },
      create: { surface: def.id, catalog: json },
      update: { catalog: json, syncedAt: new Date() },
    });
    this.invalidate(def.id);
    const count = await this.prisma.siteContentOverride.count({ where: { surface: def.id } });
    this.logger.log(`Synced ${catalog.entries.length} ${def.id} content keys from ${from}`);
    return this.surfaceView(def, catalog, row.syncedAt, count);
  }

  private async loadCatalog(
    def: ContentSurfaceDef,
  ): Promise<{ catalog: ContentCatalog; from: string }> {
    const source = def.source;
    if (source.kind === 'file') {
      const errors: string[] = [];
      for (const dir of catalogDirs()) {
        const file = path.join(dir, source.file);
        try {
          const catalog = parseCatalog(JSON.parse(await fs.readFile(file, 'utf8')));
          return { catalog, from: file };
        } catch (err) {
          errors.push(`${file} → ${(err as Error).message}`);
        }
      }
      throw ContentSyncFailed(
        `Could not read the ${def.name} text list (${errors.join('; ')}). ` +
          'Run `npm run content:catalogs` in api/ and redeploy the API.',
      );
    }

    const errors: string[] = [];
    for (const base of this.catalogBases(source)) {
      const url = `${base.replace(/\/+$/, '')}${source.path}`;
      try {
        const res = await fetch(url, {
          headers: { accept: 'application/json' },
          signal: AbortSignal.timeout(SYNC_TIMEOUT_MS),
        });
        if (!res.ok) {
          errors.push(`${url} → HTTP ${res.status}`);
          continue;
        }
        return { catalog: parseCatalog(await res.json()), from: url };
      } catch (err) {
        errors.push(`${url} → ${(err as Error).message}`);
      }
    }
    throw ContentSyncFailed(
      `Could not load the content list from the ${def.name} (${errors.join('; ')}). ` +
        `Make sure it runs the latest version, or set ${source.env} on the API.`,
    );
  }

  /* ───────────────────────────── write ──────────────────────────── */

  async save(
    surfaceId: string,
    changes: ContentChangeDto[],
    by: string,
  ): Promise<ContentSurfaceDetail> {
    const def = this.surfaceOrThrow(surfaceId);
    const catalog = await this.catalogOrThrow(def.id);
    const problems: Array<{ key: string; locale: string; message: string }> = [];
    const ops: Prisma.PrismaPromise<unknown>[] = [];

    for (const c of changes) {
      const entry = catalog.entries.find((e) => e.key === c.key);
      if (!entry) {
        problems.push({ key: c.key, locale: c.locale, message: 'Unknown content key.' });
        continue;
      }
      if (!catalog.locales.includes(c.locale)) {
        problems.push({ key: c.key, locale: c.locale, message: 'Unknown language.' });
        continue;
      }
      if (entry.format !== 'markdown') {
        const ref = entry.values[catalog.defaultLocale] ?? '';
        const problem = checkValue(ref, c.value, entry.format, false);
        if (problem) {
          problems.push({ key: c.key, locale: c.locale, message: problem });
          continue;
        }
      }
      ops.push(this.writeOp(def.id, c.locale, c.key, c.value, entry, 'MANUAL', by));
    }
    if (problems.length) throw ContentInvalidValue(problems);
    await this.prisma.$transaction(ops);
    this.invalidate(def.id);
    return this.getSurface(def.id);
  }

  async revert(surfaceId: string, items: ContentRefDto[]): Promise<ContentSurfaceDetail> {
    const def = this.surfaceOrThrow(surfaceId);
    await this.prisma.siteContentOverride.deleteMany({
      where: { surface: def.id, OR: items.map((i) => ({ key: i.key, locale: i.locale })) },
    });
    this.invalidate(def.id);
    return this.getSurface(def.id);
  }

  /** Translates keys with Gemini and (by default) saves them as AI overrides. */
  async translate(
    surfaceId: string,
    dto: TranslateContentDto,
    by: string,
  ): Promise<TranslateContentResponse> {
    const def = this.surfaceOrThrow(surfaceId);
    const catalog = await this.catalogOrThrow(def.id);
    const source = dto.sourceLocale ?? catalog.defaultLocale;
    const targets = (dto.targetLocales?.length ? dto.targetLocales : catalog.locales).filter(
      (l) => l !== source && catalog.locales.includes(l),
    );
    const overrides = await this.overrides(def.id);
    const byKey = new Map(catalog.entries.map((e) => [e.key, e]));

    const items = dto.keys
      .map((key) => byKey.get(key))
      .filter((e): e is CatalogEntry => Boolean(e))
      .map((e) => ({
        id: e.key,
        format: e.format,
        context: e.key,
        text:
          (typeof dto.sourceOverrides?.[e.key] === 'string' ? dto.sourceOverrides[e.key] : null) ??
          this.effective(e, source, overrides),
      }));

    const result = await this.ai.translate(source, targets, items);
    let saved = 0;
    if (dto.save !== false) {
      const ops: Prisma.PrismaPromise<unknown>[] = [];
      for (const [key, perLocale] of Object.entries(result.translations)) {
        const entry = byKey.get(key);
        if (!entry) continue;
        for (const [locale, value] of Object.entries(perLocale)) {
          ops.push(this.writeOp(def.id, locale, key, value, entry, 'AI', by));
          saved++;
        }
      }
      if (ops.length) await this.prisma.$transaction(ops);
      this.invalidate(def.id);
    }
    return { translations: result.translations, errors: result.errors, saved };
  }

  /* ──────────────────────────── helpers ─────────────────────────── */

  /**
   * Upsert an override — or delete it when the value equals the bundled text,
   * so an "edit back to the original" leaves no override behind. AI output is
   * always kept (it marks the language as translated from the current source).
   */
  private writeOp(
    surface: string,
    locale: string,
    key: string,
    value: string,
    entry: CatalogEntry,
    source: 'MANUAL' | 'AI',
    by: string,
  ): Prisma.PrismaPromise<unknown> {
    const where = { surface_locale_key: { surface, locale, key } };
    if (source === 'MANUAL' && value === (entry.values[locale] ?? '')) {
      return this.prisma.siteContentOverride.deleteMany({ where: { surface, locale, key } });
    }
    return this.prisma.siteContentOverride.upsert({
      where,
      create: { surface, locale, key, value, source, updatedBy: by },
      update: { value, source, updatedBy: by },
    });
  }

  private effective(entry: CatalogEntry, locale: string, overrides: OverrideRow[]): string {
    const o = overrides.find((r) => r.key === entry.key && r.locale === locale);
    return o ? o.value : (entry.values[locale] ?? '');
  }

  private entryView(
    catalog: ContentCatalog,
    e: CatalogEntry,
    all: OverrideRow[],
  ): ContentEntryView {
    const mine = all.filter((r) => r.key === e.key);
    const values: ContentEntryView['values'] = {};
    for (const l of catalog.locales) {
      const o = mine.find((r) => r.locale === l);
      values[l] = {
        value: o ? o.value : (e.values[l] ?? ''),
        bundled: e.values[l] ?? '',
        overridden: Boolean(o),
        source: o ? (o.source === 'AI' ? 'AI' : 'MANUAL') : null,
        updatedAt: o ? o.updatedAt.toISOString() : null,
      };
    }
    // A language is stale when the source text was edited after it was last set.
    const src = mine.find((r) => r.locale === catalog.defaultLocale);
    const staleLocales = src
      ? catalog.locales.filter((l) => {
          if (l === catalog.defaultLocale) return false;
          const o = mine.find((r) => r.locale === l);
          return !o || o.updatedAt < src.updatedAt;
        })
      : [];
    return {
      key: e.key,
      section: e.key.split('.')[0],
      format: e.format,
      values,
      staleLocales,
    };
  }

  private surfaceView(
    def: ContentSurfaceDef,
    catalog: ContentCatalog | null,
    syncedAt: Date | null,
    overrideCount: number,
  ): ContentSurfaceView {
    return {
      id: def.id,
      kind: def.kind,
      name: def.name,
      description: def.description,
      synced: Boolean(catalog),
      syncedAt: syncedAt?.toISOString() ?? null,
      locales: catalog?.locales ?? [],
      defaultLocale: catalog?.defaultLocale ?? null,
      entryCount: catalog?.entries.length ?? 0,
      overrideCount,
    };
  }

  private overrides(surface: string): Promise<OverrideRow[]> {
    return this.prisma.siteContentOverride.findMany({
      where: { surface },
      select: { locale: true, key: true, value: true, source: true, updatedAt: true },
    });
  }

  private async catalogOrThrow(surface: string): Promise<ContentCatalog> {
    const row = await this.prisma.siteContentCatalog.findUnique({ where: { surface } });
    if (!row) throw ContentCatalogNotSynced('Press "Sync from app" first.');
    return row.catalog as unknown as ContentCatalog;
  }

  private surfaceOrThrow(id: string): ContentSurfaceDef {
    const def = findSurface(id);
    if (!def) throw ContentSurfaceNotFound();
    return def;
  }

  /** Where to reach a web app: env override → docker service → (website) public URL → local dev. */
  private catalogBases(source: Extract<ContentSurfaceDef['source'], { kind: 'http' }>): string[] {
    const env = this.config.get(source.env, { infer: true }) as string | undefined;
    const root = this.config.get('PLATFORM_ROOT_DOMAIN', { infer: true }) as string | undefined;
    const local = root === 'localhost' || Boolean(root?.endsWith('.localhost'));
    const candidates = [env, source.dockerUrl];
    if (source.env === 'WEBSITE_INTERNAL_URL') {
      candidates.push(this.config.get('PUBLIC_WEBSITE_URL', { infer: true }) as string | undefined);
      if (root && !local) candidates.push(`https://${root}`);
    }
    if (local) candidates.push(`http://localhost:${source.devPort}`);
    return [...new Set(candidates.filter(Boolean) as string[])];
  }

  private invalidate(surface: string): void {
    for (const k of this.publicCache.keys())
      if (k.startsWith(`${surface}:`)) this.publicCache.delete(k);
  }
}

/** Snapshot folder of the mobile apps' text lists (src is shipped in the API image). */
function catalogDirs(): string[] {
  return [
    path.resolve(process.cwd(), 'src/modules/platform/content-catalogs'),
    path.resolve(__dirname, '../../content-catalogs'),
  ];
}
