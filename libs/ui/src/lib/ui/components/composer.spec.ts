import { Component, signal, Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Editor } from '@tiptap/core';
import { Composer, COMPOSER_COARSE_POINTER, ComposerSubmit, normalizeLink } from './composer';
import { MentionOption, MentionSource } from './mention-option';

const OPTIONS: MentionOption[] = [
  { id: 'a', insertText: 'MAT7-12', label: 'MAT7-12', description: 'Guía 4: fracciones', meta: 'Matemáticas 7°' },
  { id: 'b', insertText: 'MAT7-13', label: 'MAT7-13', description: 'Taller 5', meta: 'Matemáticas 7°' },
];

function fakeSource() {
  const searches: (string | null)[] = [];
  const source: MentionSource = {
    options: signal(OPTIONS),
    loading: signal(false),
    search: (q) => searches.push(q),
    hint: 'Escribe # para mencionar una asignación',
  };
  return { source, searches };
}

@Component({
  imports: [Composer],
  template: `
    <lib-composer
      size="post"
      label="Mensaje"
      placeholder="Escribe un aviso para 6.° A…"
      initials="MG"
      [reach]="reach()"
      [mentions]="mentions()"
      [maxLength]="maxLength()"
      [busy]="busy()"
      [error]="error()"
      [disabled]="disabled()"
      [(value)]="value"
      [(confirm)]="confirm"
      (submitted)="sent.push($event)"
    >
      <span composerFooterExtra id="extra">Urgente</span>
    </lib-composer>
  `,
})
class Host {
  readonly value = signal('');
  readonly confirm = signal(false);
  readonly reach = signal<string | null>('Llega a 31 estudiantes y 54 acudientes');
  readonly mentions = signal<MentionSource | null>(null);
  readonly maxLength = signal(10_000);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly disabled = signal(false);
  readonly sent: ComposerSubmit[] = [];
}

@Component({
  imports: [Composer],
  template: `
    <lib-composer
      size="reply"
      label="Respuesta"
      placeholder="Escribe una respuesta…"
      [maxLength]="5000"
      [mentions]="mentions()"
      [audienceNote]="note()"
      [busy]="busy()"
      [error]="error()"
      [disabled]="disabled()"
      [(value)]="value"
      (submitted)="sent.push($event)"
    />
  `,
})
class ReplyHost {
  readonly value = signal('');
  readonly note = signal<string | null>('Tu respuesta solo la ven los docentes del canal');
  readonly mentions = signal<MentionSource | null>(null);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  readonly disabled = signal(false);
  readonly sent: ComposerSubmit[] = [];
}

