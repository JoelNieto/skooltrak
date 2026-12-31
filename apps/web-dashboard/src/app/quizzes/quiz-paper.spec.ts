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

describe('Quiz paper, one question at a time @FR-ACA-004.23 @FR-ACA-004.10', () => {
  const create = async (inputs: Record<string, unknown> = { oneAtATime: true }) => {
    TestBed.configureTestingModule({ providers: [provideI18n()] });
    const fixture = TestBed.createComponent(QuizPaper);
    fixture.componentRef.setInput('questions', questions);
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const shown = () => [...element.querySelectorAll('[data-testid="paper-question"]')];
    const jumps = () => [...element.querySelectorAll<HTMLButtonElement>('[data-testid="paper-strip"] button')];
    const button = (text: string) =>
      [...element.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent?.trim() === text);
    const click = async (target: HTMLElement | undefined) => {
      target?.click();
      await fixture.whenStable();
    };
    return { fixture, element, shown, jumps, button, click };
  };

  it('shows one question with its place, and goes back, forward and to any', async () => {
    const { element, shown, jumps, button, click, fixture } = await create();
    document.body.appendChild(element);
    expect(shown()).toHaveLength(1);
    expect(shown()[0].textContent).toContain('Pregunta 1 de 4');
    expect(button('Anterior')?.disabled).toBe(true);
    expect(jumps().map((b) => b.getAttribute('aria-current'))).toEqual(['step', null, null, null]);

    await click(button('Siguiente'));
    expect(shown()[0].textContent).toContain('Pregunta 2 de 4');
    expect(document.activeElement).toBe(shown()[0]);
    await click(jumps()[3]);
    expect(shown()[0].textContent).toContain('Pregunta 4 de 4');
    expect(button('Siguiente')?.disabled).toBe(true);
    expect(fixture.componentInstance.current()).toBe('d');
    await click(button('Anterior'));
    expect(shown()[0].textContent).toContain('Pregunta 3 de 4');
    element.remove();
  });

  it('says of each number whether it has an answer, not by colour alone', async () => {
    const { shown, jumps, click } = await create();
    await click(shown()[0].querySelectorAll('input')[0]);

    expect(jumps().map((b) => b.getAttribute('aria-label'))).toEqual([
      'Pregunta 1, respondida',
      'Pregunta 2, sin responder',
      'Pregunta 3, sin responder',
      'Pregunta 4, sin responder',
    ]);
    expect(jumps().map((b) => !!b.querySelector('ui-icon'))).toEqual([true, false, false, false]);
  });

  it('clears a single choice, telling of each change', async () => {
    const { fixture, shown, button, click } = await create({});
    const edits: unknown[] = [];
    fixture.componentInstance.edited.subscribe((edit) => edits.push(edit));
    expect(button('Borrar respuesta')).toBeUndefined();

    await click(shown()[0].querySelectorAll('input')[1]);
    await click(button('Borrar respuesta'));
    expect(fixture.componentInstance.answers()['a']).toEqual({ chosen: [], written: '' });
    expect(shown()[0].querySelector('input:checked')).toBeNull();

    // Several can be unticked one by one.
    await click(shown()[1].querySelectorAll('input')[0]);
    expect(shown()[1].textContent).not.toContain('Borrar respuesta');
    expect(edits).toEqual([
      { key: 'a', typed: false },
      { key: 'a', typed: false },
      { key: 'b', typed: false },
    ]);
  });

  it('limits a written answer, saying so near the limit, and tells when it is left', async () => {
    const { fixture, shown } = await create({});
    const left: string[] = [];
    fixture.componentInstance.left.subscribe((key) => left.push(key));
    const field = shown()[3].querySelector('textarea') as HTMLTextAreaElement;
    expect(field.maxLength).toBe(10_000);
    expect(shown()[3].textContent).not.toContain('caracteres');

    field.value = 'a'.repeat(9_900);
    field.dispatchEvent(new Event('input'));
    field.dispatchEvent(new Event('blur'));
    await fixture.whenStable();
    expect(shown()[3].textContent).toContain('Te quedan 100 caracteres');
    expect(left).toEqual(['d']);
  });

  it('marks the unanswered ones and takes no answers when told to', async () => {
    const { element } = await create({ markUnanswered: true, disabled: true });
    expect(element.querySelectorAll('[data-testid="paper-unanswered"]')).toHaveLength(4);
    expect([...element.querySelectorAll('fieldset')].every((group) => group.disabled)).toBe(true);
  });
});
