import { PLATFORM_ID, REQUEST } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { DeviceLanguage, LANGUAGE_COOKIE } from './device-language';
import { acceptedTags, SignedOutLanguage } from './signed-out-language';

const clearCookie = () => (document.cookie = `${LANGUAGE_COOKIE}=; Path=/; Max-Age=0`);
const browser = (...tags: string[]) => vi.spyOn(navigator, 'languages', 'get').mockReturnValue(tags);

function onServer(headers: Record<string, string>) {
  TestBed.configureTestingModule({
    providers: [
      { provide: PLATFORM_ID, useValue: 'server' },
      { provide: REQUEST, useValue: new Request('http://localhost/login', { headers }) },
    ],
  });
  return TestBed.inject(SignedOutLanguage).language();
}

describe('SignedOutLanguage (BR-LOC-001.3)', () => {
  const language = () => TestBed.inject(SignedOutLanguage).language();

  beforeEach(clearCookie);
  afterEach(() => {
    vi.restoreAllMocks();
    clearCookie();
  });

  it.each([
    [['en-US', 'es'], 'en'],
    [['es-PA', 'en'], 'es'],
    [['fr', 'en-GB'], 'en'],
    [['fr'], 'es'],
    [[], 'es'],
  ])('takes the first supported language of the browser: %j → %s', (tags, expected) => {
    browser(...tags);
    expect(language()).toBe(expected);
  });

  it('puts an invitation above the browser, and forgets it when cleared', () => {
    browser('es-PA');
    const signedOut = TestBed.inject(SignedOutLanguage);
    signedOut.showInvitation('en');
    expect(signedOut.language()).toBe('en');

    signedOut.clearInvitation();
    expect(signedOut.language()).toBe('es');
  });

  it('ignores an unknown invitation language', () => {
    browser('en-US');
    TestBed.inject(SignedOutLanguage).showInvitation('fr');
    expect(language()).toBe('en');
  });

  it('puts the choice on the device above everything', () => {
    browser('en-US');
    TestBed.inject(SignedOutLanguage).showInvitation('en');
    TestBed.inject(DeviceLanguage).choose('es');
    expect(language()).toBe('es');
  });

  it.each([
    ['en-US,en;q=0.9', 'en'],
    ['fr', 'es'],
    ['es;q=0.5, en;q=0.8', 'en'],
    ['en;q=0, es-PA;q=0.2', 'es'],
    ['fr-FR, en-US;q=0.7', 'en'],
    ['*', 'es'],
  ])('reads Accept-Language on the server: %s → %s', (header, expected) => {
    expect(onServer({ 'accept-language': header })).toBe(expected);
  });

  it('puts the cookie above the header on the server', () => {
    expect(onServer({ 'accept-language': 'en-US', cookie: 'skooltrak-lang=es' })).toBe('es');
  });

  it('orders tags by quality', () => {
    expect(acceptedTags('es;q=0.1,en,fr;q=0.5,de;q=0')).toEqual(['en', 'fr', 'es']);
  });
});
