import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import type { Meta, StoryObj } from '@storybook/angular';
import { moduleMetadata } from '@storybook/angular';
import { expect, userEvent, within } from 'storybook/test';
import { UiInput } from './field';
import { MentionOption, MentionSource } from './mention-option';
import { MentionTrigger } from './mention-trigger';

const ALL: MentionOption[] = [
  { id: '1', insertText: 'MAT7-12', label: 'MAT7-12', description: 'Guía 4: fracciones', meta: 'Matemáticas 7°' },
  { id: '2', insertText: 'MAT7-13', label: 'MAT7-13', description: 'Taller 5', meta: 'Matemáticas 7°' },
  { id: '3', insertText: 'LEN7-3', label: 'LEN7-3', description: 'Lectura: El principito', meta: 'Lenguaje 7°' },
];

const fold = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

/** Story host: a local source filtering a fixed list, as an app's data access would. */
@Component({
  selector: 'ui-mention-demo',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [UiInput, MentionTrigger],
  template: `
    <div class="flex max-w-md flex-col gap-2 pb-64">
      <textarea uiInput rows="3" aria-label="Mensaje" [uiMentionTrigger]="source" placeholder="Escribe # …"></textarea>
      <p class="text-xs text-ink-muted">{{ source.hint }}</p>
    </div>
  `,
})
class MentionDemo {
  private readonly shown = signal<readonly MentionOption[]>([]);
  readonly source: MentionSource = {
    options: this.shown,
    loading: signal(false),
    hint: 'Escribe # para mencionar una asignación',
    emptyText: 'Sin asignaciones que coincidan',
    search: (query) => {
      const q = fold(query ?? '');
      this.shown.set(ALL.filter((o) => fold(o.label).startsWith(q) || fold(o.description ?? '').includes(q)));
    },
  };
}

const meta: Meta<MentionTrigger> = {
  title: 'Patterns/Mention trigger',
  component: MentionTrigger,
  decorators: [moduleMetadata({ imports: [MentionDemo] })],
  parameters: {
    docs: {
      description: {
        component: [
          '`uiMentionTrigger` on a `<textarea>` or `<input>` opens a suggestions list under it while the caret is inside a',
          '`#word`. The app passes a `MentionSource` (options, loading, `search(query)`); the directive knows nothing',
          'about what the options mean. Arrow keys move, Enter or Tab pick, Esc closes. Picking replaces `#query`',
          'with the option text and a space, and fires `input` so any form binding sees it.',
        ].join('\n'),
      },
    },
  },
  render: () => ({ template: `<ui-mention-demo />` }),
};

export default meta;
type Story = StoryObj<MentionTrigger>;

export const Playground: Story = {
  play: async ({ canvasElement }) => {
    const box = within(canvasElement).getByRole('textbox');
    await userEvent.type(box, 'Recuerden #guia');
    const option = await within(document.body).findByRole('option', { name: /MAT7-12/ });
    await expect(option).toBeVisible();
    await userEvent.keyboard('{ArrowDown}{Enter}');
    await expect(box).toHaveValue('Recuerden MAT7-12 ');
  },
};