/** A paste of rich text, as the browser delivers it (jsdom has no ClipboardEvent). */
function paste(editor: Editor, html: string) {
  const event = new Event('paste', { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'clipboardData', {
    value: { types: ['text/html'], getData: (type: string) => (type === 'text/html' ? html : ''), files: [], items: [] },
  });
  editor.view.dom.dispatchEvent(event);
}

async function setup(cmp: Type<unknown> = Host, coarse = false) {
  TestBed.configureTestingModule({
    imports: [cmp],
    providers: [{ provide: COMPOSER_COARSE_POINTER, useValue: () => coarse }],
  });
  const fixture = TestBed.createComponent(cmp) as unknown as ComponentFixture<Host>;
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  const root = fixture.nativeElement as HTMLElement;
  const settle = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const composer = fixture.debugElement.children[0].componentInstance as Composer;
  const editor = (composer as unknown as { editor: () => Editor }).editor();
  const q = <T extends HTMLElement>(s: string) => root.querySelector<T>(s);
  const button = (name: string) =>
    Array.from(root.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => (b.getAttribute('aria-label') ?? b.textContent ?? '').trim() === name,
    ) as HTMLButtonElement;
  const focus = async () => {
    editor.commands.focus();
    editor.view.dom.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    await settle();
  };
  const key = async (key: string, init: KeyboardEventInit = {}, el: HTMLElement = editor.view.dom) => {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
    el.dispatchEvent(event);
    await settle();
    return event;
  };
  return { fixture, host: fixture.componentInstance, composer, editor, root, q, button, focus, key, settle };
}

describe('lib-composer (post)', () => {
  afterEach(() => document.querySelectorAll('.cdk-overlay-container, ui-mention-list').forEach((el) => el.remove()));

  describe('at rest and expanded @FR-COM-005.3', () => {
    it('is one line: initials and the placeholder, a labelled multiline textbox, no toolbar or footer', async () => {
      const { root, q, editor } = await setup();
      expect(root.textContent).toContain('MG');
      const box = q('[role=textbox]') as HTMLElement;
      expect(box).toBe(editor.view.dom);
      expect(box.getAttribute('aria-label')).toBe('Mensaje');
      expect(box.getAttribute('aria-multiline')).toBe('true');
      expect(box.getAttribute('spellcheck')).toBe('true');
      expect(box.getAttribute('lang')).toBeTruthy();
      expect(q('p.is-editor-empty')?.getAttribute('data-placeholder')).toBe('Escribe un aviso para 6.° A…');
      expect(q('[role=toolbar]')).toBeNull();
      expect(q('.lib-composer-footer')).toBeNull();
    });

    it('expands on focus and stays expanded while it holds a draft', async () => {
      const { q, focus, editor, settle, button } = await setup();
      await focus();
      expect(q('[role=toolbar]')).not.toBeNull();
      expect(button('Publicar')).toBeTruthy();
      editor.view.dom.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: null }));
      await settle();
      expect(q('[role=toolbar]')).toBeNull();

      await focus();
      editor.commands.insertContent('Hola');
      await settle();
      editor.view.dom.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: null }));
      await settle();
      expect(q('[role=toolbar]')).not.toBeNull();
    });
  });

  describe('toolbar @FR-COM-005.4', () => {
    it('has the three groups with their names and no Asignación without a source', async () => {
      const { q, focus } = await setup();
      await focus();
      const bar = q('[role=toolbar]') as HTMLElement;
      expect(bar.getAttribute('aria-label')).toBeTruthy();
      const names = Array.from(bar.querySelectorAll('button')).map((b) => b.getAttribute('aria-label'));
      expect(names).toEqual(['Negrita', 'Cursiva', 'Lista', 'Lista numerada', 'Enlace']);
      expect(bar.querySelectorAll('[role=separator]')).toHaveLength(1);
    });

    it('adds Asignación when there is a MentionSource', async () => {
      const { host, q, focus, settle } = await setup();
      host.mentions.set(fakeSource().source);
      await focus();
      await settle();
      const names = Array.from(q('[role=toolbar]')!.querySelectorAll('button')).map((b) => b.getAttribute('aria-label'));
      expect(names).toEqual(['Negrita', 'Cursiva', 'Lista', 'Lista numerada', 'Enlace', 'Asignación']);
    });

    it('shows aria-pressed for the format at the caret', async () => {
      const { editor, button, focus, settle } = await setup();
      await focus();
      expect(button('Negrita').getAttribute('aria-pressed')).toBe('false');
      editor.chain().insertContent('Gira').selectAll().toggleBold().setTextSelection(3).run();
      await settle();
      expect(button('Negrita').getAttribute('aria-pressed')).toBe('true');
      expect(button('Cursiva').getAttribute('aria-pressed')).toBe('false');
      editor.chain().setTextSelection(1).toggleBulletList().run();
      await settle();
      expect(button('Lista').getAttribute('aria-pressed')).toBe('true');
      expect(button('Lista numerada').getAttribute('aria-pressed')).toBe('false');
    });

    it('applies a format when its button is pressed', async () => {
      const { editor, button, focus, host, settle } = await setup();
      await focus();
      editor.commands.insertContent('Gira');
      editor.commands.selectAll();
      button('Negrita').click();
      await settle();
      expect(host.value()).toBe('**Gira**');
    });

    it('moves with the arrow keys, one tab stop, Home and End', async () => {
      const { q, focus, key } = await setup();
      await focus();
      const buttons = Array.from(q('[role=toolbar]')!.querySelectorAll<HTMLButtonElement>('button'));
      expect(buttons.filter((b) => b.tabIndex === 0)).toEqual([buttons[0]]);
      buttons[0].focus();
      await key('ArrowRight', {}, buttons[0]);
      expect(document.activeElement).toBe(buttons[1]);
      expect(buttons.filter((b) => b.tabIndex === 0)).toEqual([buttons[1]]);
      await key('End', {}, buttons[1]);
      expect(document.activeElement).toBe(buttons[buttons.length - 1]);
      await key('ArrowRight', {}, buttons[buttons.length - 1]);
      expect(document.activeElement).toBe(buttons[0]);
      await key('ArrowLeft', {}, buttons[0]);
      expect(document.activeElement).toBe(buttons[buttons.length - 1]);
      await key('Home', {}, buttons[buttons.length - 1]);
      expect(document.activeElement).toBe(buttons[0]);
    });

    it('does not steal the editor focus on a pointer press', async () => {
      const { button, focus } = await setup();
      await focus();
      const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
      button('Negrita').dispatchEvent(down);
      expect(down.defaultPrevented).toBe(true);
    });
  });

  describe('shortcuts and the stored text @BR-COM-005.3', () => {
    it('Ctrl+B and Ctrl+I toggle the formats', async () => {
      const { editor, key, host, focus } = await setup();
      await focus();
      editor.commands.insertContent('Gira');
      editor.commands.selectAll();
      await key('b', { ctrlKey: true });
      expect(host.value()).toBe('**Gira**');
      await key('i', { ctrlKey: true });
      expect(host.value()).toBe('***Gira***');
      await key('b', { ctrlKey: true });
      expect(host.value()).toBe('*Gira*');
    });

    it('stores the slice example as "**Gira**\\n- uno\\n- dos"', async () => {
      const { editor, host, focus, settle } = await setup();
      await focus();
      editor
        .chain()
        .insertContent({ type: 'paragraph', content: [{ type: 'text', text: 'Gira', marks: [{ type: 'bold' }] }] })
        .insertContent({
          type: 'bulletList',
          content: ['uno', 'dos'].map((t) => ({
            type: 'listItem',
            content: [{ type: 'paragraph', content: [{ type: 'text', text: t }] }],
          })),
        })
        .run();
      await settle();
      expect(host.value()).toBe('**Gira**\n- uno\n- dos');
    });

    it('keeps lists one level deep: Tab does not sink an item', async () => {
      const { editor, key, focus } = await setup();
      await focus();
      editor.chain().toggleBulletList().insertContent('uno').run();
      const event = await key('Tab');
      expect(event.defaultPrevented).toBe(false);
      expect(JSON.stringify(editor.getJSON())).not.toContain('"bulletList","content":[{"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"uno"}]},{"type":"bulletList"');
    });

    it('reduces pasted HTML to text, bold, italic, lists and links', async () => {
      const { editor, host, focus, settle } = await setup();
      await focus();
      paste(editor, '<h1>Título</h1><table><tr><td>celda</td></tr></table>' +
          '<p><span style="color:red;font-size:30px">rojo</span> <strong>negro</strong> <em>cursivo</em> ' +
          '<u>sub</u> <s>tachado</s> <code>cod</code> <a href="https://colegio.edu/g">guía</a> <a href="javascript:alert(1)">mala</a></p>' +
          '<ul><li>uno<ul><li>anidado</li></ul></li></ul><blockquote>cita</blockquote><img src="x.png" alt="foto">');
      await settle();
      const nodes = new Set<string>();
      const marks = new Set<string>();
      const walk = (n: { type?: string; marks?: { type: string }[]; content?: unknown[] }) => {
        if (n.type) nodes.add(n.type);
        n.marks?.forEach((m) => marks.add(m.type));
        (n.content as (typeof n)[] | undefined)?.forEach(walk);
      };
      walk(editor.getJSON());
      expect([...nodes].every((t) => ['doc', 'paragraph', 'text', 'hardBreak', 'bulletList', 'orderedList', 'listItem'].includes(t))).toBe(true);
      expect([...marks].every((m) => ['bold', 'italic', 'link'].includes(m))).toBe(true);
      const text = host.value();
      expect(text).toContain('Título');
      expect(text).toContain('celda');
      expect(text).toContain('rojo');
      expect(text).toContain('**negro**');
      expect(text).toContain('*cursivo*');
      expect(text).toContain('[guía](https://colegio.edu/g)');
      expect(text).not.toContain('javascript');
      expect(text).toContain('- uno');
      expect(text).toContain('anidado');
      expect(text).toContain('cita');
      expect(text).not.toContain('<');
    });
  });

  describe('value', () => {
    it('loads a draft set from outside and clears with the empty string', async () => {
      const { host, editor, settle, q } = await setup();
      host.value.set('**Gira**\n- uno\n- dos');
      await settle();
      expect(editor.getText()).toContain('Gira');
      expect(q('strong')?.textContent).toBe('Gira');
      expect(q('ul')?.querySelectorAll('li')).toHaveLength(2);
      host.value.set('');
      await settle();
      expect(editor.isEmpty).toBe(true);
      expect(q('strong')).toBeNull();
    });

    it('does not rewrite what the editor itself just wrote', async () => {
      const { host, editor, focus, settle } = await setup();
      await focus();
      editor.commands.insertContent('a *b* c');
      await settle();
      expect(host.value()).toBe('a \\*b\\* c');
      expect(editor.getText()).toBe('a *b* c');
    });
  });

  describe('preview @FR-COM-005.5', () => {
    it('shows the draft as readers see it and goes back to editing', async () => {
      const { host, q, focus, settle, button } = await setup();
      await focus();
      host.value.set('**Gira**\n- uno\n- dos');
      await settle();
      const toggle = button('Vista previa');
      expect(toggle.getAttribute('aria-pressed')).toBe('false');
      toggle.click();
      await settle();
      expect(toggle.getAttribute('aria-pressed')).toBe('true');
      const preview = q('lib-message-text') as HTMLElement;
      expect(preview.querySelector('strong')?.textContent).toBe('Gira');
      expect(preview.querySelectorAll('ul li')).toHaveLength(2);
      expect((q('.lib-composer-editor') as HTMLElement).hidden).toBe(true);
      toggle.click();
      await settle();
      expect(q('lib-message-text')).toBeNull();
      expect((q('.lib-composer-editor') as HTMLElement).hidden).toBe(false);
      expect(host.value()).toBe('**Gira**\n- uno\n- dos');
    });
  });

  describe('footer @FR-COM-005.6 @BR-COM-005.4', () => {
    it('reads switch, reach, shortcut hint, the slot and Publicar, in that order', async () => {
      const { q, focus } = await setup();
      await focus();
      const footer = q('.lib-composer-footer') as HTMLElement;
      const order = [
        footer.querySelector('ui-choice label')?.textContent?.trim(),
        footer.querySelector('.lib-composer-reach')?.textContent?.trim(),
        footer.querySelector('.lib-composer-shortcut')?.textContent?.trim(),
        footer.querySelector('#extra')?.textContent?.trim(),
        footer.querySelector('button')?.textContent?.trim(),
      ];
      expect(order).toEqual([
        'Pedir confirmación de lectura',
        'Llega a 31 estudiantes y 54 acudientes',
        expect.stringMatching(/^(Ctrl|⌘) \+ Enter$/),
        'Urgente',
        'Publicar',
      ]);
      expect(footer.querySelector('input[type=checkbox].toggle')).not.toBeNull();
    });

    it('leaves the reach out when there is none', async () => {
      const { host, q, focus, settle } = await setup();
      host.reach.set(null);
      await focus();
      await settle();
      expect(q('.lib-composer-reach')).toBeNull();
    });

    it('turns the switch into confirm', async () => {
      const { host, q, focus, settle } = await setup();
      await focus();
      const toggle = q<HTMLInputElement>('input[type=checkbox]') as HTMLInputElement;
      toggle.click();
      await settle();
      expect(host.confirm()).toBe(true);
    });

    it('disables Publicar when empty, busy or disabled', async () => {
      const { host, button, focus, editor, settle } = await setup();
      await focus();
      expect(button('Publicar').disabled).toBe(true);
      editor.commands.insertContent('Hola');
      await settle();
      expect(button('Publicar').disabled).toBe(false);
      host.busy.set(true);
      await settle();
      expect(button('Publicar').disabled).toBe(true);
      expect(button('Publicar').getAttribute('aria-busy')).toBe('true');
      host.busy.set(false);
      host.disabled.set(true);
      await settle();
      expect(button('Publicar').disabled).toBe(true);
      expect(editor.isEditable).toBe(false);
    });

    it('Ctrl+Enter publishes the body and the switch; the composer keeps its draft @FR-COM-005.7', async () => {
      const { host, editor, key, focus, settle, q } = await setup();
      await focus();
      editor.commands.insertContent('Hola  ');
      q<HTMLInputElement>('input[type=checkbox]')!.click();
      await settle();
      const event = await key('Enter', { ctrlKey: true });
      expect(event.defaultPrevented).toBe(true);
      expect(host.sent).toEqual([{ body: 'Hola', requiresConfirmation: true }]);
      expect(host.value()).toBe('Hola  ');
      expect(host.confirm()).toBe(true);
      expect(editor.getText()).toContain('Hola');
    });

    it('⌘+Enter publishes too, and Publicar does the same', async () => {
      const { host, editor, key, focus, button, settle } = await setup();
      await focus();
      editor.commands.insertContent('Hola');
      await settle();
      await key('Enter', { metaKey: true });
      button('Publicar').click();
      expect(host.sent).toHaveLength(2);
    });

    it('does not publish an empty draft with the shortcut', async () => {
      const { host, key, focus } = await setup();
      await focus();
      await key('Enter', { ctrlKey: true });
      expect(host.sent).toEqual([]);
    });

    it('is emptied only when the parent clears it', async () => {
      const { host, editor, key, focus, settle } = await setup();
      await focus();
      editor.commands.insertContent('Hola');
      await key('Enter', { ctrlKey: true });
      expect(editor.isEmpty).toBe(false);
      host.value.set('');
      host.confirm.set(false);
      await settle();
      expect(editor.isEmpty).toBe(true);
    });
  });

  describe('failure @FR-COM-005.7', () => {
    it('shows the error above the footer and keeps the draft and the switch', async () => {
      const { host, editor, q, focus, settle } = await setup();
      await focus();
      editor.commands.insertContent('Hola');
      q<HTMLInputElement>('input[type=checkbox]')!.click();
      host.error.set('No se pudo publicar. Inténtalo de nuevo.');
      await settle();
      const alert = q('[role=alert]') as HTMLElement;
      expect(alert.textContent).toContain('No se pudo publicar. Inténtalo de nuevo.');
      expect(alert.nextElementSibling?.classList.contains('lib-composer-footer')).toBe(true);
      expect(host.value()).toBe('Hola');
      expect(host.confirm()).toBe(true);
    });
  });

  describe('length @BR-COM-005.3', () => {
    it('counts the stored text, warns near the limit and blocks publishing over it', async () => {
      const { host, editor, q, focus, settle, button, key } = await setup();
      host.maxLength.set(20);
      await focus();
      editor.commands.insertContent('x'.repeat(10));
      await settle();
      expect(q('.lib-composer-over')).toBeNull();
      expect(q('[role=status]')).toBeNull();

      editor.commands.insertContent('y'.repeat(9));
      await settle();
      expect(q('[role=status]')?.textContent).toContain('19 / 20');
      expect(button('Publicar').disabled).toBe(false);

      editor.commands.insertContent('zzz');
      await settle();
      expect(q('.lib-composer-over')?.textContent).toContain('22 / 20');
      expect(q('.lib-composer-over')?.textContent).toContain('Quita 2 caracteres');
      expect(button('Publicar').disabled).toBe(true);
      await key('Enter', { ctrlKey: true });
      expect(host.sent).toEqual([]);
    });
  });

  describe('links @FR-COM-005.4', () => {
    it('normalizes what is typed and rejects what is not safe', () => {
      expect(normalizeLink('https://colegio.edu/a')).toBe('https://colegio.edu/a');
      expect(normalizeLink(' www.colegio.edu ')).toBe('https://www.colegio.edu');
      expect(normalizeLink('ana@colegio.edu')).toBe('mailto:ana@colegio.edu');
      expect(normalizeLink('mailto:ana@colegio.edu')).toBe('mailto:ana@colegio.edu');
      for (const bad of ['javascript:alert(1)', 'data:text/html,x', 'ftp://x.edu', '', 'hola', '/relativo', 'https://']) {
        expect(normalizeLink(bad)).toBeNull();
      }
    });

    it('Ctrl+K opens an inline field that links the selection', async () => {
      const { editor, q, key, focus, settle, host } = await setup();
      await focus();
      editor.commands.insertContent('la guía');
      editor.commands.selectAll();
      const event = await key('k', { ctrlKey: true });
      expect(event.defaultPrevented).toBe(true);
      await settle();
      const field = q<HTMLInputElement>('.lib-composer-link input') as HTMLInputElement;
      expect(field.getAttribute('aria-label')).toBe('Dirección del enlace');
      field.value = 'colegio.edu/guia';
      field.dispatchEvent(new Event('input', { bubbles: true }));
      q<HTMLFormElement>('.lib-composer-link')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      await settle();
      expect(q('.lib-composer-link')).toBeNull();
      expect(host.value()).toBe('[la guía](https://colegio.edu/guia)');
    });

    it('rejects an unsafe address with a message and keeps the field open', async () => {
      const { editor, q, key, focus, settle, host } = await setup();
      await focus();
      editor.commands.insertContent('x');
      editor.commands.selectAll();
      await key('k', { ctrlKey: true });
      const field = q<HTMLInputElement>('.lib-composer-link input') as HTMLInputElement;
      field.value = 'javascript:alert(1)';
      field.dispatchEvent(new Event('input', { bubbles: true }));
      q<HTMLFormElement>('.lib-composer-link')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      await settle();
      expect(q('.lib-composer-link [role=alert]')?.textContent).toContain('https://');
      expect(field.getAttribute('aria-invalid')).toBe('true');
      expect(host.value()).toBe('x');
    });

    it('inserts the address as a link when nothing is selected, and removes a link', async () => {
      const { editor, q, button, focus, settle, host } = await setup();
      await focus();
      button('Enlace').click();
      await settle();
      const field = q<HTMLInputElement>('.lib-composer-link input') as HTMLInputElement;
      field.value = 'https://colegio.edu';
      field.dispatchEvent(new Event('input', { bubbles: true }));
      q<HTMLFormElement>('.lib-composer-link')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      await settle();
      expect(host.value()).toBe('https://colegio.edu');
      expect(editor.getHTML()).toContain('<a ');

      editor.commands.setTextSelection(5);
      await settle();
      expect(button('Enlace').getAttribute('aria-pressed')).toBe('true');
      button('Enlace').click();
      await settle();
      const remove = Array.from(q('.lib-composer-link')!.querySelectorAll('button')).find((b) => b.textContent?.includes('Quitar'));
      remove?.click();
      await settle();
      expect(editor.getHTML()).not.toContain('<a ');
      expect(host.value()).toBe('https://colegio.edu');
    });
  });

  describe('# suggestions @FR-COM-005.4', () => {
    const rows = () => Array.from(document.querySelectorAll<HTMLElement>('ui-mention-list [role=option]'));

    it('Asignación types # and opens the list, which follows the combobox contract', async () => {
      const { host, button, focus, settle, editor } = await setup();
      const fake = fakeSource();
      host.mentions.set(fake.source);
      await focus();
      await settle();
      expect(editor.view.dom.getAttribute('role')).toBe('textbox');
      expect(editor.view.dom.getAttribute('aria-autocomplete')).toBe('list');
      button('Asignación').click();
      await settle();
      expect(editor.getText()).toBe('#');
      expect(rows()).toHaveLength(2);
      expect(fake.searches).toEqual(['']);
      const dom = editor.view.dom;
      expect(dom.getAttribute('role')).toBe('combobox');
      expect(dom.getAttribute('aria-expanded')).toBe('true');
      expect(dom.getAttribute('aria-controls')).toBe(document.querySelector('ui-mention-list [role=listbox]')?.id);
    });

    it('shows the source hint, picks with the keyboard and inserts the key as text', async () => {
      const { host, root, focus, settle, editor, key } = await setup();
      const fake = fakeSource();
      host.mentions.set(fake.source);
      await focus();
      expect(root.textContent).toContain('Escribe # para mencionar una asignación');
      editor.commands.insertContent('Para el viernes #mat');
      await settle();
      expect(fake.searches.at(-1)).toBe('mat');
      await key('ArrowDown');
      await key('ArrowDown');
      expect(editor.view.dom.getAttribute('aria-activedescendant')).toBe(rows()[1].id);
      await key('Enter');
      expect(editor.getText()).toBe('Para el viernes MAT7-13 ');
      expect(host.value()).toBe('Para el viernes MAT7-13 ');
      expect(document.querySelector('ui-mention-list')).toBeNull();
      expect(editor.view.dom.getAttribute('role')).toBe('textbox');
      expect(editor.view.dom.hasAttribute('aria-expanded')).toBe(false);
    });

    it('the arrow keys wait for the rows: they move nothing while the list loads, then highlight the first', async () => {
      const { host, focus, settle, editor, key } = await setup();
      const loading = signal(true);
      host.mentions.set({ ...fakeSource().source, loading });
      await focus();
      editor.commands.insertContent('#mat');
      await settle();
      await key('ArrowDown');
      expect(editor.view.dom.hasAttribute('aria-activedescendant')).toBe(false);
      loading.set(false);
      await settle();
      await key('ArrowDown');
      expect(editor.view.dom.getAttribute('aria-activedescendant')).toBe(rows()[0].id);
    });

    it('Esc closes the list and leaves #mat as typed; # inside a word never opens it', async () => {
      const { host, focus, settle, editor, key } = await setup();
      host.mentions.set(fakeSource().source);
      await focus();
      editor.commands.insertContent('#mat');
      await settle();
      expect(rows()).toHaveLength(2);
      await key('Escape');
      expect(document.querySelector('ui-mention-list')).toBeNull();
      expect(editor.getText()).toBe('#mat');
      editor.commands.insertContent('x');
      await settle();
      expect(document.querySelector('ui-mention-list')).toBeNull();

      editor.commands.clearContent();
      editor.commands.insertContent('C#');
      await settle();
      expect(document.querySelector('ui-mention-list')).toBeNull();
    });

    it('does nothing without a source', async () => {
      const { focus, settle, editor } = await setup();
      await focus();
      editor.commands.insertContent('#mat');
      await settle();
      expect(document.querySelector('ui-mention-list')).toBeNull();
    });
  });
});

