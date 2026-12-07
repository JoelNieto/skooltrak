import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { form, FormField } from '@angular/forms/signals';
import { FormsModule } from '@angular/forms';
import { MentionOption, MentionSource } from './mention-option';
import { findMention, MentionTrigger } from './mention-trigger';

const OPTIONS: MentionOption[] = [
  { id: 'a', insertText: 'MAT7-12', label: 'MAT7-12', description: 'Guía 4: fracciones', meta: 'Matemáticas 7°' },
  { id: 'b', insertText: 'MAT7-13', label: 'MAT7-13', description: 'Taller 5', meta: 'Matemáticas 7°' },
];

function fakeSource(options: MentionOption[] = OPTIONS) {
  const opts = signal<readonly MentionOption[]>(options);
  const loading = signal(false);
  const searches: (string | null)[] = [];
  const source: MentionSource = {
    options: opts,
    loading,
    search: (q) => searches.push(q),
    hint: 'Escribe # para mencionar',
    emptyText: 'Sin coincidencias',
  };
  return { source, opts, loading, searches };
}

describe('findMention (when the list opens)', () => {
  it('opens on # at the start and after whitespace, line breaks and opening punctuation', () => {
    for (const text of ['#gu', 'Hola #gu', 'Hola\n#gu', 'Hola\t#gu', '(#gu', '¿#gu', '¡#gu', '"#gu']) {
      expect(findMention(text, text.length)).toEqual({ start: text.length - 3, end: text.length, query: 'gu' });
    }
  });

  it('opens on a bare # with an empty query', () => {
    expect(findMention('Recuerden #', 11)).toEqual({ start: 10, end: 11, query: '' });
  });

  it('does not open for a # inside a word, or one after punctuation that is not an opener', () => {
    expect(findMention('C#', 2)).toBeNull();
    expect(findMention('a#gu', 4)).toBeNull();
    expect(findMention('##gu', 4)).toBeNull();
    expect(findMention('uno.#gu', 7)).toBeNull();
  });

  it('keeps the query across accented letters, digits and dashes', () => {
    expect(findMention('#guía-4', 7)?.query).toBe('guía-4');
    expect(findMention('#mat7-1', 7)?.query).toBe('mat7-1');
  });

  it('closes once the caret leaves the word', () => {
    expect(findMention('#gu ', 4)).toBeNull();
    expect(findMention('#gu\n', 4)).toBeNull();
    expect(findMention('#gu, ok', 7)).toBeNull();
  });

  it('is open while the caret is inside the word, and covers the whole word', () => {
    expect(findMention('ver #guia ahora', 7)).toEqual({ start: 4, end: 9, query: 'gu' });
  });
});

@Component({
  imports: [MentionTrigger, FormsModule, FormField],
  template: `
    <textarea id="model" [uiMentionTrigger]="source()" [(ngModel)]="modelText" name="m"></textarea>
    <textarea id="signal" [uiMentionTrigger]="source()" [value]="plain()" (input)="onInput($event)"></textarea>
    <textarea id="forms" [uiMentionTrigger]="source()" [formField]="f.text"></textarea>
    <input id="input" [uiMentionTrigger]="source()" [value]="plain()" (input)="onInput($event)" />
    <textarea id="off" [uiMentionTrigger]="null"></textarea>
  `,
})
class Host {
  readonly source = signal<MentionSource | null>(null);
  modelText = '';
  readonly plain = signal('');
  readonly model = signal({ text: '' });
  readonly f = form(this.model);
  onInput(event: Event) {
    this.plain.set((event.target as HTMLTextAreaElement).value);
  }
}

