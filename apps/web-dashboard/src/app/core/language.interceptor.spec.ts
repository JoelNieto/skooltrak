import { HttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { appConfig } from '../app.config';
import { I18n } from './i18n/i18n';

// The app's own providers, so this also covers that the interceptor is registered.
describe('the language header (@FR-LOC-001.9 @BR-LOC-001.11)', () => {
  let http: HttpClient;
  let backend: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...appConfig.providers, provideHttpClientTesting()] });
    http = TestBed.inject(HttpClient);
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => (document.documentElement.lang = 'es'));

  const sent = (url: string) => {
    http.get(url).subscribe();
    const request = backend.expectOne(url);
    request.flush({});
    return request.request.headers.get('Accept-Language');
  };

  it('sends the language on screen to the API, following a switch', async () => {
    expect(sent('/api/v1/schools')).toBe('es');

    const i18n = TestBed.inject(I18n);
    await i18n.load('en');
    i18n.activate('en');

    expect(sent('/api/v1/schools')).toBe('en');
  });

  it('sends nothing to storage or to static files', () => {
    expect(sent('https://storage.example.com/bucket/photo.webp?signature=abc')).toBeNull();
    expect(sent('/brand/logo.svg')).toBeNull();
  });
});
