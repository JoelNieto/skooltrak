import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { Toast } from '#/ui';
import Auth from '../auth/auth';
import Store from '../core/store';
import { serve } from '../testing/serve';
import SetupWizard from './setup-wizard';

const COMPLETE = '/api/v1/auth/complete-onboarding';
const LOADS = {
  '/api/v1/schools': [{ id: 's1', name: 'Norte' }],
  '/api/v1/study-plans/by-school': [{ id: 'p1', name: '1° Primaria' }],
};

describe('SetupWizard, last step', () => {
  let fixture: ComponentFixture<SetupWizard>;
  let http: HttpTestingController;
  let navigate: ReturnType<typeof vi.spyOn>;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: Toast, useValue: { showError: vi.fn(), showSuccess: vi.fn() } },
        { provide: Auth, useValue: { reloadUser: vi.fn(async () => undefined) } },
        { provide: Store, useValue: { currentSchoolId: signal('s1') } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    fixture = TestBed.createComponent(SetupWizard);
    fixture.componentInstance.currentStep.set(5);
    await serve(fixture, LOADS);
  });

  const button = (label: string) =>
    Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === label,
    ) as HTMLButtonElement;

  const finishesOnce = async () => {
    const request = http.expectOne(COMPLETE);
    request.flush({});
    await serve(fixture, LOADS);
    expect(navigate).toHaveBeenCalledExactlyOnceWith(['/home']);
  };

  it('“Finalizar” saves the group and finishes the setup', async () => {
    const fill = (selector: string, value: string) => {
      const control = (fixture.nativeElement as HTMLElement).querySelector(selector) as HTMLInputElement;
      control.value = value;
      control.dispatchEvent(new Event('input'));
      control.dispatchEvent(new Event('change'));
    };
    fill('#studyPlanId', 'p1');
    fill('#name', 'Grupo A');
    button('Finalizar').click();
    http.expectOne('/api/v1/class-groups').flush({ id: 'g1', name: 'Grupo A' });
    await finishesOnce();
  });

  it('skipping inside the step finishes the setup, once for a double press', async () => {
    const skip = button('Omitir por ahora');
    skip.click();
    skip.click();
    await finishesOnce();
  });

  it('the footer’s button and the step’s together send it once', async () => {
    button('Finalizar configuración').click();
    button('Omitir por ahora').click();
    await finishesOnce();
  });
});
