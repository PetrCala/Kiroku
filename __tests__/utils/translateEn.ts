import en from '@src/languages/en';

/**
 * The English text of a phrase, for a mocked `useLocalize`: the tests then read
 * what people read, and a phrase with the wrong params shows up as `undefined`
 * in it. Without a phrase it's the key.
 */
function translateEn(key: string, params?: Record<string, unknown>): string {
  const phrase = key
    .split('.')
    .reduce<unknown>(
      (part, name) => (part as Record<string, unknown> | undefined)?.[name],
      en,
    );
  if (typeof phrase === 'function') {
    return String((phrase as (args: unknown) => unknown)(params ?? {}));
  }
  return typeof phrase === 'string' ? phrase : key;
}

export default translateEn;
