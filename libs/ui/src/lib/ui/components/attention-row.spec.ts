import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AttentionRow } from './attention-row';
import { Meter } from './meter';

@Component({
  imports: [AttentionRow, Meter],
  template: `
    <ul>
      <li uiAttentionRow class="danger" tone="danger" icon="receipt" title="3 cargos vencidos" detail="USD 450 sin cobrar" tag="Vencidos">
        <a slot="action" href="/cuentas">Ver cuentas</a>
      </li>
      <li uiAttentionRow class="plain" icon="inbox" title="2 preguntas">
        <ui-meter [value]="3" [max]="4" label="3 de 4" />
      </li>
    </ul>
  `,
})
class Host {}

function setup() {
  TestBed.configureTestingModule({ imports: [Host] });
  const fixture = TestBed.createComponent(Host);
  fixture.detectChanges();
  const root = fixture.nativeElement as HTMLElement;
  return (s: string) => root.querySelector(s) as HTMLElement;
}

describe('li[uiAttentionRow]', () => {
  it('shows the title, detail and a tag in words, tinted by the tone', () => {
    const q = setup();

    expect(q('.danger p')?.textContent?.trim()).toBe('3 cargos vencidos');
    expect(q('.danger .text-sm')?.textContent?.trim()).toBe('USD 450 sin cobrar');
    const tag = q('.danger .type-caption');
    expect(tag.textContent?.trim()).toBe('Vencidos');
    expect(tag.classList).toContain('text-error');
    expect(q('.danger .rounded-full').classList).toContain('bg-error/15');
  });

  it('projects the action after the tag and other content under the detail', () => {
    const q = setup();

    expect(q('.danger a[slot=action]')?.textContent?.trim()).toBe('Ver cuentas');
    expect(q('.plain ui-meter')).toBeTruthy();
    expect(q('.plain .type-caption')).toBeNull();
  });

  it('defaults to the neutral tone', () => {
    const q = setup();

    expect(q('.plain .rounded-full').classList).toContain('bg-surface-2');
  });
});
