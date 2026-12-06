import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TableDensity, UiNum, UiTable } from './table';

@Component({
  imports: [UiTable, UiNum],
  template: `
    <table uiTable class="plain w-full"><thead><tr><th uiNum class="num-th">Total</th></tr></thead><tbody><tr><td uiNum class="num-td">1</td><td class="other">x</td></tr></tbody></table>
    <table uiTable [density]="density()" zebra rowHover stickyHeader class="dense"></table>
  `,
})
class Host {
  density = signal<TableDensity>('compact');
}

function setup() {
  TestBed.configureTestingModule({ imports: [Host] });
  const fixture = TestBed.createComponent(Host);
  fixture.detectChanges();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, host: fixture.componentInstance, q: (s: string) => root.querySelector(s) as HTMLElement };
}

describe('uiTable', () => {
  it('is a comfortable table with no extras by default, keeping host classes', () => {
    const { q } = setup();
    const t = q('.plain');
    expect([...t.classList]).toEqual(expect.arrayContaining(['table', 'ui-table', 'w-full']));
    for (const c of ['table-sm', 'table-zebra', 'table-pin-rows', 'ui-table-row-hover'])
      expect(t.classList).not.toContain(c);
  });

  it('maps density, zebra, rowHover and stickyHeader', () => {
    const { fixture, host, q } = setup();
    const t = q('.dense');
    expect([...t.classList]).toEqual(
      expect.arrayContaining(['table-sm', 'table-zebra', 'table-pin-rows', 'ui-table-row-hover']),
    );
    host.density.set('comfortable');
    fixture.detectChanges();
    expect(t.classList).not.toContain('table-sm');
  });

  it('uiNum marks a header or cell as a numeric column (right-aligned tabular figures)', () => {
    const { q } = setup();
    expect(q('.num-th').classList).toContain('ui-num');
    expect(q('.num-td').classList).toContain('ui-num');
    expect(q('.other').classList).not.toContain('ui-num');
  });
});
