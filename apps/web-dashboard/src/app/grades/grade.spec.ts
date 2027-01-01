import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, DeferBlockBehavior, DeferBlockState, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { Confirmation, Toast, UiRowActions } from '#/ui';
import Auth from '../auth/auth';
import { I18n, provideI18n } from '../core/i18n/i18n';
import Store from '../core/store';
import { GRADEBOOK_TEXTS } from '../gradebook/i18n/gradebook.texts';
import { serve } from '../testing/serve';
import Grade from './grade';

const GRADE = '/api/v1/grades/g1/with-course';

describe('A grade: deleting and unpublishing (@BR-ASM-001.9)', () => {
  let fixture: ComponentFixture<Grade>;
  let http: HttpTestingController;
  let role: 'TEACHER' | 'ORG_ADMIN' | 'ADMIN' | 'SYSADMIN';
  let answer: boolean;
  const toast = { showSuccess: vi.fn(), showError: vi.fn() };
  const confirm = vi.fn((_options: { title: string; message: string }) => of(answer));

  beforeEach(() => {
    role = 'TEACHER';
    answer = true;
    vi.clearAllMocks();
    TestBed.configureTestingModule({
      deferBlockBehavior: DeferBlockBehavior.Manual,
      providers: [
        provideI18n(),
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: Toast, useValue: toast },
        { provide: Confirmation, useValue: { confirm } },
        {
          provide: Auth,
          useValue: {
            hasPermission: () => true,
            role: () => role,
            isAdmin: () => role === 'ADMIN' || role === 'ORG_ADMIN',
          },
        },
        { provide: Store, useValue: { currentSchoolId: signal('s1') } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  const detail = (published: boolean) => ({ id: 'g1', title: 'Taller', published, courseId: 'c1', studentGrades: [] });
  const settle = (published: boolean) => serve(fixture, { [GRADE]: detail(published) });

  async function render(published: boolean) {
    await TestBed.inject(I18n).loadArea(GRADEBOOK_TEXTS);
    fixture = TestBed.createComponent(Grade);
    fixture.componentRef.setInput('id', 'g1');
    const [block] = await fixture.getDeferBlocks();
    await block.render(DeferBlockState.Complete);
    await settle(published);
  }

  const menu = () => fixture.debugElement.query(By.directive(UiRowActions))?.componentInstance as UiRowActions | undefined;
  const actions = () => menu()?.actions().map((a) => a.label) ?? [];
  const choose = (id: string) => menu()?.action.emit(id);

  it.each([
    ['TEACHER', false, ['Eliminar']],
    ['ORG_ADMIN', false, ['Eliminar']],
    ['TEACHER', true, []],
    ['ORG_ADMIN', true, ['Despublicar']],
    ['ADMIN', true, ['Despublicar']],
    ['SYSADMIN', true, ['Despublicar']],
  ] as const)('gives %s, published: %s, the actions %j', async (who, published, labels) => {
    role = who;
    await render(published);
    expect(actions()).toEqual(labels);
    // No menu button at all when there is nothing in it.
    expect(fixture.nativeElement.textContent.includes('Más acciones')).toBe(labels.length > 0);
  });

  it('unpublishes after a confirmation, and reads the grade again', async () => {
    role = 'ORG_ADMIN';
    await render(true);
    choose('unpublish');

    expect(confirm).toHaveBeenCalledWith({
      title: 'Despublicar calificación',
      message: 'Los estudiantes y sus familias dejarán de verla. No se les avisa, y podrás publicarla de nuevo.',
    });
    const sent = http.expectOne({ method: 'PATCH', url: '/api/v1/grades' });
    expect(sent.request.body).toEqual({ id: 'g1', published: false });
    // Asked once while it is on its way.
    choose('unpublish');
    expect(confirm).toHaveBeenCalledTimes(1);

    sent.flush({});
    await settle(false);
    expect(toast.showSuccess).toHaveBeenCalledWith('Calificación despublicada');
    expect(actions()).toEqual(['Eliminar']);
  });

  it('shows the refusal when unpublishing is refused', async () => {
    role = 'ORG_ADMIN';
    await render(true);
    choose('unpublish');
    http
      .expectOne({ method: 'PATCH', url: '/api/v1/grades' })
      .flush({ message: 'El periodo T1 está cerrado' }, { status: 409, statusText: 'Conflict' });
    expect(toast.showError).toHaveBeenCalledWith('El periodo T1 está cerrado');
  });

  it.each(['unpublish', 'delete'])('asks nothing of the server when %s is cancelled, and can be asked again', async (id) => {
    role = 'ORG_ADMIN';
    answer = false;
    await render(id === 'unpublish');
    choose(id);
    choose(id);
    expect(confirm).toHaveBeenCalledTimes(2);
    http.expectNone((request) => request.method !== 'GET');
  });

  it('deletes a draft and goes back to its course', async () => {
    await render(false);
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    choose('delete');
    http.expectOne({ method: 'DELETE', url: '/api/v1/grades/g1' }).flush({});
    expect(navigate).toHaveBeenCalledWith(['/courses', 'c1']);
    expect(toast.showSuccess).toHaveBeenCalledWith('Calificación eliminada correctamente');
  });

  it('shows why a deletion was refused, and the grade as it is now', async () => {
    const reason = 'Esta calificación está publicada: no se puede eliminar. Pide a un administrador que la despublique primero';
    await render(false);
    choose('delete');
    http.expectOne({ method: 'DELETE', url: '/api/v1/grades/g1' }).flush({ message: reason }, { status: 409, statusText: 'Conflict' });
    await settle(true);
    expect(toast.showError).toHaveBeenCalledWith(reason);
    expect(actions()).toEqual([]);
    expect(fixture.nativeElement.textContent).toContain('Publicada');
  });
});
