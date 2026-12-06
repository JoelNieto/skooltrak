import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { PageHeader } from './page-header';
import { UiRowAction } from './row-actions';

@Component({
  imports: [PageHeader],
  template: `
    <lib-page-header
      [title]="title()"
      [breadcrumbs]="[{ label: 'Inicio', link: '/' }, { label: 'Archivos' }]"
      actionLabel="Nueva asignación"
      [secondaryActions]="actions()"
      (menuAction)="chosen = $event"
    />
  `,
})
class Host {
  title = signal('Archivos');
  chosen = '';
  actions = signal<UiRowAction[]>([
    { id: 'delete', label: 'Eliminar', icon: 'trash-2', tone: 'danger' },
    { id: 'edit', label: 'Editar', icon: 'pencil' },
  ]);
}

function setup() {
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
  const fixture = TestBed.createComponent(Host);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  return { fixture, host: fixture.componentInstance, el };
}

describe('PageHeader', () => {
  it('shows one primary button', () => {
    const { el } = setup();
    expect(el.querySelectorAll('.ui-btn-primary').length).toBe(1);
    expect(el.querySelector('.ui-btn-primary')?.textContent?.trim()).toBe('Nueva asignación');
  });

  it('names the menu trigger "Más acciones"', () => {
    const { el } = setup();
    expect(el.querySelector('ui-row-actions button')?.textContent?.trim()).toBe('Más acciones');
  });

  it('opens the menu with danger last and emits the chosen id', async () => {
    const { fixture, host, el } = setup();
    (el.querySelector('ui-row-actions button') as HTMLButtonElement).click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const items = [...document.querySelectorAll('.ui-menu-item')] as HTMLElement[];
    expect(items.map((i) => i.textContent?.trim())).toEqual(['Editar', 'Eliminar']);
    expect(items[1].classList).toContain('ui-menu-item-danger');
    items[0].click();
    fixture.detectChanges();
    expect(host.chosen).toBe('edit');
  });

  it('shows no menu without secondary actions', () => {
    const { fixture, host, el } = setup();
    host.actions.set([]);
    fixture.detectChanges();
    expect(el.querySelector('ui-row-actions')).toBeNull();
    host.actions.set([{ id: 'edit', label: 'Editar', hidden: true }]);
    fixture.detectChanges();
    expect(el.querySelector('ui-row-actions')).toBeNull();
  });

  it('keeps a parent crumb with a link as a link, even when it is last', () => {
    const { el } = setup();
    const link = el.querySelector('ui-breadcrumbs li:last-child a');
    expect(link?.textContent?.trim()).toBe('Inicio');
    expect(link?.getAttribute('href')).toBe('/');
  });

  it('drops a last breadcrumb that repeats the title', () => {
    const { fixture, host, el } = setup();
    expect([...el.querySelectorAll('ui-breadcrumbs li')].map((li) => li.textContent?.trim())).toEqual(['Inicio']);
    host.title.set('Otro');
    fixture.detectChanges();
    expect([...el.querySelectorAll('ui-breadcrumbs li')].map((li) => li.textContent?.trim())).toEqual([
      'Inicio',
      'Archivos',
    ]);
  });
});
