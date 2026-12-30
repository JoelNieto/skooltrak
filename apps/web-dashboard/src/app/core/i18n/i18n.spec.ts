import { Formats, UI_TEXT } from '#/ui';
import { computed } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TranslocoService } from '@jsverse/transloco';
import { en } from './en';
import { es } from './es';
import { I18n, provideI18n, TextArea } from './i18n';
import { withTexts } from './with-texts';

/** `nav.home` → text, for every leaf. */
function leaves(tree: object, prefix = ''): [string, string][] {
  return Object.entries(tree).flatMap(([key, value]) =>
    typeof value === 'string' ? [[`${prefix}${key}`, value] as [string, string]] : leaves(value, `${prefix}${key}.`),
  );
}

const params = (text: string) => [...text.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((m) => m[1]).sort();

/** Every feature's texts, found by name, so a new one is checked without being listed here. */
const definitions = import.meta.glob<Record<string, TextArea>>('../../**/i18n/*.texts.ts', { eager: true });
const areas = Object.values(definitions).flatMap((module) => Object.values(module));
const dictionaries = import.meta.glob('../../**/i18n/*.{es,en}.ts');

const files: { name: string; es: object; en: () => Promise<object> }[] = [
  { name: 'common', es, en: async () => en },
  ...areas,
];

describe('the feature texts (FRD LOC-001 §8)', () => {
  it('are all declared, so the checks below reach them', () => {
    const declared = Object.keys(definitions).map((path) => path.replace(/\.texts\.ts$/, ''));
    const written = Object.keys(dictionaries).map((path) => path.replace(/\.(es|en)\.ts$/, ''));

    expect([...new Set(written)].sort()).toEqual(declared.sort());
    expect(Object.keys(dictionaries)).toHaveLength(declared.length * 2);
    expect(areas).toHaveLength(declared.length);
  });

  it('use a prefix of their own', () => {
    const names = [...Object.keys(es), ...areas.map((area) => area.name)];

    expect(new Set(names).size).toBe(names.length);
  });
});

describe.each(files)('the $name translation files (BR-LOC-001.10)', (file) => {
  const spanish = new Map(leaves(file.es));
  let english: Map<string, string>;

  beforeAll(async () => {
    english = new Map(leaves(await file.en()));
  });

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

const probeEs = { hello: 'Hola, {{ name }}', nested: { bye: 'Adiós' }, onlySpanish: 'Solo aquí' };

describe('I18n with a feature’s texts', () => {
  let i18n: I18n;
  let downloads: number;
  let fails: boolean;

  const probe: TextArea<typeof probeEs> = {
    name: 'probe',
    es: probeEs,
    en: async () => {
      downloads++;
      if (fails) throw new Error('offline');
      return { hello: 'Hi, {{ name }}', nested: { bye: 'Bye' } } as typeof probeEs;
    },
  };

  const switchTo = async (language: 'es' | 'en') => {
    const loaded = await i18n.load(language);
    i18n.activate(language);
    return loaded;
  };

  beforeEach(() => {
    downloads = 0;
    fails = false;
    TestBed.configureTestingModule({ providers: [provideI18n()] });
    i18n = TestBed.inject(I18n);
  });

  afterEach(() => (document.documentElement.lang = 'es'));

  it('has its Spanish at once, without downloading anything', () => {
    const t = i18n.area(probe);

    expect(t('hello', { name: 'Ana' })).toBe('Hola, Ana');
    expect(t('nested.bye')).toBe('Adiós');
    expect(downloads).toBe(0);
  });

  it('@BR-LOC-001.10 does not compile with a key it does not have', () => {
    const t = i18n.area(probe);
    // @ts-expect-error: not a key of this area
    t('nope');
  });

  it('@FR-LOC-001.7 loads before the screen opens, and keeps Spanish for a text English lacks', async () => {
    await switchTo('en');
    await i18n.loadArea(probe);
    const t = i18n.area(probe);

    expect(t('hello', { name: '{{ name }}' })).toBe('Hi, {{ name }}');
    expect(t('onlySpanish')).toBe('Solo aquí');
    expect(downloads).toBe(1);
  });

  it('@FR-LOC-001.7 shows Spanish, then English when it arrives, if nothing loaded it first', async () => {
    await switchTo('en');
    const t = i18n.area(probe);
    const shown = computed(() => t('nested.bye'));

    expect(shown()).toBe('Adiós');
    await i18n.loadArea(probe);
    expect(shown()).toBe('Bye');
  });

  it('@FR-LOC-001.2 downloads the areas in use with the language, before it shows', async () => {
    const t = i18n.area(probe);
    await i18n.load('en');

    expect(downloads).toBe(1);
    expect(i18n.isReady('en')).toBe(true);
    expect(t('nested.bye')).toBe('Adiós');
    i18n.activate('en');
    expect(t('nested.bye')).toBe('Bye');
  });

  it('is not ready while an area that came into use later is missing', async () => {
    await i18n.load('en');
    const t = i18n.area(probe);
    expect(i18n.isReady('en')).toBe(false);

    i18n.activate('en');
    await i18n.loadArea(probe);
    expect(i18n.isReady('en')).toBe(true);
    expect(t('nested.bye')).toBe('Bye');
    expect(downloads).toBe(1);
  });

  it('@BR-LOC-001.10 switches anyway when an area cannot be downloaded, shows it in Spanish and asks again', async () => {
    fails = true;
    const t = i18n.area(probe);

    expect(await switchTo('en')).toBe(true);
    expect(i18n.t('nav.home')).toBe('Home');
    expect(t('nested.bye')).toBe('Adiós');
    await expect(i18n.loadArea(probe)).resolves.toBeUndefined();

    fails = false;
    await i18n.loadArea(probe);
    expect(t('nested.bye')).toBe('Bye');
  });

  it('a route downloads its texts and never stops the navigation', async () => {
    await switchTo('en');
    const resolve = (load: () => Promise<TextArea>) =>
      TestBed.runInInjectionContext(
        () => withTexts(load).resolve.texts({} as never, {} as never) as Promise<true>,
      );

    await expect(resolve(async () => probe)).resolves.toBe(true);
    expect(downloads).toBe(1);
    await expect(resolve(() => Promise.reject(new Error('offline')))).resolves.toBe(true);
  });
});
