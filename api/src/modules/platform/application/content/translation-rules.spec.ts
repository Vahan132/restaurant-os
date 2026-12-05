import {
  bracesBalanced,
  buildTranslatePrompt,
  checkValue,
  chunkItems,
  icuArguments,
  tagNames,
} from './translation-rules';

describe('translation-rules', () => {
  it('reads ICU arguments, ignoring select/plural branch text', () => {
    const msg = '{interval, select, month {/mo} year {/yr} other {/{interval}}}';
    expect([...icuArguments(msg)]).toEqual(['interval']);
    expect([...icuArguments('© {year} {brand}.')].sort()).toEqual(['brand', 'year']);
    expect([...icuArguments('{n, plural, one {# day} other {{n} days in {city}}}')].sort()).toEqual(
      ['city', 'n'],
    );
    expect([...icuArguments('{count, plural, =0 {none} one {day} other {days}}')]).toEqual([
      'count',
    ]);
    expect([...icuArguments('Pay {amount, number, ::currency/AMD} now')]).toEqual(['amount']);
  });

  it('reads tag names', () => {
    expect([...tagNames('Run it the way it should <em>taste</em>.')]).toEqual(['em']);
    expect([...tagNames('<Steps><Step title="Go">x</Step></Steps>')].sort()).toEqual([
      'Step',
      'Steps',
    ]);
  });

  it('checks braces', () => {
    expect(bracesBalanced('{a, select, x {y} other {z}}')).toBe(true);
    expect(bracesBalanced('{a')).toBe(false);
    expect(bracesBalanced("it's '{'literal")).toBe(true);
  });

  it('accepts a faithful translation and rejects broken ones (strict)', () => {
    const src = 'Welcome to {brand}, <em>{name}</em>!';
    expect(checkValue(src, 'Բարի գալուստ {brand}, <em>{name}</em>։', 'icu', true)).toBeNull();
    expect(checkValue(src, 'Добро пожаловать в {бренд}, <em>{name}</em>!', 'icu', true)).toMatch(
      /Unknown placeholder/,
    );
    expect(checkValue(src, 'Добро пожаловать, <em>{name}</em>!', 'icu', true)).toMatch(
      /Missing placeholder/,
    );
    expect(checkValue(src, 'Hi {brand} <b>{name}</b>', 'icu', true)).toMatch(/Unknown tag/);
  });

  it('lets manual edits drop placeholders but not invent them', () => {
    expect(checkValue('Hello {name}', 'Hello there', 'icu', false)).toBeNull();
    expect(checkValue('Hello {name}', 'Hello {user}', 'icu', false)).toMatch(/Unknown placeholder/);
    expect(checkValue('Hello {name}', 'Hello {name', 'icu', false)).toMatch(/Unbalanced/);
  });

  it('builds a prompt that lists every id and target', () => {
    const p = buildTranslatePrompt('en', ['hy', 'ru'], [{ id: 'a.b', text: 'Hi', format: 'text' }]);
    expect(p).toContain('"a.b"');
    expect(p).toContain('"hy": "<translation>"');
    expect(p).toContain('Russian (ru)');
  });

  it('chunks by size and count', () => {
    const items = Array.from({ length: 130 }, (_, i) => ({
      id: `k${i}`,
      text: 'x',
      format: 'text' as const,
    }));
    expect(chunkItems(items).map((c) => c.length)).toEqual([60, 60, 10]);
    const big = [
      { id: 'a', text: 'x'.repeat(7_000), format: 'markdown' as const },
      { id: 'b', text: 'y'.repeat(7_000), format: 'markdown' as const },
    ];
    expect(chunkItems(big)).toHaveLength(2);
  });
});
