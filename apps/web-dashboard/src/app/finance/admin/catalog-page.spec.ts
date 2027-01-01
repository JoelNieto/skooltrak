import { Modal } from '#/ui';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Subject } from 'rxjs';
import Store from '../../core/store';
import CatalogPage from './catalog-page';

const ITEMS = {
  currencyCode: 'EUR',
  items: [{ id: 'f1', name: 'Matrícula', kind: 'ENROLLMENT', amount: 100, scheduleLabel: 'Una vez', active: true }],
};
const TARGETS = { degrees: [], currentYear: 2026, currencyCode: 'EUR' };

describe('Finanzas › Catálogo @FR-FIN-001.5', () => {
  async function setup() {
    const closed = new Subject<void>();
    const open = vi.fn().mockReturnValue({ closed });
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: Store, useValue: { currentSchoolId: signal('s1') } },
        { provide: Modal, useValue: { open } },
      ],
    });
    const fixture = TestBed.createComponent(CatalogPage);
    const settle = async () => {
      fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve));
      TestBed.tick();
      fixture.detectChanges();
    };
    const http = TestBed.inject(HttpTestingController);
    const request = (path: string) => http.expectOne((r) => r.url === `/api/v1/finance/${path}`);
    const element = fixture.nativeElement as HTMLElement;
    const assign = () =>
      Array.from(element.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === 'Asignar',
      ) as HTMLButtonElement;
    // A first load over 200 ms shows the skeleton, which then stays a moment (`listState`): the rows wait for it.
    const rowsDrawn = () =>
      vi.waitFor(() => {
        fixture.detectChanges();
        expect(element.querySelector('[data-testid="fee-item-row"]')).not.toBeNull();
      });
    await settle();
    return { open, closed, settle, rowsDrawn, request, element, assign };
  }

  it('passes the loaded concepts to "Asignar concepto" while they reload after a close', async () => {
    const { open, closed, settle, request, assign } = await setup();
    request('fee-items').flush(ITEMS);
    request('fee-targets').flush(TARGETS);
    await settle();
    request('fee-assignments').flush([]);
    await settle();

    assign().click();
    closed.next();
    await settle();
    request('fee-items'); // reloading, not answered yet
    assign().click();

    expect(open).toHaveBeenCalledTimes(2);
    expect(open.mock.calls[1][1].data.items).toEqual(ITEMS.items);
  });

  it('keeps the currency of the amounts while the concepts reload', async () => {
    const { closed, settle, rowsDrawn, request, element, assign } = await setup();
    request('fee-items').flush(ITEMS);
    request('fee-targets').flush(TARGETS);
    await settle();
    request('fee-assignments').flush([]);
    await settle();
    await rowsDrawn();
    const row = () => element.querySelector('[data-testid="fee-item-row"]')?.textContent ?? '';
    const loaded = row();
    expect(loaded).toContain('€');

    assign().click();
    closed.next();
    await settle();
    request('fee-items');

    expect(row()).toBe(loaded);
  });

  it('does not offer "Asignar" before the concepts have ever loaded', async () => {
    const { open, settle, request, assign } = await setup();
    request('fee-items').flush('boom', { status: 500, statusText: 'Server Error' });
    request('fee-targets').flush(TARGETS);
    await settle();

    expect(assign().disabled).toBe(true);
    assign().click();
    expect(open).not.toHaveBeenCalled();
  });

  it('still renders when the targets request fails', async () => {
    const { settle, rowsDrawn, request, element, assign } = await setup();
    request('fee-items').flush(ITEMS);
    request('fee-targets').flush('boom', { status: 500, statusText: 'Server Error' });
    await settle();
    await rowsDrawn();

    expect(
      element.querySelector('select[aria-label="Año escolar"]')?.querySelectorAll('option').length,
    ).toBeGreaterThan(0);
    expect(assign().disabled).toBe(true);
  });
});
