/**
 * Layer 5 and 6: family accounts, the fee catalog and generated charges, payments with their
 * allocations, receipts and saldo a favor, and store orders.
 *
 * Writes rows directly instead of calling PaymentsService (which stamps "now" on every row and
 * needs a request user), but keeps its invariants: `Charge.paidAmount` equals its active
 * allocations, `FamilyAccount.creditBalance` equals its credit entries, receipt numbers run
 * 1..N per school in date order, and every payment and void has its audit log entry.
 */
import { installmentDescription, installments, type FeeScheduleSpec } from '../../../apps/dashboard-backend/src/app/finance/fee-schedule';
import { planAllocation } from '../../../apps/dashboard-backend/src/app/finance/payment-allocation';
import { addDays, addMinutes, at, dateOnly, type Day } from './calendar';
import type { Ctx } from './context';
import { FEES, SIBLING_DISCOUNT, STORE, TERMS } from './fixtures';
import type { DemoFamily, Row } from './world';

const cents = (n: number) => Math.round(n * 100);
const money = (c: number) => (c / 100).toFixed(2);

interface LedgerCharge {
  row: Row & { id: string };
  net: number;
  paid: number;
  due: Day;
}

interface LedgerPayment {
  row: Row & { id: string };
  receivedDay: Day;
  createdAt: Date;
  allocations: Array<Row & { id: string }>;
  credit: number;
}

