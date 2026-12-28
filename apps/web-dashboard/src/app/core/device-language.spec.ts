import { PLATFORM_ID, REQUEST } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { DeviceLanguage, LANGUAGE_COOKIE } from './device-language';

const clearCookie = () => (document.cookie = `${LANGUAGE_COOKIE}=; Path=/; Max-Age=0`);

describe('DeviceLanguage (LOC-001-S05)', () => {
  const create = () => TestBed.inject(DeviceLanguage);

  beforeEach(clearCookie);
  afterEach(() => {
    vi.restoreAllMocks();
    clearCookie();
  });

  it('has no choice until the switch writes one', () => {
    expect(create().choice()).toBeNull();
    expect(document.cookie).not.toContain(LANGUAGE_COOKIE);
  });

  it('keeps the choice in a cookie for a year, for the whole site', () => {
    const write = vi.spyOn(document, 'cookie', 'set');
    create().choose('en');

    expect(write).toHaveBeenCalledWith('skooltrak-lang=en; Path=/; Max-Age=31536000; SameSite=Lax');
    expect(TestBed.inject(DeviceLanguage).choice()).toBe('en');
  });

  it('reads a stored choice', () => {
    document.cookie = `${LANGUAGE_COOKIE}=es; Path=/`;
    expect(create().choice()).toBe('es');
  });

  it('counts any other value as no choice', () => {
    document.cookie = `${LANGUAGE_COOKIE}=fr; Path=/`;
    expect(create().choice()).toBeNull();
  });

  it('keeps the choice for the open page when cookies are blocked', () => {
    const blocked = () => {
      throw new Error('blocked');
    };
    vi.spyOn(document, 'cookie', 'get').mockImplementation(blocked);
    vi.spyOn(document, 'cookie', 'set').mockImplementation(blocked);
    const device = create();
    expect(device.choice()).toBeNull();

    expect(() => device.choose('en')).not.toThrow();
    expect(device.choice()).toBe('en');
  });

  it("reads the request's cookie on the server", () => {
    TestBed.configureTestingModule({
      providers: [
        { provide: PLATFORM_ID, useValue: 'server' },
        {
          provide: REQUEST,
          useValue: new Request('http://localhost/login', { headers: { cookie: 'a=1; skooltrak-lang=en; b=2' } }),
        },
      ],
    });
    expect(create().choice()).toBe('en');
  });
});
