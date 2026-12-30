import { Component, effect, input } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import type { Meta, StoryObj } from '@storybook/angular';
import { moduleMetadata } from '@storybook/angular';
import { TextEditor } from './text-editor';

/** Wraps `lib-text-editor` in a form control, as the forms use it. */
@Component({
  selector: 'lib-story-text-editor-host',
  imports: [ReactiveFormsModule, TextEditor],
  template: `<lib-text-editor [formControl]="control" [placeholder]="placeholder()" [bordered]="bordered()" />`,
})
class StoryHost {
  readonly placeholder = input('Instrucciones para los estudiantes');
  readonly bordered = input(true);
  readonly value = input('');
  readonly disabled = input(false);
  readonly control = new FormControl('');

  constructor() {
    effect(() => this.control.setValue(this.value()));
    effect(() => (this.disabled() ? this.control.disable() : this.control.enable()));
  }
}

const LEGACY = `
<h1>Título 1 guardado</h1>
<h2>Título 2</h2>
<h4>Título 4 guardado</h4>
<h5>Título 5 guardado</h5>
<p>Texto con <strong>negrita</strong>, <em>cursiva</em>, <u>subrayado</u>, <mark>resaltado</mark> y <code>código</code>.</p>
<blockquote><p>Una cita.</p></blockquote>
<ul><li><p>Primero</p></li><li><p>Segundo</p></li></ul>
<table><tbody><tr><th><p>Tema</p></th><th><p>Fecha</p></th></tr><tr><td><p>Fracciones</p></td><td><p>12 de mayo</p></td></tr></tbody></table>`;

const meta: Meta<StoryHost> = {
  title: 'Forms/TextEditor',
  component: StoryHost,
  decorators: [moduleMetadata({ imports: [StoryHost] })],
  argTypes: { placeholder: { control: 'text' }, bordered: { control: 'boolean' }, value: { control: 'text' }, disabled: { control: 'boolean' } },
  args: { placeholder: 'Instrucciones para los estudiantes', bordered: true, value: '', disabled: false },
  render: (args) => ({
    props: args,
    template: `<div class="max-w-2xl"><lib-story-text-editor-host [placeholder]="placeholder" [bordered]="bordered" [value]="value" [disabled]="disabled" /></div>`,
  }),
  parameters: {
    docs: {
      description: {
        component:
          "The rich-text field of the assignment, quiz and grade forms. It stores HTML. Spellcheck is on; `ariaLabel` names the editable element; the toolbar is `lib-format-toolbar` with the forms' buttons (text · lists · headings 2–3 · quote). H1, H4, H5, highlight, code and tables are not in the toolbar but still render when they are in stored HTML.",
      },
    },
  },
};
export default meta;
type Story = StoryObj<StoryHost>;

/** No content: the placeholder shows. */
export const EmptyWithPlaceholder: Story = {};

/** Stored HTML with headings the toolbar no longer offers, highlight, code and a table. */
export const WithLegacyContent: Story = { args: { value: LEGACY } };

/** The control is disabled: not editable, dimmed, buttons off. */
export const Disabled: Story = { args: { value: '<p>Texto que no se puede editar.</p>', disabled: true } };
