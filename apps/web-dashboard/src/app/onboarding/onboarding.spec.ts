import { Toast } from '#/ui';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal, Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter, Router } from '@angular/router';
import Auth from '../auth/auth';
import { LANGUAGE_COOKIE } from '../core/device-language';
import { I18n, Language, provideI18n } from '../core/i18n/i18n';
import { languageInterceptor } from '../core/language.interceptor';
import { RAW_KEY, speakEnglish } from '../testing/language';
import { differing, screenText, spanishLeft } from '../testing/screen';
import { Failure, serve } from '../testing/serve';
import ChoosePath from './choose-path';
import ConfirmRequest from './confirm-request';
import { onboardingEn } from './i18n/onboarding.en';
import { onboardingEs } from './i18n/onboarding.es';
import JoinSchool from './join-school';
import SelectRole from './select-role';
import VerifyParent from './verify-parent';
import VerifyStudent from './verify-student';
import WaitingApproval from './waiting-approval';

const SCHOOL = 'Instituto Sol';
const JOIN = '/api/v1/auth/request-join-school';
const LINK = '/api/v1/auth/link-child';
const STATUS = '/api/v1/auth/my-join-request-status';
const SAVE = '/api/v1/auth/me/language';

const account = { firstName: 'Ana', lastName: 'Pérez', email: 'ana@example.com' };
type User = typeof account & { language: Language | null; organizationLanguage: null; effectiveLanguage: Language };

