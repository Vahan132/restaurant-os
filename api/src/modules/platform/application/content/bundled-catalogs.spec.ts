import * as fs from 'fs';
import * as path from 'path';
import { parseCatalog } from './content-surfaces';
import { checkValue, doubleBraceArguments } from './translation-rules';

/**
 * CONTENT-2 — the shipped mobile text snapshots must parse, and their existing
 * Armenian/Russian translations must pass the same strict check Gemini output
 * gets — otherwise the checker would reject good translations.
 */
const DIR = path.resolve(__dirname, '../../content-catalogs');

describe('mobile content snapshots', () => {
  for (const file of ['staff-app.json', 'customer-app.json']) {
    it(`${file} parses and its bundled translations pass the strict check`, () => {
      const catalog = parseCatalog(JSON.parse(fs.readFileSync(path.join(DIR, file), 'utf8')));
      expect(catalog.entries.length).toBeGreaterThan(100);
      const bad: string[] = [];
      for (const e of catalog.entries) {
        for (const l of ['hy', 'ru']) {
          const v = e.values[l];
          if (!v) continue;
          const p = checkValue(e.values.en ?? '', v, e.format, true);
          if (p) bad.push(`${l} ${e.key}: ${p}`);
        }
      }
      expect(bad).toEqual([]);
    });
  }
});

describe('i18next placeholders', () => {
  it('reads {{var}} names', () => {
    expect([...doubleBraceArguments('{{count}} selected for {{ name, uppercase }}')]).toEqual([
      'count',
      'name',
    ]);
  });
  it('requires the same {{var}}s from translations', () => {
    expect(checkValue('{{n}} guests', '{{n}} հյուր', 'i18next', true)).toBeNull();
    expect(checkValue('{{n}} guests', '{{число}} гостей', 'i18next', true)).toMatch(
      /Unknown placeholder/,
    );
    expect(checkValue('{{n}} guests', 'гости', 'i18next', true)).toMatch(/Missing placeholder/);
    expect(checkValue('{{n}} guests', 'гости', 'i18next', false)).toBeNull();
  });
});