export function buildFinance(ctx: Ctx): void {
  const rng = ctx.rng.fork('finance');
  const w = ctx.world;
  const admin = ctx.admin.id;
  const setupAt = at('2026-02-09', '10:00');
  const generatedAt = at('2026-02-23', '10:30');
  const audit = (action: string, entity: string, entityId: string, payload: unknown, createdAt: Date, actorId: string | null = admin) =>
    w.add('financeAuditLog', { organizationId: ctx.orgId, schoolId: ctx.schoolId, actorId, action, entity, entityId, payload, createdAt });

  // Fee catalog, assigned per level.
  const items = FEES.map((f) => {
    const spec: FeeScheduleSpec = {
      schedule: f.schedule,
      dueMonth: 'dueMonth' in f ? f.dueMonth : null,
      startMonth: 'startMonth' in f ? f.startMonth : null,
      endMonth: 'endMonth' in f ? f.endMonth : null,
      dueDay: f.dueDay,
    };
    const row = w.add('feeItem', { schoolId: ctx.schoolId, name: f.name, kind: f.kind, amount: f.amount, schedule: f.schedule, dueMonth: spec.dueMonth, startMonth: spec.startMonth, endMonth: spec.endMonth, dueDay: f.dueDay, active: true, createdAt: setupAt, updatedAt: setupAt });
    audit('FEE_ITEM_CREATE', 'FeeItem', row.id, { name: f.name, amount: f.amount }, setupAt);
    for (const degree of ['PRI', 'PRE'] as const) {
      const override = 'byDegree' in f ? f.byDegree[degree] : null;
      const fa = w.add('feeAssignment', { feeItemId: row.id, year: 2026, degreeId: ctx.degrees[degree], amountOverride: override !== f.amount ? override : null, createdAt: setupAt });
      audit('FEE_ASSIGNMENT_CREATE', 'FeeAssignment', fa.id, { year: 2026, degreeId: ctx.degrees[degree] }, setupAt);
    }
    return { fee: f, spec, id: row.id };
  });

  // One account per family; siblings share it (account-sync.ts).
  const families = [...ctx.families].sort((a, b) => firstEnrolled(a).getTime() - firstEnrolled(b).getTime());
  const chargesOf = new Map<DemoFamily, LedgerCharge[]>();
  const accountOf = new Map<DemoFamily, Row & { id: string }>();
  families.forEach((family, i) => {
    const opened = firstEnrolled(family);
    const account = w.add('familyAccount', { organizationId: ctx.orgId, schoolId: ctx.schoolId, householdId: family.householdId, number: i + 1, creditBalance: 0, createdAt: opened, updatedAt: opened });
    accountOf.set(family, account);
    const charges: LedgerCharge[] = [];
    const kids = [...family.children].sort((a, b) => b.level - a.level);
    kids.forEach((s, k) => {
      w.add('familyAccountStudent', { accountId: account.id, studentId: s.id, schoolId: ctx.schoolId, createdAt: opened });
      const transfer = s.joins > TERMS[0].start;
      const createdAt = transfer ? s.createdAt : generatedAt;
      for (const { fee, spec, id } of items) {
        const amount = cents('byDegree' in fee ? fee.byDegree[s.group.degree] : fee.amount);
        for (const inst of installments(spec, 2026, 3)) {
          let due = inst.dueDate;
          if (transfer) {
            if (fee.schedule === 'MONTHLY' && due < s.joins.slice(0, 8) + '01') continue; // months before they joined
            if (fee.schedule === 'ONE_TIME' && due < s.joins) due = addDays(s.joins, 5);
          }
          const discount = fee.kind === 'TUITION' && family.siblingDiscount && k > 0 ? Math.round(amount * SIBLING_DISCOUNT) : 0;
          const row = w.add('charge', {
            organizationId: ctx.orgId,
            schoolId: ctx.schoolId,
            accountId: account.id,
            studentId: s.id,
            year: 2026,
            source: 'FEE',
            description: installmentDescription(fee.name, fee.schedule, inst),
            grossAmount: money(amount),
            discountAmount: money(discount),
            netAmount: money(amount - discount),
            paidAmount: '0.00',
            feeItemId: id,
            installment: inst.index,
            dueDate: dateOnly(due),
            createdById: admin,
            createdAt,
            updatedAt: createdAt,
          });
          charges.push({ row, net: amount - discount, paid: 0, due });
        }
      }
    });
    chargesOf.set(family, charges);
  });
  audit('CHARGE_GENERATE', 'StudyPlan', ctx.studyPlans.get(1)!, { year: 2026, created: w.count('charge'), planned: w.count('charge') }, generatedAt);

  // Payments, family by family, in date order.
  const payments: LedgerPayment[] = [];
  const usedRefs = new Set<string>();
  let voidDone = false;

  for (const family of families) {
    const account = accountOf.get(family)!;
    const charges = chargesOf.get(family)!;
    const payer = family.guardians.find((g) => g.user)?.user?.id ?? null;
    const method = rng.chance(0.55) ? 'YAPPY' : 'BANK_TRANSFER';
    const reference = () => {
      let ref = '';
      do ref = method === 'YAPPY' ? `YP${rng.digits(10)}` : `ACH${rng.digits(9)}`;
      while (usedRefs.has(ref));
      usedRefs.add(ref);
      return ref;
    };
    const byDue = new Map<Day, LedgerCharge[]>();
    for (const c of charges) byDue.set(c.due, [...(byDue.get(c.due) ?? []), c]);
    const dues = [...byDue.keys()].sort();

    const pay = (day: Day, amount: number, allocate: Array<{ charge: LedgerCharge; amount: number }>, note: string | null = null): LedgerPayment | null => {
      if (day > ctx.cutoffDay || amount <= 0) return null;
      const createdAt = at(day, `${rng.int(8, 16)}:${rng.pick(['04', '16', '33', '48'])}`);
      if (createdAt > ctx.cutoff) return null;
      const plan = planAllocation(
        amount,
        account.id,
        allocate.map((a) => ({ chargeId: a.charge.row.id, amount: a.amount })),
        allocate.map((a) => ({ id: a.charge.row.id, accountId: account.id, outstanding: a.charge.net - a.charge.paid, cancelled: false })),
      );
      const payment = w.add('payment', {
        organizationId: ctx.orgId,
        schoolId: ctx.schoolId,
        accountId: account.id,
        method,
        status: 'COMPLETED',
        amount: money(amount),
        receivedAt: dateOnly(day),
        reference: reference(),
        note,
        payerUserId: payer,
        createdById: rng.chance(0.7) ? ctx.secretary.id : admin,
        createdAt,
        updatedAt: createdAt,
      });
      const allocations = plan.allocations.map((a) => {
        const charge = allocate.find((x) => x.charge.row.id === a.chargeId)!.charge;
        charge.paid += a.amount;
        return w.add('paymentAllocation', { paymentId: payment.id, chargeId: a.chargeId, amount: money(a.amount), reversedAt: null, createdAt });
      });
      if (plan.credit > 0) {
        w.add('creditEntry', { accountId: account.id, paymentId: payment.id, amount: money(plan.credit), reason: 'Saldo a favor del pago', createdById: payment.createdById, createdAt });
      }
      const lp: LedgerPayment = { row: payment, receivedDay: day, createdAt, allocations, credit: plan.credit };
      payments.push(lp);
      return lp;
    };
    const payInFull = (day: Day, list: LedgerCharge[], extra = 0) => {
      const open = list.filter((c) => c.net - c.paid > 0);
      const total = open.reduce((s, c) => s + c.net - c.paid, 0);
      return pay(day, total + extra, open.map((c) => ({ charge: c, amount: c.net - c.paid })));
    };
    const clampDay = (d: Day) => (d < '2026-02-24' ? '2026-02-24' : d);

    switch (family.payer) {
      case 'prepays': {
        payInFull('2026-02-27', charges, cents(rng.pick([40, 60, 75])));
        break;
      }
      case 'stopsPaying':
      case 'punctual':
      case 'late': {
        for (const due of dues) {
          if (family.payer === 'stopsPaying' && due >= '2026-09-01') break;
          const offset = family.payer === 'late' ? rng.int(2, 24) : -rng.int(0, 5);
          const day = clampDay(addDays(due, offset));
          const p = payInFull(day, byDue.get(due)!);
          // One transfer bounces: voided the next day and paid again (FR-FIN-001.16).
          if (p && !voidDone && family.payer === 'punctual' && !family.story && due >= '2026-06-01' && due <= '2026-06-30' && family.children.length > 1) {
            const voidedAt = addMinutes(p.createdAt, 26 * 60);
            if (voidedAt <= ctx.cutoff) {
              voidDone = true;
              voidPayment(ctx, p, voidedAt, 'La transferencia fue rechazada por el banco', chargesFor(charges), audit);
              payInFull(addDays(p.receivedDay, 2), byDue.get(due)!);
            }
          }
        }
        break;
      }
      case 'partial': {
        for (const due of dues) {
          const list = byDue.get(due)!;
          const total = list.reduce((s, c) => s + c.net - c.paid, 0);
          const first = Math.round((total * rng.int(50, 70)) / 100 / 100) * 100;
          let left = first;
          const allocate = list.map((c) => {
            const amount = Math.min(left, c.net - c.paid);
            left -= amount;
            return { charge: c, amount };
          }).filter((a) => a.amount > 0);
          pay(clampDay(addDays(due, rng.int(0, 8))), first, allocate, 'Abono');
          payInFull(clampDay(addDays(due, rng.int(14, 30))), list);
        }
        break;
      }
    }
  }

  // Receipt numbers: 1..N in the order payments were registered.
  payments.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  payments.forEach((p, i) => {
    p.row.receiptNumber = i + 1;
    audit(
      'PAYMENT_CREATE',
      'Payment',
      p.row.id,
      {
        accountId: p.row.accountId,
        method: p.row.method,
        amount: Number(p.row.amount),
        reference: p.row.reference,
        receiptNumber: i + 1,
        allocations: p.allocations.map((a) => ({ chargeId: a.chargeId, amount: Number(a.amount) })),
        credit: Number(money(p.credit)),
      },
      p.createdAt,
      p.row.createdById as string,
    );
  });
  w.add('financeSettings', { schoolId: ctx.schoolId, receiptSeq: payments.length, createdAt: setupAt, updatedAt: ctx.cutoff });

  // Write the ledger's totals back: paidAmount per charge, creditBalance per account.
  for (const family of families) {
    for (const c of chargesOf.get(family)!) c.row.paidAmount = money(c.paid);
  }
  const creditByAccount = new Map<string, number>();
  for (const e of w.rows.get('creditEntry')!) creditByAccount.set(e.accountId as string, (creditByAccount.get(e.accountId as string) ?? 0) + cents(Number(e.amount)));
  for (const account of accountOf.values()) account.creditBalance = money(creditByAccount.get(account.id) ?? 0);
}

