import { TestBed } from '@angular/core/testing';
import { provideI18n } from '../core/i18n/i18n';
import { PaperQuestion, QuizPaper } from './quiz-paper';

const options = (...texts: string[]) => texts.map((text, i) => ({ key: `${text || 'empty'}-${i}`, text }));
const questions: PaperQuestion[] = [
  { key: 'a', number: 1, type: 'SINGLE_CHOICE', text: '<p>¿<strong>Cuál</strong>?</p>', points: 1, options: options('Uno', 'Dos') },
  { key: 'b', number: 2, type: 'MULTIPLE_CHOICE', text: '', points: 2.5, options: options('Par', '') },
  { key: 'c', number: 3, type: 'TRUE_FALSE', text: '<p>Sí</p>', points: null, options: options('TRUE', 'FALSE') },
  { key: 'd', number: 4, type: 'TEXT', text: '<p>Explica</p><script>x</script>', points: 1, options: [] },
];

describe('Quiz paper @FR-ACA-004.4', () => {
  const create = async () => {
    TestBed.configureTestingModule({ providers: [provideI18n()] });
    const fixture = TestBed.createComponent(QuizPaper);
    fixture.componentRef.setInput('questions', questions);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const groups = [...element.querySelectorAll('fieldset')];
    const inputs = (n: number) => [...groups[n].querySelectorAll<HTMLInputElement>('input')];
    return { fixture, element, groups, inputs };
  };

  it('names each group with its question, and each control', async () => {
    const { element, groups, inputs } = await create();
    const name = (group: Element) =>
      (group.getAttribute('aria-labelledby') ?? '')
        .split(' ')
        .map((id) => element.querySelector(`[id="${id}"]`)?.textContent?.replace(/\s+/g, ' ').trim())
        .join(' ');

    expect(name(groups[0])).toBe('Pregunta 1 1 punto ¿Cuál?');
    expect(name(groups[1])).toBe('Pregunta 2 2.5 puntos Sin texto');
    expect(name(groups[2])).toBe('Pregunta 3 Sin puntos Sí');
    expect(inputs(0).map((i) => [i.type, i.labels?.[0].textContent?.trim()])).toEqual([
      ['radio', 'Uno'],
      ['radio', 'Dos'],
    ]);
    expect(inputs(1).map((i) => [i.type, i.labels?.[0].textContent?.trim()])).toEqual([
      ['checkbox', 'Par'],
      ['checkbox', 'Opción vacía'],
    ]);
    expect(inputs(2).map((i) => i.labels?.[0].textContent?.trim())).toEqual(['Verdadero', 'Falso']);
    expect(groups[1].textContent).toContain('Puedes elegir varias');
    expect(groups[0].textContent).not.toContain('Puedes elegir varias');
    expect(groups[3].querySelector('textarea')?.getAttribute('aria-label')).toBe('Tu respuesta a la pregunta 4');
    expect(element.querySelector('script')).toBeNull();
  });

  it('starts blank, and edits the answers by option key and written text', async () => {
    const { fixture, groups, inputs } = await create();
    const all = [...inputs(0), ...inputs(1), ...inputs(2)];
    expect(all.some((i) => i.checked)).toBe(false);
    // Native controls, so the keyboard reaches and changes them.
    expect(all.every((i) => i.tabIndex >= 0)).toBe(true);
    expect(new Set(inputs(0).map((i) => i.name)).size).toBe(1);

    inputs(0)[0].click();
    inputs(0)[1].click();
    inputs(1)[0].click();
    inputs(1)[1].click();
    inputs(1)[0].click();
    const written = groups[3].querySelector('textarea') as HTMLTextAreaElement;
    written.value = 'Porque sí';
    written.dispatchEvent(new Event('input'));
    await fixture.whenStable();

    expect(fixture.componentInstance.answers()).toEqual({
      a: { chosen: ['Dos-1'], written: '' },
      b: { chosen: ['empty-1'], written: '' },
      d: { chosen: [], written: 'Porque sí' },
    });
  });
});
