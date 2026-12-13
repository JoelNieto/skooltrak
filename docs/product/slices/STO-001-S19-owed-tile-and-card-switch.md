# STO-001-S19 — What families owe, and the card switch

| | |
|---|---|
| **FRD** | [STO-001](../frd/STO-001-school-store-revamp.md) |
| **Implements** | FR-STO-001.9 (the amount owed in family accounts, admins only, linking to Finanzas) · FR-STO-001.5 / BR-STO-001.14 (the *Tarjeta* switch in *Entrega y pago*) |
| **Status** | Ready |
| **Branch** | `feat/STO-001-S19-owed-tile-and-card-switch` |
| **Estimate** | 1 day |

## User-visible outcome
"As a store admin, my *Resumen* tells me how much families still owe on store orders charged to their accounts, and takes me to Finanzas to follow up. In *Entrega y pago* I can turn card payments on or off myself."

## Decisions taken in this slice
- **The owed tile (decided 2026-12-13: unpaid store charges).**
  - ***Por cobrar en cuentas familiares*** shows:
    - the sum still owed (`netAmount − paidAmount`) on this school's `STORE_ORDER` charges that aren't cancelled;
    - under it, *"{n} pedidos"*, the number of those charges with something still owed.
  - It sits after *Ventas del mes*.
  - **Admins only** (`isStoreAdmin`): managers get no tile, and the API sends `null` for them, as it already does for other admin data.
  - The tile is hidden when the store has the family account off and nothing is owed. When the switch is on, it shows even at zero.
  - **Link:** the tile goes to Finanzas → *Cuentas* (`/financial-module`, the accounts list), which has no store filter yet.
  - The sum is one raw SQL aggregate, because Prisma can't subtract columns. It's scoped to the school, after the operator check (BR .8).
- **The *Tarjeta* switch (deferred by S16; card off decided 2026-12-13: allow with a note).**
  - ***Pagos con tarjeta*** goes in *Configuración* → *Entrega y pago* and in step 2 of the assistant, next to *Cargar a la cuenta familiar*. Its help text reads *"Pago en línea al hacer el pedido."*
  - It writes `cardEnabled`, which S16 made settable through the API.
  - With **both card and family account off**, the section shows the note *"Sin tarjeta ni cuenta familiar, las familias pagarán al retirar."*, and saving is allowed.
  - A draft store still needs one of them to open (BR .5, unchanged), so *Falta* lists *"un método de pago"*.
  - It's still the mock card (BR .14); a real provider stays out of scope.

## Acceptance criteria
```gherkin
@FR-STO-001.9
Given "Colegio E2E" has the family account on
And Paula has an unpaid family-account order for $25.00 and a paid one
When the admin opens the store's Resumen
Then "Por cobrar en cuentas familiares" shows "$25.00" and "1 pedidos"
And it links to Finanzas
When the manager "Sofía" opens the Resumen
Then there is no "Por cobrar en cuentas familiares" tile

@FR-STO-001.5 @BR-STO-001.14
When the admin turns "Pagos con tarjeta" off with the family account off
Then the section says "Sin tarjeta ni cuenta familiar, las familias pagarán al retirar."
And Paula's checkout offers only "Pagar al retirar"
When the admin turns it back on
Then Paula's checkout offers "Tarjeta" again
```

Unit tests cover the rest:
- **The owed sum:**
  - only `STORE_ORDER` charges of this school;
  - cancelled charges are excluded;
  - partly paid charges count what's left;
  - the order count;
  - `null` for managers;
  - another school's charges are excluded.
- **Hiding:** the tile is hidden when the switch is off and nothing is owed.
- **The switch:** reads and writes `cardEnabled`, and the note shows when both are off.

## Layers touched
- [ ] Nest `store`:
  - the owed aggregate in `StoreSummaryService`, admin-only;
  - `familyAccountEnabled` in the summary for the hiding rule;
  - specs.
- [ ] OpenAPI: `bun run openapi`.
- [ ] Angular `store/manage`:
  - the tile in `store-summary-page.ts`;
  - the *Pagos con tarjeta* switch and its note in `store-settings-page.ts` and assistant step 2;
  - specs.
- [ ] e2e:
  - a new `store-owed.after.spec.ts` in a project `after-store-owed` that depends on `after-store-family`, with `owed` added to the `after` project's ignore list;
  - it creates its own family-account orders and pays one through the front desk, then restores the switches and cancels what's open.
- [ ] Tests: Nest unit, Angular specs, and Playwright tagged `@FR-STO-001.9`, `@FR-STO-001.5` and `@BR-STO-001.14`.

## Out of scope for this slice
- A store filter in Finanzas.
- A real card provider (BR .14).
- The mobile store (S11, S12), and digital items (S10).

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Cross-tenant / wrong-role access refused (test)
- [ ] FRD slice table + `capabilities.md` updated
