import { Formats, UI_TEXT } from '#/ui';
import { TestBed } from '@angular/core/testing';
import { TranslocoService } from '@jsverse/transloco';
import { en } from './en';
import { es } from './es';
import { I18n, provideI18n } from './i18n';

/** `nav.home` → text, for every leaf. */
function leaves(tree: object, prefix = ''): [string, string][] {
  return Object.entries(tree).flatMap(([key, value]) =>
    typeof value === 'string' ? [[`${prefix}${key}`, value] as [string, string]] : leaves(value, `${prefix}${key}.`),
  );
}

const params = (text: string) => [...text.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((m) => m[1]).sort();

describe('translation files (BR-LOC-001.10)', () => {
  const spanish = new Map(leaves(es));
  const english = new Map(leaves(en));

  it('have exactly the same keys', () => {
    expect([...english.keys()].sort()).toEqual([...spanish.keys()].sort());
  });

  it('take the same values in both languages', () => {
    for (const [key, text] of spanish) expect([key, params(english.get(key) as string)]).toEqual([key, params(text)]);
  });

  it('have no empty text', () => {
    for (const [key, text] of [...spanish, ...english]) expect([key, text.trim()]).not.toEqual([key, '']);
  });
});

describe('I18n', () => {
  let i18n: I18n;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideI18n()] });
    i18n = TestBed.inject(I18n);
  });

  afterEach(() => (document.documentElement.lang = 'es'));

  it('has Spanish at once, without waiting for a download', () => {
    expect(i18n.language()).toBe('es');
    expect(i18n.t('nav.home')).toBe('Inicio');
  });

  it('switches to English and marks the document', async () => {
    expect(await i18n.load('en')).toBe(true);
    i18n.activate('en');

    expect(i18n.t('nav.home')).toBe('Home');
    expect(document.documentElement.lang).toBe('en');
  });

  it('@BR-LOC-001.10 shows the Spanish text where English has none', async () => {
    await i18n.load('en');
    const nav = Object.fromEntries(Object.entries(en.nav).filter(([key]) => key !== 'home'));
    TestBed.inject(TranslocoService).setTranslation({ ...en, nav }, 'en', { merge: false });
    i18n.activate('en');

    expect(i18n.t('nav.home')).toBe('Inicio');
    expect(i18n.t('nav.courses')).toBe('Courses');
  });

  it('@FR-LOC-001.7 gives the shared components their texts and formats in the active language', async () => {
    const t = TestBed.inject(UI_TEXT);
    const formats = TestBed.inject(Formats);
    expect(t('table.clearFilters')).toBe('Limpiar filtros');
    expect(formats.current().date('2026-12-27')).toBe('27 dic 2026');

    await i18n.load('en');
    i18n.activate('en');

    expect(t('table.clearFilters')).toBe('Clear filters');
    expect(t('paginator.page', { page: 2 })).toBe('Page 2');
    expect(formats.current().date('2026-12-27')).toBe('Dec 27, 2026');
  });

  it('inserts typed values as they are, braces included', () => {
    expect(i18n.t('palette.noResults', { query: '{{ query }}' })).toBe('Sin resultados para «{{ query }}»');
    expect(i18n.t('palette.manyResults', { count: 3 })).toBe('3 resultados');
  });
});
