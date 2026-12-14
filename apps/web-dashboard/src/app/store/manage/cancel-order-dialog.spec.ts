import { TestBed } from '@angular/core/testing';
import { CancelOrderDialog } from './cancel-order-dialog';

/** STO-001-S04 BR .10: a cancel needs a reason of 3 to 300 characters. */
describe('CancelOrderDialog (STO-001-S04)', () => {
  function render() {
    const fixture = TestBed.createComponent(CancelOrderDialog);
    fixture.componentRef.setInput('data', { numberLabel: 'T-0007', buyer: 'Ángela Pérez' });
    const closed: unknown[] = [];
    fixture.componentInstance.closeModal.subscribe((v) => closed.push(v));
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement, closed };
  }

  async function type(fixture: ReturnType<typeof render>['fixture'], value: string) {
    const area = fixture.nativeElement.querySelector('[data-testid="cancel-reason"]') as HTMLTextAreaElement;
    area.value = value;
    area.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  it('names the order and what happens next', () => {
    const { el } = render();
    expect(el.querySelector('[data-testid="cancel-title"]')?.textContent).toContain('¿Cancelar el pedido T-0007?');
    expect(el.textContent).toContain('El inventario vuelve a la tienda y avisamos a Ángela Pérez.');
  });

  it("can't be confirmed without a reason, or with a two-letter one", async () => {
    const { fixture, el, closed } = render();
    const confirm = el.querySelector('[data-testid="cancel-confirm"]') as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    await type(fixture, 'ab');
    expect(confirm.disabled).toBe(true);
    (el.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    expect(closed).toEqual([]);
  });

  it('closes with the trimmed reason', async () => {
    const { fixture, el, closed } = render();
    await type(fixture, '  Talla equivocada ');
    const confirm = el.querySelector('[data-testid="cancel-confirm"]') as HTMLButtonElement;
    expect(confirm.disabled).toBe(false);
    (el.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    expect(closed).toEqual(['Talla equivocada']);
  });

  it('S20: for a ticket order it says the codes stop working, the seats go back on sale, and the refund line', () => {
    const fixture = TestBed.createComponent(CancelOrderDialog);
    fixture.componentRef.setInput('data', {
      numberLabel: 'T-0021',
      buyer: 'Paula Pérez',
      tickets: true,
      refund: 'Devolvemos $10.00 a la tarjeta.',
    });
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="cancel-effect"]')?.textContent?.replace(/\s+/g, ' ')).toContain(
      'Los códigos dejan de valer, las entradas vuelven a la venta y avisamos a Paula Pérez. Devolvemos $10.00 a la tarjeta.',
    );
    expect(el.textContent).not.toContain('El inventario vuelve a la tienda');
  });
});