function chargesFor(charges: LedgerCharge[]) {
  return new Map(charges.map((c) => [c.row.id, c]));
}

/** payments.service.ts voidPayment(): reverse allocations, give back paid amounts, remove credit. */
function voidPayment(
  ctx: Ctx,
  p: LedgerPayment,
  voidedAt: Date,
  reason: string,
  charges: Map<string, LedgerCharge>,
  audit: (action: string, entity: string, entityId: string, payload: unknown, createdAt: Date, actorId?: string | null) => unknown,
): void {
  for (const a of p.allocations) {
    a.reversedAt = voidedAt;
    const c = charges.get(a.chargeId as string)!;
    c.paid -= cents(Number(a.amount));
  }
  if (p.credit > 0) {
    ctx.world.add('creditEntry', { accountId: p.row.accountId, paymentId: p.row.id, amount: money(-p.credit), reason: 'Anulación del pago', createdById: ctx.admin.id, createdAt: voidedAt });
  }
  Object.assign(p.row, { status: 'VOIDED', voidedAt, voidedById: ctx.admin.id, voidReason: reason, updatedAt: voidedAt });
  audit('PAYMENT_VOID', 'Payment', p.row.id, { reason, reversed: p.allocations.map((a) => ({ chargeId: a.chargeId, amount: Number(a.amount) })), creditRemoved: Number(money(p.credit)) }, voidedAt);
}