describe('lib-composer (reply) @FR-COM-005.8', () => {
  afterEach(() => document.querySelectorAll('.cdk-overlay-container, ui-mention-list').forEach((el) => el.remove()));

  const setupReply = async (coarse = false) => {
    const t = await setup(ReplyHost, coarse);
    return { ...t, host: t.host as unknown as ReplyHost };
  };
  const type = async (t: Awaited<ReturnType<typeof setupReply>>, text: string) => {
    await t.focus();
    t.editor.commands.insertContent(text);
    await t.settle();
  };

  it('is one rounded box: Aa, the textbox and a round Enviar; no initials, footer or preview', async () => {
    const { root, q, button } = await setupReply();
    expect((q('[role=textbox]') as HTMLElement).getAttribute('aria-label')).toBe('Respuesta');
    expect(button('Formato').getAttribute('aria-pressed')).toBe('false');
    expect(button('Enviar').classList.contains('btn-circle')).toBe(true);
    expect(button('Enviar').querySelector('svg, ui-icon')).not.toBeNull();
    expect(q('.lib-composer-initials')).toBeNull();
    expect(q('.lib-composer-footer')).toBeNull();
    expect(button('Vista previa')).toBeUndefined();
    expect(q('[role=toolbar]')).toBeNull();
    expect(root.textContent).not.toContain('Publicar');
  });

  it('Aa toggles the same format toolbar above the box', async () => {
    const { q, button, settle } = await setupReply();
    button('Formato').click();
    await settle();
    expect(button('Formato').getAttribute('aria-pressed')).toBe('true');
    const toolbar = q('[role=toolbar]') as HTMLElement;
    expect(toolbar).not.toBeNull();
    expect(toolbar.compareDocumentPosition(q('.lib-composer-row') as HTMLElement) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    button('Formato').click();
    await settle();
    expect(q('[role=toolbar]')).toBeNull();
  });

  it('shows the audience note above the box', async () => {
    const { q } = await setupReply();
    expect(q('.lib-composer-audience')?.textContent).toContain('Tu respuesta solo la ven los docentes del canal');
  });

  it('Enter sends on desktop and Shift+Enter adds a line', async () => {
    const t = await setupReply();
    await type(t, 'Hola');
    const shift = await t.key('Enter', { shiftKey: true });
    expect(shift.defaultPrevented).toBe(true);
    expect(t.host.sent).toEqual([]);
    expect(t.editor.getText({ blockSeparator: '\n' })).toContain('\n');
    t.editor.commands.insertContent('mundo');
    await t.settle();
    const enter = await t.key('Enter');
    expect(enter.defaultPrevented).toBe(true);
    expect(t.host.sent).toEqual([{ body: 'Hola\nmundo', requiresConfirmation: false }]);
  });

  it('Enter on an empty box sends nothing', async () => {
    const t = await setupReply();
    await t.focus();
    await t.key('Enter');
    expect(t.host.sent).toEqual([]);
  });

  it('Shift+Enter splits a list item; Enter in a list still sends', async () => {
    const t = await setupReply();
    await t.focus();
    t.editor.chain().toggleBulletList().insertContent('uno').run();
    await t.key('Enter', { shiftKey: true });
    t.editor.commands.insertContent('dos');
    await t.settle();
    expect(t.host.value()).toBe('- uno\n- dos');
    expect(t.host.sent).toEqual([]);
    await t.key('Enter');
    expect(t.host.sent).toHaveLength(1);
  });

  it('Enter adds a line on touch devices and only Enviar sends', async () => {
    const t = await setupReply(true);
    await type(t, 'Hola');
    await t.key('Enter');
    expect(t.host.sent).toEqual([]);
    expect(t.editor.getJSON().content).toHaveLength(2);
    t.editor.commands.insertContent('mundo');
    await t.settle();
    t.button('Enviar').click();
    await t.settle();
    expect(t.host.sent).toHaveLength(1);
    expect(t.host.sent[0].body).toContain('Hola');
    expect(t.host.sent[0].body).toContain('mundo');
  });

  it('Ctrl/⌘+Enter sends on touch too', async () => {
    const t = await setupReply(true);
    await type(t, 'Hola');
    await t.key('Enter', { ctrlKey: true });
    expect(t.host.sent).toEqual([{ body: 'Hola', requiresConfirmation: false }]);
  });

  it('Enviar is disabled while empty, busy or disabled, and shows loading while busy', async () => {
    const t = await setupReply();
    expect(t.button('Enviar').disabled).toBe(true);
    await type(t, 'Hola');
    expect(t.button('Enviar').disabled).toBe(false);
    t.host.busy.set(true);
    await t.settle();
    expect(t.button('Enviar').disabled).toBe(true);
    expect(t.button('Enviar').getAttribute('aria-busy')).toBe('true');
    await t.key('Enter');
    expect(t.host.sent).toEqual([]);
  });

  it('keeps the draft and shows the error until the parent clears the value', async () => {
    const t = await setupReply();
    await type(t, 'Hola');
    await t.key('Enter');
    expect(t.host.sent).toHaveLength(1);
    expect(t.host.value()).toBe('Hola');
    t.host.error.set('No se pudo enviar.');
    await t.settle();
    expect((t.q('[role=alert]') as HTMLElement).textContent).toContain('No se pudo enviar.');
    expect(t.editor.getText()).toBe('Hola');
    t.host.value.set('');
    await t.settle();
    expect(t.editor.getText()).toBe('');
  });

  it('counts replies against the limit the parent passes', async () => {
    const t = await setupReply();
    await type(t, 'x'.repeat(5001));
    expect(t.q('.lib-composer-over')?.textContent).toContain('Quita 1 carácter para enviar');
    expect(t.button('Enviar').disabled).toBe(true);
  });

  it('Enter picks the active # suggestion instead of sending', async () => {
    const t = await setupReply();
    const { source } = fakeSource();
    t.host.mentions.set(source);
    await t.settle();
    await type(t, 'Mira #mat');
    await t.key('ArrowDown');
    await t.key('Enter');
    expect(t.host.sent).toEqual([]);
    expect(t.host.value()).toBe('Mira MAT7-12 ');
  });
});