describe('Onboarding screens (LOC-001-S11)', () => {
  const user = signal<User | null>(null);
  const showError = vi.fn();
  const showSuccess = vi.fn();
  const reloadUser = vi.fn();
  let params: Record<string, string>;
  let navigate: ReturnType<typeof vi.spyOn>;
  let fixture: ComponentFixture<unknown>;

  const element = () => fixture.nativeElement as HTMLElement;
  const text = () => screenText(element());
  const shows = (...expected: string[]) => {
    for (const each of expected) expect(text()).toContain(each);
  };
  const inEnglish = () => {
    expect(spanishLeft(text(), differing(onboardingEs, onboardingEn))).toEqual([]);
    expect(text()).not.toMatch(RAW_KEY);
  };
  const render = async (screen: Type<unknown>, answers: Record<string, unknown> = {}) => {
    fixture = TestBed.createComponent(screen);
    await serve(fixture, answers);
  };
  const type = (selector: string, value: string) => {
    const input = element().querySelector<HTMLInputElement>(selector) as HTMLInputElement;
    input.value = value;
    input.dispatchEvent(new Event('input'));
  };
  const value = (selector: string) => (element().querySelector(selector) as HTMLInputElement).value;
  const touch = (...selectors: string[]) => {
    for (const selector of selectors) element().querySelector(selector)?.dispatchEvent(new Event('blur'));
  };
  const submit = () => element().querySelector('form')?.dispatchEvent(new Event('submit'));
  const button = (label: string) =>
    [...element().querySelectorAll('button')].find((b) => b.textContent?.trim() === label) as HTMLButtonElement;
  const switchLanguage = async () => {
    await speakEnglish();
    await serve(fixture, {});
  };
  const lastRequest = async (path: string) => {
    fixture.detectChanges();
    await fixture.whenStable();
    return TestBed.inject(HttpTestingController).expectOne((request) => request.url === path);
  };

  beforeEach(() => {
    user.set({ ...account, language: 'es', organizationLanguage: null, effectiveLanguage: 'es' });
    params = { schoolId: 'school-1', schoolName: SCHOOL, role: 'TEACHER' };
    showError.mockClear();
    showSuccess.mockClear();
    TestBed.configureTestingModule({
      providers: [
        provideI18n(),
        provideRouter([]),
        provideHttpClient(withInterceptors([languageInterceptor])),
        provideHttpClientTesting(),
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: { get: (k: string) => params[k] } } } },
        {
          provide: Auth,
          useValue: {
            user,
            isAuthenticated: signal(true),
            patchUser: (fields: object) => user.update((u) => u && { ...u, ...fields }),
            reloadUser,
            logout: vi.fn(),
          },
        },
        { provide: Toast, useValue: { showError, showSuccess } },
      ],
    });
    navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  });

  afterEach(() => {
    fixture?.destroy();
    localStorage.clear();
    document.cookie = `${LANGUAGE_COOKIE}=; Path=/; Max-Age=0`;
    document.documentElement.lang = 'es';
  });

  const SCREENS: [string, Type<unknown>, string[], string[]][] = [
    [
      'choose-path',
      ChoosePath,
      ['¿Qué deseas hacer?', 'Crear una Escuela', 'Docente / Estudiante / Padre', 'Administrador', 'Contactar soporte'],
      ['What would you like to do?', 'Create a school', 'Join a school', 'Teacher / Student / Guardian'],
    ],
    [
      'join-school',
      JoinSchool,
      ['Selecciona tu Escuela', 'Buscar escuela...', 'Comienza a escribir para buscar escuelas', 'Volver'],
      ['Select your school', 'Search for a school...', 'Start typing to search for schools', 'Back'],
    ],
    [
      'select-role',
      SelectRole,
      ['¿Cuál es tu rol?', `Selecciona tu rol en | ${SCHOOL}`, 'Padre / Tutor', 'Cambiar escuela'],
      ['What is your role?', `Choose your role at | ${SCHOOL}`, 'Parent / Guardian', 'Change school'],
    ],
    [
      'verify-student',
      VerifyStudent,
      ['Verificación de Estudiante', 'Documento de Identidad', 'Ej: 8-123-4567', SCHOOL, 'Verificar y Vincular'],
      ['Student verification', 'ID number', 'E.g. 8-123-4567', SCHOOL, 'Verify and link'],
    ],
    [
      'verify-parent',
      VerifyParent,
      ['Vincula a tu hijo/a', 'Código de matrícula', 'Parentesco', 'Padre/Madre', 'Tutor legal', 'Vincular cuenta'],
      ['Link your child', 'Enrollment code', 'Relationship', 'Legal guardian', 'First name', 'Link account'],
    ],
    [
      'confirm-request',
      ConfirmRequest,
      ['Confirmar Solicitud', `Estás solicitando unirte a | ${SCHOOL} | como | Docente`, 'Enviar Solicitud'],
      ['Confirm request', `You’re asking to join | ${SCHOOL} | as | Teacher`, 'Send request'],
    ],
    [
      'waiting-approval',
      WaitingApproval,
      ['Esperando Aprobación', 'Cerrar sesión', 'Solicitud en revisión', 'Te avisaremos', 'Contactar soporte'],
      ['Waiting for approval', 'Sign out', 'Request under review', 'We’ll let you know', 'Contact support'],
    ],
  ];

  describe.each(SCREENS)('%s', (_name, screen, spanish, english) => {
    const answers = { [STATUS]: null };

    it('reads in Spanish @FR-LOC-001.7', async () => {
      await render(screen, answers);
      shows(...spanish);
      expect(text()).not.toMatch(RAW_KEY);
    });

    it('reads in English @FR-LOC-001.7 @BR-LOC-001.8', async () => {
      await speakEnglish();
      await render(screen, answers);
      shows(...english);
      inEnglish();
    });

    it('offers the language switch to the signed-in person @FR-LOC-001.1', async () => {
      await render(screen, answers);
      expect(element().querySelector('header app-language-switch')?.textContent).toContain('EN');
    });
  });

  describe('the switch @FR-LOC-001.1 @BR-LOC-001.2', () => {
    it('changes the screen at once, keeps what was typed and saves to the account', async () => {
      await render(VerifyStudent);
      type('#documentId', '8-999-1');

      button('EN').click();
      // Not `serve`, which would take the save off the queue before the test reads it.
      await new Promise((resolve) => setTimeout(resolve, 100));
      const save = await lastRequest(SAVE);
      expect(save.request.method).toBe('PATCH');
      expect(save.request.body).toEqual({ language: 'en' });
      shows('Student verification');
      expect(value('#documentId')).toBe('8-999-1');

      save.flush({ language: 'en', organizationLanguage: null, effectiveLanguage: 'en' });
      await serve(fixture, {});
      expect(user()?.language).toBe('en');
      expect(value('#documentId')).toBe('8-999-1');
      inEnglish();
    });

    it('brings the previous language back and says so when it cannot be saved', async () => {
      await render(VerifyStudent);
      type('#documentId', '8-999-1');

      button('EN').click();
      await serve(fixture, { [SAVE]: new Failure() });

      shows('Verificación de Estudiante');
      expect(value('#documentId')).toBe('8-999-1');
      expect(showError).toHaveBeenCalledWith('No se pudo guardar el idioma');
    });
  });

  it('@FR-LOC-001.7 renames the roles when the language changes', async () => {
    await render(SelectRole);
    shows('Administrador', 'Docente', 'Estudiante', 'Padre / Tutor');
    await switchLanguage();
    shows('Administrator', 'Teacher', 'Student', 'Parent / Guardian');
    inEnglish();
  });

  describe('find a school', () => {
    const search = async (answer: unknown) => {
      await render(JoinSchool);
      type('input', 'sol');
      await serve(fixture, { '/api/v1/auth/available-schools': answer });
    };

    it('says none was found, in English', async () => {
      await speakEnglish();
      await search([]);
      shows('No schools found');
      inEnglish();
    });

    it('@BR-LOC-001.8 shows names and places as the school wrote them', async () => {
      await speakEnglish();
      await search([
        { id: '1', name: 'Escuela Los Niños', organizationName: 'Fundación', city: 'Colón', country: 'PA' },
      ]);
      shows('Escuela Los Niños', 'Fundación', 'Colón, PA');
    });

    it.each([
      ['es', 'Error al buscar escuelas'],
      ['en', 'Couldn’t search for schools'],
    ])('says the search failed (%s)', async (language, expected) => {
      if (language === 'en') await speakEnglish();
      await search(new Failure());
      expect(showError).toHaveBeenCalledWith(expected);
    });
  });

  describe('student verification', () => {
    it.each([
      ['es', 'El documento de identidad es requerido'],
      ['en', 'The ID number is required'],
    ])('asks for the ID number (%s)', async (language, expected) => {
      if (language === 'en') await speakEnglish();
      await render(VerifyStudent);
      touch('#documentId');
      await serve(fixture, {});
      shows(expected);
    });

    const send = async (answer: unknown) => {
      await render(VerifyStudent);
      type('#documentId', '8-123-4567');
      submit();
      await serve(fixture, { [JOIN]: answer });
    };

    it('@FR-LOC-001.9 shows the refusal, then its own text after a switch', async () => {
      await send(new Failure(404, { message: 'No se encontró un estudiante' }));
      shows('No se encontró un estudiante');
      await switchLanguage();
      shows('Couldn’t verify the ID number');
      inEnglish();
    });

    it('toasts the success in English when the API sends no text', async () => {
      await speakEnglish();
      await send({ status: 'LINKED' });
      expect(showSuccess).toHaveBeenCalledWith('Account linked');
    });

    it('says it is verifying, in English', async () => {
      await speakEnglish();
      await send(undefined);
      shows('Verifying...');
      inEnglish();
    });
  });

  describe('link a child', () => {
    const fill = () => {
      type('#enrollmentCode', 'ab12');
      type('#documentId', '8-1-1');
      type('#phone', '6000');
    };

    it.each([
      [
        'es',
        [
          'El código de matrícula es requerido',
          'El nombre es requerido',
          'El apellido es requerido',
          'El documento de identidad es requerido',
          'El teléfono es requerido',
          'El correo es requerido',
        ],
      ],
      [
        'en',
        [
          'The enrollment code is required',
          'The first name is required',
          'The last name is required',
          'The ID number is required',
          'The phone number is required',
          'The email is required',
        ],
      ],
    ])('validates every field (%s)', async (language, messages) => {
      user.set(null);
      if (language === 'en') await speakEnglish();
      await render(VerifyParent);
      touch('#enrollmentCode', '#firstName', '#fatherName', '#documentId', '#phone', '#email');
      await serve(fixture, {});
      shows(...messages);
    });

    it('fills in the account’s name and email', async () => {
      await render(VerifyParent);
      expect([value('#firstName'), value('#fatherName'), value('#email')]).toEqual(['Ana', 'Pérez', account.email]);
    });

    it('@FR-LOC-001.7 keeps and sends what the guardian corrects, also through a switch', async () => {
      await render(VerifyParent);
      fill();
      type('#firstName', 'Anita');
      type('#email', 'otra@example.com');
      type('#fatherName', '');
      button('EN').click();
      await serve(fixture, { [SAVE]: { language: 'en', organizationLanguage: null, effectiveLanguage: 'en' } });
      expect([value('#firstName'), value('#fatherName'), value('#email')]).toEqual(['Anita', '', 'otra@example.com']);

      type('#fatherName', 'Gómez');
      submit();
      const sent = await lastRequest(LINK);
      expect(sent.request.body).toMatchObject({
        enrollmentCode: 'AB12',
        firstName: 'Anita',
        fatherName: 'Gómez',
        email: 'otra@example.com',
      });
    });

    it('prefills when the account arrives, without overwriting what was typed', async () => {
      const loaded = user();
      user.set(null);
      await render(VerifyParent);
      type('#firstName', 'Anita');
      user.set(loaded);
      await serve(fixture, {});
      expect([value('#firstName'), value('#fatherName'), value('#email')]).toEqual(['Anita', 'Pérez', account.email]);
    });

    const send = async (answer: unknown) => {
      await render(VerifyParent);
      fill();
      submit();
      await serve(fixture, { [LINK]: answer });
    };

    it('@FR-LOC-001.9 shows the refusal in the language it was asked in, then its own', async () => {
      await speakEnglish();
      await send(new Failure(400, { message: 'Invalid enrollment code' }));
      shows('Invalid enrollment code');
      await TestBed.inject(I18n).load('es');
      TestBed.inject(I18n).activate('es');
      await serve(fixture, {});
      shows('Error al vincular la cuenta');
    });

    it.each([
      ['es', 'Cuenta vinculada exitosamente'],
      ['en', 'Account linked'],
    ])('toasts the success (%s)', async (language, expected) => {
      if (language === 'en') await speakEnglish();
      await send({ status: 'LINKED' });
      expect(showSuccess).toHaveBeenCalledWith(expected);
    });
  });

  describe('confirm the request', () => {
    it('@FR-LOC-001.7 renames the role when the language changes', async () => {
      params['role'] = 'ORG_ADMIN';
      await render(ConfirmRequest);
      shows('Administrador');
      await switchLanguage();
      shows('Administrator');
      inEnglish();
    });

    const send = async (answer: unknown) => {
      await render(ConfirmRequest);
      button(TestBed.inject(I18n).language() === 'en' ? 'Send request' : 'Enviar Solicitud').click();
      await serve(fixture, { [JOIN]: answer });
    };

    it.each([
      ['es', 'Solicitud enviada', 'Error al enviar la solicitud'],
      ['en', 'Request sent', 'Couldn’t send the request'],
    ])('toasts the result (%s)', async (language, sent, failed) => {
      if (language === 'en') await speakEnglish();
      await send({});
      expect(showSuccess).toHaveBeenCalledWith(sent);
      expect(navigate).toHaveBeenCalledWith(['/onboarding/waiting-approval']);
      fixture.destroy();
      await send(new Failure());
      expect(showError).toHaveBeenCalledWith(failed);
    });

    it('@FR-LOC-001.9 toasts the API’s reason', async () => {
      await speakEnglish();
      await send(new Failure(429, { message: 'Too many attempts. Try again later.' }));
      expect(showError).toHaveBeenCalledWith('Too many attempts. Try again later.');
    });
  });

  describe('waiting for approval', () => {
    const request = (status: string, requestedRole = 'PARENT') => ({
      [STATUS]: { schoolName: SCHOOL, requestedRole, status },
    });

    it('@FR-LOC-001.7 names the school and the role, and follows a switch', async () => {
      await render(WaitingApproval, request('PENDING'));
      shows(`Tu solicitud para unirte a | ${SCHOOL} | como | Padre / Tutor | ha sido enviada.`);
      await switchLanguage();
      shows(`Your request to join | ${SCHOOL} | as | Parent / Guardian | has been sent.`);
      inEnglish();
    });

    it('asks for the status once, however often the language changes', async () => {
      await render(WaitingApproval);
      await switchLanguage();
      expect(TestBed.inject(HttpTestingController).match(STATUS)).toHaveLength(0);
    });

    it.each([
      ['es', 'REJECTED', 'Tu solicitud ha sido rechazada.'],
      ['en', 'REJECTED', 'Your request has been declined.'],
    ])('toasts a refusal (%s)', async (language, status, expected) => {
      if (language === 'en') await speakEnglish();
      await render(WaitingApproval, request(status, 'TEACHER'));
      expect(showError).toHaveBeenCalledWith(expected);
    });

    it.each([
      ['es', 'Tu solicitud ha sido aprobada. ¡Bienvenido!'],
      ['en', 'Your request has been approved. Welcome!'],
    ])('toasts an approval (%s)', async (language, expected) => {
      if (language === 'en') await speakEnglish();
      await render(WaitingApproval, request('APPROVED', 'TEACHER'));
      expect(showSuccess).toHaveBeenCalledWith(expected);
    });

    it('says it is checking, in English', async () => {
      await speakEnglish();
      await render(WaitingApproval);
      shows('Checking status...');
      inEnglish();
    });
  });
});
