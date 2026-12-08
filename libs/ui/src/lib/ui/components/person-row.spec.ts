import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Avatar } from './avatar';
import { AvatarStack } from './avatar-stack';
import { PersonRow } from './person-row';

@Component({
  imports: [PersonRow, Avatar, AvatarStack],
  template: `
    <a
      uiPersonRow
      class="full"
      href="/x"
      name="Marta Herrera"
      subtitle="Reunión"
      detail="Sobre Sofía Herrera"
      preview="Gracias, profe"
      time="10:30"
      [unread]="unread()"
      [selected]="selected()"
    >
      <ui-avatar-stack>
        <ui-avatar name="Marta Herrera" [size]="40" />
        <ui-avatar corner name="Sofía Herrera" [size]="20" />
      </ui-avatar-stack>
      <span slot="accessory" class="accessory">!</span>
      <span slot="status" class="status">En curso</span>
    </a>
    <button uiPersonRow class="bare" name="Colegio" type="button">
      <ui-avatar name="Colegio" shape="square" />
    </button>
  `,
})
class Host {
  readonly unread = signal(3);
  readonly selected = signal(false);
}

function setup() {
  TestBed.configureTestingModule({ imports: [Host] });
  const fixture = TestBed.createComponent(Host);
  fixture.detectChanges();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, host: fixture.componentInstance, q: (s: string) => root.querySelector(s) as HTMLElement };
}

describe('[uiPersonRow]', () => {
  it('stays the caller link and reads name, subtitle, detail and preview in order', () => {
    const { q } = setup();

    const row = q('a.full');
    expect(row.tagName).toBe('A');
    expect(row.textContent?.replace(/\s+/g, ' ')).toMatch(/Marta Herrera.*Reunión.*En curso.*Sobre Sofía Herrera.*Gracias, profe.*10:30.*3 sin leer/);
  });

  it('projects the avatar stack, the accessory and the status', () => {
    const { q } = setup();

    expect(q('a.full > ui-avatar-stack ui-avatar[corner]')).toBeTruthy();
    expect(q('a.full .accessory')).toBeTruthy();
    expect(q('a.full .status')).toBeTruthy();
  });

  it('ellipsises each text line', () => {
    const { q } = setup();

    expect(q('a.full .font-medium .truncate').textContent?.trim()).toBe('Marta Herrera');
    expect(q('a.full .text-ink-strong.truncate')).toBeTruthy();
    expect(q('a.full .min-w-0').classList).toContain('min-w-0');
  });

  it('marks the selected row with aria-current and the action tint', () => {
    const { fixture, host, q } = setup();
    expect(q('a.full').getAttribute('aria-current')).toBeNull();

    host.selected.set(true);
    fixture.detectChanges();

    expect(q('a.full').getAttribute('aria-current')).toBe('page');
    expect(q('a.full').classList).toContain('bg-action-subtle');
  });

  it('shows the unread count as a new-tone badge only above zero', () => {
    const { fixture, host, q } = setup();
    expect(q('a.full .ui-badge-new')?.textContent).toContain('3');

    host.unread.set(0);
    fixture.detectChanges();

    expect(q('a.full .ui-badge-new')).toBeNull();
  });

  it('works as a button and omits empty lines', () => {
    const { q } = setup();

    const row = q('button.bare');
    expect(row.tagName).toBe('BUTTON');
    expect(row.querySelectorAll('.text-xs').length).toBe(0);
    expect(row.querySelector('.text-\\[11px\\]')).toBeNull();
  });
});
