import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Modal } from '#/ui';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { provideI18n } from '../core/i18n/i18n';
import { gradebookEs } from './i18n/gradebook.es';
import GradebookGrid, { Gradebook } from './gradebook-grid';

const PUBLISHED_WHILE_TYPING = gradebookEs.publishedWhileTyping;

/** BR-ASM-001.8: a column published while the teacher typed, from a screen that still has it as a draft. */
const T = '2026-11-20T10:00:00.000Z';
const BOOK = '/api/v1/gradebook/C1';
const book = (published: boolean): Gradebook => ({
  course: { id: 'C1', name: 'Matemáticas' },
  metric: { minimum: 1, maximum: 5, minimumApproval: 3, minimumExcellence: 4.5 },
  periods: [{ id: 'T1', name: 'Trimestre 1', startDate: T, endDate: T, state: 'OPEN', gradeDeadline: '2026-12-01', closedAt: null }],
  periodId: 'T1',
  canEdit: true,
  classGroups: [{ id: 'G1', name: '7 A', studentCount: 1 }],
  classGroupId: 'G1',
  buckets: [
    { id: 'B', name: 'Pruebas', weight: 100, columns: [{ id: 'G-t', title: 'Prueba', date: T, published, publishedAt: published ? T : null, assignment: null }] },
  ],
  rows: [
    {
      student: { id: 'S1', firstName: 'Ana', name: 'Ana Pérez', documentId: '1', initials: 'AP', color: null },
      cells: [{ gradeId: 'G-t', studentGradeId: 'sg1', score: 3, excused: false, comment: null, updatedAt: T }],
      average: 3,
      status: 'ON_TRACK',
    },
  ],
  footer: { columns: [{ gradeId: 'G-t', average: 3 }], average: 3 },
  includesDrafts: !published,
});

describe('GradebookGrid, a save refused by the server', () => {
  let fixture: ComponentFixture<GradebookGrid>;
  let http: HttpTestingController;
  const open = vi.fn(() => ({ closed: of(false) }));

  const el = () => fixture.nativeElement as HTMLElement;
  const input = () => el().querySelector('input[data-cell]') as HTMLInputElement;
  const button = (label: string) =>
    [...el().querySelectorAll('button')].find((b) => b.textContent?.trim() === label) as HTMLButtonElement;

  const settle = async () => {
    for (let round = 0; round < 3; round++) {
      fixture.detectChanges();
      for (const request of http.match((r) => r.url.endsWith('/photo-urls') || r.url.endsWith('/history'))) {
        if (!request.cancelled) request.flush({});
      }
      await new Promise((resolve) => setTimeout(resolve));
    }
  };

  /** Types 4 over the saved 3 and saves; the server refuses with `body`. */
  const saveRefused = async (body: object) => {
    input().value = '4';
    input().dispatchEvent(new Event('input'));
    await settle();
    button('Guardar borrador').click();
    await settle();
    http.expectOne(`${BOOK}/cells`).flush(body, { status: 400, statusText: 'Bad Request' });
    await settle();
  };
  const refusal = (message: string, reason = message) => ({ message, cells: [{ gradeId: 'G-t', studentId: 'S1', reason }] });

  beforeEach(async () => {
    localStorage.clear();
    open.mockClear();
    TestBed.configureTestingModule({
      providers: [provideI18n(), provideRouter([]), provideHttpClient(), provideHttpClientTesting(), { provide: Modal, useValue: { open } }],
    });
    fixture = TestBed.createComponent(GradebookGrid);
    fixture.componentRef.setInput('courseId', 'C1');
    http = TestBed.inject(HttpTestingController);
    await settle();
    http.expectOne(BOOK).flush(book(false));
    await settle();
  });

  // The text is the server's, in whatever language the request asked for.
  it.each(['Indica el motivo del cambio', 'Give the reason for the change'])(
    'keeps what was typed, reads the book again and asks for the reason on the next save: %s',
    async (message) => {
      await saveRefused(refusal(message));
      expect(el().textContent).toContain(PUBLISHED_WHILE_TYPING);
      expect(input().value).toBe('4');
      expect(open).not.toHaveBeenCalled();
      // Nothing is sent again by itself.
      http.expectNone(`${BOOK}/cells`);

      http.expectOne(BOOK).flush(book(true));
      await settle();
      expect(input().value).toBe('4');
      button('Guardar borrador').click();
      await settle();
      expect(open).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ data: { count: 1 } }));
    },
  );

  it('shows any other refusal as before', async () => {
    await saveRefused(refusal('Hay valores inválidos', 'La calificación no pertenece a este curso y periodo'));
    expect(el().textContent).toContain('Hay valores inválidos: La calificación no pertenece a este curso y periodo.');
    expect(el().textContent).not.toContain(PUBLISHED_WHILE_TYPING);
    http.expectNone(BOOK);
  });
});
