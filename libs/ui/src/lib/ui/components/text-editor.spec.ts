import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { EDITOR_TOOLS } from './editor-menu';
import { TextEditor } from './text-editor';

@Component({
  imports: [ReactiveFormsModule, TextEditor],
  template: `<lib-text-editor [formControl]="control" [placeholder]="placeholder()" [ariaLabel]="label()" [bordered]="true" />`,
})
class Host {
  label = signal<string | undefined>(undefined);
  control = new FormControl('', { nonNullable: true });
  placeholder = signal('Instrucciones para los estudiantes');
}

async function setup(label?: string) {
  TestBed.configureTestingModule({ imports: [Host] });
  const fixture: ComponentFixture<Host> = TestBed.createComponent(Host);
  fixture.componentInstance.label.set(label);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  const root = fixture.nativeElement as HTMLElement;
  const cmp = fixture.debugElement.children[0].componentInstance as TextEditor;
  const settle = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const button = (name: string) => root.querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`)!;
  return { fixture, root, cmp, editor: cmp.editor, host: fixture.componentInstance, settle, button };
}

describe('TextEditor', () => {
  it('writeValue puts the HTML in the editor, legacy headings, highlight and tables included', async () => {
    const { host, editor, settle, root } = await setup();
    host.control.setValue('<h1>Uno</h1><h4>Cuatro</h4><p><mark>marcado</mark></p><table><tr><th>A</th></tr></table>');
    await settle();
    expect(editor.getText()).toContain('Uno');
    expect(root.querySelector('.tiptap h1')?.textContent).toBe('Uno');
    expect(root.querySelector('.tiptap h4')?.textContent).toBe('Cuatro');
    expect(root.querySelector('.tiptap mark')).not.toBeNull();
    expect(root.querySelector('.tiptap table th')?.textContent).toBe('A');
  });

  it('typing reports the HTML through onChange', async () => {
    const { host, editor } = await setup();
    editor.commands.insertContent('Hola');
    expect(host.control.value).toBe('<p>Hola</p>');
    expect(host.control.touched).toBe(false);
  });

  it('reports nothing when only the cursor moves in stored HTML that ends in a list', async () => {
    const { host, editor, settle } = await setup();
    host.control.setValue('<ul><li><p>uno</p></li></ul>');
    await settle();
    editor.commands.setTextSelection(3);
    expect(host.control.value).toBe('<ul><li><p>uno</p></li></ul>');
    editor.commands.insertContent('x');
    expect(host.control.value).toContain('x');
  });

  it('touches the control on blur, once per blur and not on keys', async () => {
    const { host, editor, cmp } = await setup();
    const touched = vi.fn();
    cmp.registerOnTouched(touched);
    editor.commands.insertContent('a');
    editor.commands.insertContent('b');
    expect(touched).not.toHaveBeenCalled();
    editor.view.dom.dispatchEvent(new FocusEvent('blur'));
    expect(touched).toHaveBeenCalledTimes(1);
    expect(host.control.value).toBe('<p>ab</p>');
  });

  it('is not editable while disabled and editable again after', async () => {
    const { host, editor, settle, root } = await setup();
    host.control.disable();
    await settle();
    expect(editor.isEditable).toBe(false);
    expect(root.querySelector('.lib-text-editor-box--disabled')).not.toBeNull();
    expect(root.querySelector('[role="toolbar"] button')?.hasAttribute('disabled')).toBe(true);
    host.control.enable();
    await settle();
    expect(editor.isEditable).toBe(true);
    expect(root.querySelector('.lib-text-editor-box--disabled')).toBeNull();
  });

  it('shows the placeholder and follows its changes', async () => {
    const { fixture, root, settle } = await setup();
    const empty = () => root.querySelector('.tiptap p.is-editor-empty')?.getAttribute('data-placeholder');
    expect(empty()).toBe('Instrucciones para los estudiantes');
    fixture.componentInstance.placeholder.set('Escribe la pregunta');
    await settle();
    expect(empty()).toBe('Escribe la pregunta');
  });

  it('turns spellcheck on and sets the language', async () => {
    const { editor } = await setup();
    expect(editor.view.dom.getAttribute('spellcheck')).toBe('true');
    expect(editor.view.dom.getAttribute('lang')).toBeTruthy();
  });

  it('names the editable element, whatever happens to the editor afterwards', async () => {
    const { host, editor, settle } = await setup('Texto de la pregunta 1');
    const attributes = () =>
      ['role', 'aria-multiline', 'aria-label', 'spellcheck'].map((name) => editor.view.dom.getAttribute(name));
    const named = (label: string) => ['textbox', 'true', label, 'true'];

    expect(attributes()).toEqual(named('Texto de la pregunta 1'));
    editor.commands.insertContent('Hola');
    expect(attributes()).toEqual(named('Texto de la pregunta 1'));
    host.control.setValue('<p>Otra</p>');
    await settle();
    expect(attributes()).toEqual(named('Texto de la pregunta 1'));
    host.control.disable();
    await settle();
    host.control.enable();
    await settle();
    expect(attributes()).toEqual(named('Texto de la pregunta 1'));
    host.label.set('Text of question 1');
    await settle();
    expect(attributes()).toEqual(named('Text of question 1'));
    expect(editor.view.dom.classList).toContain('outline-none');
  });

  it('has no name of its own without the input', async () => {
    const { editor } = await setup();
    expect(editor.view.dom.hasAttribute('aria-label')).toBe(false);
    expect(editor.view.dom.hasAttribute('aria-multiline')).toBe(false);
  });

  it('uses no daisyUI classes', async () => {
    const { root } = await setup();
    expect(root.querySelector('.textarea, .tooltip')).toBeNull();
  });
});

describe('EditorMenu', () => {
  it('has four groups: text, lists, headings 2-3, quote', () => {
    expect(EDITOR_TOOLS.map((g) => g.map((t) => t.label))).toEqual([
      ['Negrita', 'Cursiva', 'Tachado', 'Subrayado'],
      ['Lista', 'Lista numerada'],
      ['Título 2', 'Título 3'],
      ['Cita'],
    ]);
  });

  it('renders a toolbar with those buttons and no H1, H4, H5, highlight, code or table', async () => {
    const { root } = await setup();
    const bar = root.querySelector('[role="toolbar"]')!;
    expect(bar).not.toBeNull();
    expect(bar.querySelectorAll('[role="separator"]').length).toBe(3);
    const names = Array.from(bar.querySelectorAll('button')).map((b) => b.getAttribute('aria-label'));
    expect(names).toEqual(['Negrita', 'Cursiva', 'Tachado', 'Subrayado', 'Lista', 'Lista numerada', 'Título 2', 'Título 3', 'Cita']);
    expect(names.join()).not.toMatch(/Encabezado|Destacado|Código|Tabla/);
    expect(bar.querySelector('button')?.getAttribute('title')).toContain('Negrita');
  });

  it('applies a format and reflects it in aria-pressed', async () => {
    const { button, editor, settle } = await setup();
    expect(button('Negrita').getAttribute('aria-pressed')).toBe('false');
    button('Título 2').click();
    await settle();
    expect(editor.isActive('heading', { level: 2 })).toBe(true);
    expect(button('Título 2').getAttribute('aria-pressed')).toBe('true');
    expect(button('Título 3').getAttribute('aria-pressed')).toBe('false');
  });

  it('moves between buttons with the arrow keys and keeps one tab stop', async () => {
    const { button, settle, root } = await setup();
    const first = button('Negrita');
    first.focus();
    first.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    await settle();
    expect(document.activeElement).toBe(button('Cursiva'));
    button('Cursiva').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    button('Negrita').dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    await settle();
    expect(document.activeElement).toBe(button('Cita'));
    expect(root.querySelectorAll('[role="toolbar"] button[tabindex="0"]').length).toBe(1);
  });
});
