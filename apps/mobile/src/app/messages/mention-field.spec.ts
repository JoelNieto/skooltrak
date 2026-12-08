import { MentionableAssignment } from '@/shared';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Connectivity } from '../core/connectivity';
import { Composer } from './composer';

const URL = '/api/v1/assignments/mentionable';
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const guia: MentionableAssignment = {
  id: 'a1',
  key: 'MAT7-12',
  title: 'Guía 4: fracciones',
  courseId: 'c1',
  courseName: 'Matemáticas 7',
  dueDate: '2026-12-10T00:00:00Z',
};

@Component({
  imports: [Composer],
  template: `<mob-composer [(draft)]="draft" [mentions]="mentions()" />`,
})
class Host {
  draft = signal('');
  mentions = signal<{ studentId?: string; courseId?: string; schoolId?: string } | null>({ studentId: 'ana' });
}

/** ACA-003-S07, FR-ACA-003.9: the `#` sheet of the message box. */
describe('mobMention (ACA-003-S07)', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<Host>;
  let connectivity: Connectivity;

  const field = () => fixture.nativeElement.querySelector('mob-composer textarea') as HTMLTextAreaElement;
  const sheet = () => document.body.querySelector('mob-mention-sheet dialog') as HTMLDialogElement | null;
  const isOpen = () => !!sheet()?.hasAttribute('open');
  const search = () => document.body.querySelector('mob-mention-sheet input[type="search"]') as HTMLInputElement;

  async function settle(): Promise<void> {
    for (let i = 0; i < 3; i++) {
      fixture.detectChanges();
      TestBed.tick();
      await flush();
    }
  }

  /** What the keyboard does: the text, the caret and an `input` event. */
  async function type(text: string, caret = text.length, inputType = 'insertText'): Promise<void> {
    const el = field();
    el.focus();
    el.value = text;
    el.setSelectionRange(caret, caret);
    el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType }));
    await settle();
  }

  async function results(rows: MentionableAssignment[]): Promise<void> {
    await wait(220);
    http.expectOne((r) => r.url === URL).flush(rows);
    await settle();
  }

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    connectivity = TestBed.inject(Connectivity);
    fixture = TestBed.createComponent(Host);
    await settle();
  });

  afterEach(() => {
    fixture.destroy();
    http.verify();
    connectivity.markOnline();
    expect(document.body.querySelector('mob-mention-sheet')).toBeNull();
  });

  describe('the trigger', () => {
    it.each([
      ['at the start', '#', 1],
      ['after a space', 'Tengo una duda sobre #', 22],
      ['after a line break', 'Hola\n#', 6],
      ['after "("', 'ver (#', 6],
      ['after "¿"', '¿#', 2],
      ['after "¡"', '¡#', 2],
      ['after a quote', 'la "#', 5],
    ])('@FR-ACA-003.9 opens %s', async (_name, text, caret) => {
      await type(text, caret);
      expect(isOpen()).toBe(true);
      await results([]);
    });

    it.each([
      ['glued to a word', 'C#'],
      ['no #', 'hola'],
      ['a # inside a word', 'MAT#7'],
    ])('@FR-ACA-003.9 stays shut %s', async (_name, text) => {
      await type(text);
      expect(sheet()).toBeNull();
    });

    it('@FR-ACA-003.9 does not open when the text is deleted back to a "#"', async () => {
      await type('Hola #', 6, 'deleteContentBackward');
      expect(sheet()).toBeNull();
    });

    it('@FR-ACA-003.9 has no sheet without a context (the box is just a box)', async () => {
      fixture.componentInstance.mentions.set(null);
      await settle();
      await type('Hola #');
      expect(sheet()).toBeNull();
    });
  });

  it('@FR-ACA-003.9 opens "Mencionar una tarea" with the search focused and pre-filled with what follows "#"', async () => {
    await type('Tengo una duda sobre #gu');
    expect(isOpen()).toBe(true);
    expect(sheet()?.getAttribute('aria-labelledby')).toBeTruthy();
    expect(document.body.querySelector('mob-mention-sheet h2')?.textContent).toBe('Mencionar una tarea');
    expect(search().value).toBe('gu');
    expect(document.activeElement).toBe(search());
    expect(document.body.querySelector('mob-mention-sheet label')?.textContent).toContain('Buscar una tarea');
    // Loading: skeleton rows until the answer.
    expect(document.body.querySelector('[data-testid="mention-loading"]')).not.toBeNull();
    await wait(220);
    const req = http.expectOne((r) => r.url === URL);
    expect(req.request.params.get('search')).toBe('gu');
    req.flush([guia]);
    await settle();
    expect(document.body.querySelector('[data-testid="mention-loading"]')).toBeNull();
  });

  it('@FR-ACA-003.9 rows read title then "KEY · course", with the name "title, KEY, course"', async () => {
    await type('#');
    await results([guia]);
    const row = document.body.querySelector('mob-mention-sheet ui-option-row button') as HTMLButtonElement;
    expect(row.getAttribute('aria-label')).toBe('Guía 4: fracciones, MAT7-12, Matemáticas 7');
    const lines = [...row.querySelectorAll('span.type-body, span.text-sm')].map((s) => s.textContent?.trim());
    expect(lines).toEqual(['Guía 4: fracciones', 'MAT7-12 · Matemáticas 7']);
  });

  it('@FR-ACA-003.9 debounces typing 200 ms and cancels the stale request', async () => {
    await type('#');
    await wait(220);
    const first = http.expectOne((r) => r.url === URL);
    expect(first.request.params.get('search')).toBe('');
    const box = search();
    box.value = 'g';
    box.dispatchEvent(new Event('input'));
    await settle();
    expect(first.cancelled).toBe(true);
    box.value = 'gu';
    box.dispatchEvent(new Event('input'));
    await settle();
    // Nothing is asked until the typing pauses.
    http.expectNone((r) => r.url === URL);
    await wait(220);
    const last = http.expectOne((r) => r.url === URL);
    expect(last.request.params.get('search')).toBe('gu');
    last.flush([guia]);
    await settle();
    expect(document.body.querySelectorAll('mob-mention-sheet ui-option-row')).toHaveLength(1);
  });

  it('@FR-ACA-003.9 says "Sin tareas que coincidan" when nothing matches', async () => {
    await type('#zzz');
    await results([]);
    expect(document.body.querySelector('[data-testid="mention-empty"]')?.textContent).toBe('Sin tareas que coincidan');
  });

  it('@FR-ACA-003.9 picking puts the bare key and a space in the draft, closes, and returns the caret to the box', async () => {
    await type('Tengo una duda sobre #gu');
    await results([guia]);
    (document.body.querySelector('mob-mention-sheet ui-option-row button') as HTMLButtonElement).click();
    await settle();
    expect(fixture.componentInstance.draft()).toBe('Tengo una duda sobre MAT7-12 ');
    expect(field().value).toBe('Tengo una duda sobre MAT7-12 ');
    await wait(350);
    await settle();
    expect(isOpen()).toBe(false);
    expect(document.activeElement).toBe(field());
    expect(field().selectionStart).toBe('Tengo una duda sobre MAT7-12 '.length);
    expect(field().selectionEnd).toBe(field().selectionStart);
  });

  it('@FR-ACA-003.9 picking in the middle of the text replaces the whole "#word" and keeps the rest', async () => {
    await type('Ver #gu y listo', 7);
    await results([guia]);
    (document.body.querySelector('mob-mention-sheet ui-option-row button') as HTMLButtonElement).click();
    await settle();
    await wait(350);
    expect(fixture.componentInstance.draft()).toBe('Ver MAT7-12  y listo');
    expect(field().selectionStart).toBe('Ver MAT7-12 '.length);
  });

  it('@FR-ACA-003.9 "Cancelar" leaves the text as typed and does not reopen while the caret stays in the word', async () => {
    await type('Tengo una duda sobre #');
    await results([guia]);
    (Array.from(document.body.querySelectorAll('mob-mention-sheet button')).find((b) => b.textContent?.trim() === 'Cancelar') as HTMLButtonElement).click();
    await settle();
    await wait(350);
    await settle();
    expect(isOpen()).toBe(false);
    expect(field().value).toBe('Tengo una duda sobre #');
    expect(fixture.componentInstance.draft()).toBe('Tengo una duda sobre #');
    expect(document.activeElement).toBe(field());
    // Typing on in the same word keeps it shut; leaving the word and starting another opens it again.
    await type('Tengo una duda sobre #g');
    expect(isOpen()).toBe(false);
    await type('Tengo una duda sobre #g #');
    expect(isOpen()).toBe(true);
    await results([]);
  });

  it('@FR-ACA-003.9 closing from the backdrop or Cerrar leaves the text as typed', async () => {
    await type('Hola #');
    await results([guia]);
    (document.body.querySelector('mob-mention-sheet button[aria-label="Cerrar"]') as HTMLButtonElement).click();
    await settle();
    await wait(350);
    expect(isOpen()).toBe(false);
    expect(fixture.componentInstance.draft()).toBe('Hola #');
  });

  it('@FR-ACA-003.9 opens again after a pick, for the next "#"', async () => {
    await type('#');
    await results([guia]);
    (document.body.querySelector('mob-mention-sheet ui-option-row button') as HTMLButtonElement).click();
    await settle();
    await wait(350);
    await type('MAT7-12 y #');
    expect(isOpen()).toBe(true);
    await results([]);
  });

  it('@FR-ACA-003.9 offline there is no sheet', async () => {
    connectivity.markOffline();
    await settle();
    await type('Hola #');
    expect(sheet()).toBeNull();
    http.expectNone((r) => r.url === URL);
  });

  describe('the context goes to the API', () => {
    it.each([
      ['a direct conversation: the child', { studentId: 'ana' }, { studentId: 'ana', courseId: null, schoolId: null }],
      ['a channel: its course and school', { courseId: 'c9', schoolId: 's1' }, { studentId: null, courseId: 'c9', schoolId: 's1' }],
    ])('@FR-ACA-003.9 %s', async (_name, context, expected) => {
      fixture.componentInstance.mentions.set(context);
      await settle();
      await type('#');
      await wait(220);
      const req = http.expectOne((r) => r.url === URL);
      expect({
        studentId: req.request.params.get('studentId'),
        courseId: req.request.params.get('courseId'),
        schoolId: req.request.params.get('schoolId'),
      }).toEqual(expected);
      req.flush([]);
      await settle();
    });
  });
});