async function setup(options?: MentionOption[]) {
  TestBed.configureTestingModule({ imports: [Host] });
  const fixture = TestBed.createComponent(Host);
  const fake = fakeSource(options);
  fixture.componentInstance.source.set(fake.source);
  fixture.detectChanges();
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  const settle = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const box = (id: string) => root.querySelector<HTMLTextAreaElement>(`#${id}`) as HTMLTextAreaElement;
  /** Types like a user: sets the value and caret, fires `input`. */
  const type = async (el: HTMLTextAreaElement, text: string, caret = text.length) => {
    el.focus();
    el.value = text;
    el.setSelectionRange(caret, caret);
    el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText' }));
    await settle();
  };
  const press = async (el: HTMLElement, key: string, init: KeyboardEventInit = {}) => {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
    el.dispatchEvent(event);
    await settle();
    return event;
  };
  const popup = () => document.querySelector<HTMLElement>('ui-mention-list');
  const rows = () => Array.from(document.querySelectorAll<HTMLElement>('ui-mention-list [role=option]'));
  return { fixture, fake, box, type, press, popup, rows, settle, host: fixture.componentInstance };
}

describe('uiMentionTrigger', () => {
  afterEach(() => document.querySelectorAll('.cdk-overlay-container, ui-mention-list').forEach((el) => el.remove()));

  it('opens a listbox on # and tells the source the query', async () => {
    const { box, type, popup, rows, fake } = await setup();
    const el = box('model');
    expect(popup()).toBeNull();
    await type(el, 'Recuerden #');
    expect(popup()).not.toBeNull();
    expect(rows().map((r) => r.getAttribute('aria-label'))).toEqual([
      'MAT7-12, Guía 4: fracciones, Matemáticas 7°',
      'MAT7-13, Taller 5, Matemáticas 7°',
    ]);
    await type(el, 'Recuerden #gu');
    expect(fake.searches).toEqual(['', 'gu']);
  });

  it('does not open inside a word (C#) or when disabled', async () => {
    const { box, type, popup } = await setup();
    await type(box('model'), 'C#');
    expect(popup()).toBeNull();
    await type(box('off'), '#gu');
    expect(popup()).toBeNull();
  });

  it('has the combobox attributes while open and none of the popup ones while closed', async () => {
    const { box, type, press, popup, rows } = await setup();
    const el = box('model');
    expect(el.getAttribute('aria-autocomplete')).toBe('list');
    expect(el.getAttribute('aria-expanded')).toBeNull();
    expect(el.getAttribute('role')).toBeNull();
    await type(el, '#');
    expect(el.getAttribute('role')).toBe('combobox');
    expect(el.getAttribute('aria-expanded')).toBe('true');
    const listbox = popup()?.querySelector('[role=listbox]') as HTMLElement;
    expect(el.getAttribute('aria-controls')).toBe(listbox.id);
    expect(el.getAttribute('aria-activedescendant')).toBeNull();
    await press(el, 'ArrowDown');
    expect(el.getAttribute('aria-activedescendant')).toBe(rows()[0].id);
    expect(rows()[0].getAttribute('aria-selected')).toBe('true');
    await press(el, 'ArrowDown');
    expect(el.getAttribute('aria-activedescendant')).toBe(rows()[1].id);
    await press(el, 'Escape');
    expect(el.getAttribute('aria-expanded')).toBeNull();
    expect(el.getAttribute('aria-activedescendant')).toBeNull();
  });

  it('moves with the arrow keys, wrapping, and picks with Enter: replaces #query with the key and a space', async () => {
    const { box, type, press, popup, host } = await setup();
    const el = box('model');
    await type(el, 'Ver #gu para mañana', 7);
    await press(el, 'ArrowDown');
    await press(el, 'ArrowDown');
    await press(el, 'ArrowUp');
    const enter = await press(el, 'Enter');
    expect(enter.defaultPrevented).toBe(true);
    expect(el.value).toBe('Ver MAT7-12  para mañana');
    expect(el.selectionStart).toBe('Ver MAT7-12 '.length);
    expect(popup()).toBeNull();
    // ngModel saw it.
    expect(host.modelText).toBe('Ver MAT7-12  para mañana');
  });

  it('picks with Tab, and wraps ArrowUp from nothing to the last row', async () => {
    const { box, type, press } = await setup();
    const el = box('model');
    await type(el, '#');
    await press(el, 'ArrowUp');
    const tab = await press(el, 'Tab');
    expect(tab.defaultPrevented).toBe(true);
    expect(el.value).toBe('MAT7-13 ');
    expect(el.selectionStart).toBe(8);
  });

  it('Enter and Tab keep their meaning while no row is highlighted', async () => {
    const { box, type, press, popup } = await setup();
    const el = box('model');
    await type(el, '#gu');
    expect((await press(el, 'Enter')).defaultPrevented).toBe(false);
    expect((await press(el, 'Tab')).defaultPrevented).toBe(false);
    expect(popup()).not.toBeNull();
    expect(el.value).toBe('#gu');
  });

  it('picks with the mouse', async () => {
    const { box, type, rows, settle } = await setup();
    const el = box('model');
    await type(el, 'Hola #');
    rows()[1].click();
    await settle();
    expect(el.value).toBe('Hola MAT7-13 ');
  });

  it('Esc closes the list and leaves the text as typed, until the caret leaves the word', async () => {
    const { box, type, press, popup } = await setup();
    const el = box('model');
    await type(el, '#guia');
    const esc = await press(el, 'Escape');
    expect(esc.defaultPrevented).toBe(true);
    expect(popup()).toBeNull();
    expect(el.value).toBe('#guia');
    await type(el, '#guias');
    expect(popup()).toBeNull();
    await type(el, '#guias ');
    await type(el, '#guias #');
    expect(popup()).not.toBeNull();
  });

  it('closes on a space or when the caret moves out of the word, and reopens when it comes back', async () => {
    const { box, type, popup, settle } = await setup();
    const el = box('model');
    await type(el, '#gu');
    expect(popup()).not.toBeNull();
    await type(el, '#gu ');
    expect(popup()).toBeNull();
    await type(el, '#gu x', 3);
    expect(popup()).not.toBeNull();
    el.setSelectionRange(5, 5);
    el.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowRight', bubbles: true }));
    await settle();
    expect(popup()).toBeNull();
  });

  it('closes on blur', async () => {
    const { box, type, popup, settle } = await setup();
    const el = box('model');
    await type(el, '#');
    el.dispatchEvent(new FocusEvent('blur'));
    await settle();
    expect(popup()).toBeNull();
  });

  it('shows skeleton rows while loading and the empty text when nothing matches; keys keep their meaning', async () => {
    const { box, type, press, popup, fake, settle } = await setup();
    const el = box('model');
    fake.loading.set(true);
    await type(el, '#gu');
    expect(popup()?.querySelectorAll('[uiSkeleton], .skeleton').length).toBeGreaterThan(0);
    expect(popup()?.querySelector('[role=option]')).toBeNull();
    expect((await press(el, 'ArrowDown')).defaultPrevented).toBe(false);
    fake.loading.set(false);
    fake.opts.set([]);
    await settle();
    expect(popup()?.textContent).toContain('Sin coincidencias');
    expect((await press(el, 'Enter')).defaultPrevented).toBe(false);
  });

  it('works with a plain signal and (input), an <input>, and signal forms', async () => {
    const { box, type, press, host } = await setup();
    const area = box('signal');
    await type(area, 'Hola #m');
    await press(area, 'ArrowDown');
    await press(area, 'Enter');
    expect(area.value).toBe('Hola MAT7-12 ');
    expect(host.plain()).toBe('Hola MAT7-12 ');

    const single = box('input');
    await type(single, '#m');
    await press(single, 'ArrowDown');
    await press(single, 'Enter');
    expect(single.value).toBe('MAT7-12 ');

    const signalForm = box('forms');
    await type(signalForm, 'Ver #');
    await press(signalForm, 'ArrowDown');
    await press(signalForm, 'ArrowDown');
    await press(signalForm, 'Enter');
    expect(signalForm.value).toBe('Ver MAT7-13 ');
    expect(host.model().text).toBe('Ver MAT7-13 ');
  });

  it('does nothing without a source', async () => {
    const { box, type, popup, host } = await setup();
    host.source.set(null);
    await type(box('model'), '#gu');
    expect(popup()).toBeNull();
    expect(box('model').getAttribute('aria-autocomplete')).toBeNull();
  });
});
