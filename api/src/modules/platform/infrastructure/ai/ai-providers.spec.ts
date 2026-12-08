import { modelHint, pickTestModel } from './ai-providers';

describe('pickTestModel', () => {
  it('uses an explicit model as given', () => {
    expect(pickTestModel('OPENAI', ' my-model ', ['gpt-4o'])).toBe('my-model');
  });

  it('falls back to the default when the provider lists nothing', () => {
    expect(pickTestModel('OPENAI', undefined, [])).toBe('gpt-4.1-mini');
  });

  it('keeps the default when the key offers it', () => {
    expect(pickTestModel('OPENAI', undefined, ['gpt-4o', 'gpt-4.1-mini'])).toBe('gpt-4.1-mini');
  });

  it('matches proxy ids with a vendor prefix or a dated suffix', () => {
    expect(pickTestModel('OPENAI', undefined, ['openai/gpt-4o', 'x/other'])).toBe('openai/gpt-4o');
    expect(pickTestModel('OPENAI', undefined, ['gpt-4o-mini-2024-07-18'])).toBe(
      'gpt-4o-mini-2024-07-18',
    );
  });

  it('otherwise picks a small chat model and skips embeddings and audio', () => {
    expect(
      pickTestModel('OPENAI', undefined, [
        'text-embedding-3-small',
        'whisper-1',
        'gpt-5',
        'gpt-5-mini',
      ]),
    ).toBe('gpt-5-mini');
    expect(pickTestModel('OPENAI', undefined, ['text-embedding-3-small', 'gpt-5'])).toBe('gpt-5');
  });
});

describe('modelHint', () => {
  it('lists a few chat models and nothing for an empty list', () => {
    expect(modelHint(['tts-1', 'gpt-5', 'gpt-5-mini'])).toBe(
      ' This key offers 2 chat models, e.g. gpt-5, gpt-5-mini.',
    );
    expect(modelHint([])).toBe('');
  });
});
