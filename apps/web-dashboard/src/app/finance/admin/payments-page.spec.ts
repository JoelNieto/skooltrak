import { UI_LANGUAGE } from '#/ui';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { FormatLanguage } from '@/shared';
import Store from '../../core/store';
import { FinanceRefresh } from './finance-shell';
import PaymentsPage from './payments-page';

describe('Finanzas › Pagos follows the language @FR-LOC-001.7', () => {
  it('rewrites the date es → en → es and keeps the symbol before the amount, without a new component', async () => {
    const language = signal<FormatLanguage>('es');
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: Store, useValue: { currentSchoolId: signal('s1') } },
        { provide: FinanceRefresh, useValue: { version: signal(0) } },
        { provide: UI_LANGUAGE, useValue: language },
      ],
    });
    const fixture = TestBed.createComponent(PaymentsPage);
    const settle = async () => {
      fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve));
      TestBed.tick();
      fixture.detectChanges();
    };
    await settle();
    TestBed.inject(HttpTestingController)
      .expectOne((r) => r.url === '/api/v1/finance/payments')
      .flush({
        currencyCode: 'USD',
        total: 1,
        items: [
          {
            id: 'p1',
            receiptNumber: 'R-0001',
            receivedAt: '2026-12-04T00:00:00.000Z',
            account: { id: 'a1', name: 'Familia Pérez', number: 'F-1' },
            method: 'CARD',
            reference: null,
            amount: 1180,
            status: 'POSTED',
          },
        ],
      });
    await settle();
    const row = () =>
      (fixture.nativeElement as HTMLElement).querySelector('[data-testid="payment-row"]')?.textContent ?? '';

    expect(row()).toContain('4 dic 2026');
    expect(row()).toContain('$1,180.00');
    language.set('en');
    await settle();
    expect(row()).toContain('Dec 4, 2026');
    expect(row()).toContain('$1,180.00');
    language.set('es');
    await settle();
    expect(row()).toContain('4 dic 2026');
  });
});
