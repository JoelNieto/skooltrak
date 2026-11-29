import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { tableQuery } from '../services/table-query';
import { pageItems, UiPaginator, UiTablePanel } from './table-panel';

@Component({
  imports: [UiPaginator, UiTablePanel],
  template: `
    <ui-table-panel>
      <table></table>
      <ui-paginator [query]="query" [total]="total()" />
    </ui-table-panel>
  `,
})
class Host {
  readonly query = tableQuery({ sort: { active: 'name', direction: 'asc' } });
  readonly total = signal(42);
}

function setup() {
  TestBed.configureTestingModule({ imports: [Host] });
  const fixture = TestBed.createComponent(Host);
  fixture.detectChanges();
  const root = fixture.nativeElement as HTMLElement;
  const paginator = () => root.querySelector('ui-paginator') as HTMLElement;
  const range = () => root.querySelector('.ui-paginator-range')?.textContent?.replace(/\s+/g, ' ').trim();
  const button = (label: string) => root.querySelector(`button[aria-label="${label}"]`) as HTMLButtonElement;
  return { fixture, host: fixture.componentInstance, paginator, range, button };
}

describe('pageItems', () => {
  it('lists every page up to 7', () => {
    expect(pageItems(1, 5)).toEqual([1, 2, 3, 4, 5]);
  });
  it('keeps the ends and the neighbours, always the same number of buttons', () => {
    expect(pageItems(1, 20)).toEqual([1, 2, 3, 4, 5, 'gap', 20]);
    expect(pageItems(10, 20)).toEqual([1, 'gap', 9, 10, 11, 'gap', 20]);
    expect(pageItems(20, 20)).toEqual([1, 'gap', 16, 17, 18, 19, 20]);
  });
});

describe('ui-paginator', () => {
  it('shows the range and moves between pages', async () => {
    const { fixture, host, range, button } = setup();
    expect(range()).toBe('1–10 de 42');
    expect(button('Página anterior').disabled).toBe(true);
    button('Página siguiente').click();
    fixture.detectChanges();
    expect(host.query.page()).toBe(2);
    expect(range()).toBe('11–20 de 42');
    button('Página 5').click();
    fixture.detectChanges();
    expect(range()).toBe('41–42 de 42');
    expect(button('Página siguiente').disabled).toBe(true);
    expect(button('Página 5').getAttribute('aria-current')).toBe('page');
  });

  it('moves back to the last page when rows go away', async () => {
    const { fixture, host } = setup();
    host.query.page.set(5);
    fixture.detectChanges();
    host.total.set(15);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(host.query.page()).toBe(2);
  });

  it('hides itself when everything fits on the smallest page', () => {
    const { fixture, host, paginator } = setup();
    expect(paginator().hasAttribute('hidden')).toBe(false);
    host.total.set(8);
    fixture.detectChanges();
    expect(paginator().hasAttribute('hidden')).toBe(true);
  });
});
