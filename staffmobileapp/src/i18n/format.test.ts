import { test } from 'node:test';
import assert from 'node:assert/strict';
import { format } from './format';

test('simple interpolation', () => {
  assert.equal(format('Table {name}', { name: '5' }, 'en'), 'Table 5');
});

test('plural en', () => {
  const tpl = '{count, plural, one {# seat} other {# seats}}';
  assert.equal(format(tpl, { count: 1 }, 'en'), '1 seat');
  assert.equal(format(tpl, { count: 4 }, 'en'), '4 seats');
});

test('plural ru few/many', () => {
  const tpl = '{count, plural, one {# гость} few {# гостя} many {# гостей} other {# гостя}}';
  assert.equal(format(tpl, { count: 2 }, 'ru'), '2 гостя');
  assert.equal(format(tpl, { count: 5 }, 'ru'), '5 гостей');
});

test('missing value renders empty', () => {
  assert.equal(format('#{number}', {}, 'en'), '#');
});