function firstEnrolled(f: DemoFamily): Date {
  return f.children.reduce((min, c) => (c.createdAt < min ? c.createdAt : min), f.children[0].createdAt);
}

// ── Store ──────────────────────────────────────────────────────────────────────────────────

export function buildStore(ctx: Ctx): void {
  const rng = ctx.rng.fork('store');
  const w = ctx.world;
  const created = at('2026-02-02', '11:00');
  const products: Array<{ id: string; name: string; price: number; variants: Array<{ id: string; label: string }> }> = [];
  STORE.forEach((cat, ci) => {
    const category = w.add('storeCategory', { schoolId: ctx.schoolId, name: cat.category, sortOrder: ci, active: true, createdAt: created, updatedAt: created });
    for (const p of cat.products) {
      const product = w.add('storeProduct', { schoolId: ctx.schoolId, categoryId: category.id, name: p.name, price: p.price, active: true, createdAt: created, updatedAt: created });
      const variants = p.variants.map((label, i) =>
        w.add('storeProductVariant', { productId: product.id, label, stock: rng.int(4, 40), sortOrder: i, createdAt: created, updatedAt: created }),
      );
      products.push({ id: product.id, name: p.name, price: p.price, variants: variants.map((v) => ({ id: v.id, label: v.label as string })) });
    }
  });
  const find = (name: string) => products.find((p) => p.name === name)!;

  const order = (userId: string, placedAt: Date, lines: Array<{ name: string; qty: number }>, status: string, paymentStatus: string) => {
    if (placedAt > ctx.cutoff) return;
    const o = w.add('storeOrder', { schoolId: ctx.schoolId, userId, total: '0', status, paymentStatus, createdAt: placedAt, updatedAt: placedAt });
    let total = 0;
    for (const l of lines) {
      const p = find(l.name);
      const variant = p.variants.length ? rng.pick(p.variants) : null;
      total += cents(p.price) * l.qty;
      w.add('storeOrderItem', { orderId: o.id, productId: p.id, variantId: variant?.id ?? null, variantLabel: variant?.label ?? null, quantity: l.qty, unitPrice: p.price });
    }
    o.total = money(total);
  };

  for (const family of ctx.families) {
    const buyer = family.guardians.find((g) => g.user)?.user;
    if (!buyer) continue;
    // Back-to-school: most families buy uniforms and books in the store.
    if (rng.chance(0.6)) {
      const lines: Array<{ name: string; qty: number }> = [];
      for (const kid of family.children) {
        lines.push({ name: 'Camisa de diario', qty: rng.int(1, 3) }, { name: 'Falda / pantalón de diario', qty: rng.int(1, 2) });
        if (rng.chance(0.6)) lines.push({ name: 'Uniforme de educación física', qty: 1 });
        if (rng.chance(0.7)) lines.push({ name: kid.group.degree === 'PRI' ? 'Paquete de libros Primaria' : 'Paquete de libros Premedia', qty: 1 });
      }
      if (rng.chance(0.5)) lines.push({ name: 'Agenda escolar 2026', qty: family.children.length });
      order(buyer.id, at(`2026-02-${String(rng.int(16, 27)).padStart(2, '0')}`, `${rng.int(7, 22)}:${rng.pick(['11', '26', '39', '54'])}`), lines, 'DELIVERED', 'PAID');
    }
    // Later in the year: the odd sweater, bottle or lab kit.
    if (rng.chance(0.25)) {
      const name = rng.pick(['Suéter con escudo', 'Botella con logo', 'Kit de laboratorio', 'Diccionario escolar']);
      order(buyer.id, at(`2026-${String(rng.int(4, 10)).padStart(2, '0')}-1${rng.int(0, 9)}`, `${rng.int(8, 21)}:15`), [{ name, qty: 1 }], 'DELIVERED', 'PAID');
    }
  }
  // A few recent orders still in progress.
  const buyers = ctx.families.map((f) => f.guardians.find((g) => g.user)?.user).filter((u): u is NonNullable<typeof u> => !!u);
  const recent: Array<[string, string]> = [['PENDING', 'PENDING'], ['CONFIRMED', 'PAID'], ['READY', 'PAID']];
  recent.forEach(([status, paymentStatus], i) => {
    order(rng.pick(buyers).id, addMinutes(ctx.cutoff, -(i + 1) * rng.int(120, 900)), [{ name: rng.pick(['Suéter con escudo', 'Camisa de diario', 'Botella con logo']), qty: rng.int(1, 2) }], status, paymentStatus);
  });
}
