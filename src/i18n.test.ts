import { describe, expect, it } from 'vitest';
import { getMessages, resolveLocale, SUPPORTED_LOCALES, type SupportedLocale } from './i18n.js';

const EXPECTED_LOCALES: readonly SupportedLocale[] = [
  'bg',
  'cs',
  'de',
  'en',
  'es',
  'fi',
  'fr',
  'hu',
  'it',
  'nl',
  'pl',
  'pt',
  'ru',
  'sv',
  'uk',
];

function extractPlaceholders(value: string): string[] {
  return (value.match(/\{[^}]+\}|%\w|\?/g) ?? []).sort();
}

describe('i18n', () => {
  it('supports all 15 expected locales', () => {
    expect([...SUPPORTED_LOCALES].sort()).toEqual([...EXPECTED_LOCALES]);
  });

  it.each(EXPECTED_LOCALES)('resolves %s directly and via regional/POSIX/script tags', (locale) => {
    const upper = locale.toUpperCase();
    expect(resolveLocale(locale)).toBe(locale);
    expect(resolveLocale(`${locale}-XX`)).toBe(locale);
    expect(resolveLocale(`  ${upper}_yy.UTF-8@variant  `)).toBe(locale);
    expect(getMessages(`${locale}-Latn-XX`).locale).toBe(locale);
  });

  it('falls back to en for missing, empty, unknown, or prototype-like locales', () => {
    for (const input of [
      undefined,
      '',
      '   ',
      'ja',
      'zh-Hans',
      'xx-YY',
      'toString',
      'constructor',
    ]) {
      expect(resolveLocale(input)).toBe('en');
      expect(getMessages(input).locale).toBe('en');
    }
  });

  it('has exact key, type, non-empty, and placeholder parity with en across all 15 locales', () => {
    const en = getMessages('en');
    const enKeys = Object.keys(en).sort();

    for (const locale of EXPECTED_LOCALES) {
      const msg = getMessages(locale);
      expect(msg.locale).toBe(locale);
      expect(Object.keys(msg).sort()).toEqual(enKeys);

      for (const key of enKeys as Array<keyof typeof en>) {
        const enVal = en[key];
        const locVal = msg[key];
        expect(typeof locVal, `${locale}.${key} type`).toBe(typeof enVal);

        if (typeof enVal === 'string' && typeof locVal === 'string') {
          expect(locVal.trim().length, `${locale}.${key} non-empty`).toBeGreaterThan(0);
          expect(extractPlaceholders(locVal), `${locale}.${key} placeholders`).toEqual(
            extractPlaceholders(enVal),
          );
          if (key === 'marriagePrefix') {
            expect(locVal.endsWith(' '), `${locale}.marriagePrefix trailing space`).toBe(true);
          }
        }
      }

      // generationLabel parity for root (0) and non-zero generations
      expect(msg.generationLabel(0)).toBe(msg.rootBadge);
      expect(msg.generationLabel(2)).toContain('2');
      expect(msg.generationLabel(2)).not.toBe(msg.generationLabel(0));
    }
  });
});
