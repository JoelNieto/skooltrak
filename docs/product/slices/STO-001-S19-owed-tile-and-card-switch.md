# STO-001-S19 — What families owe, and the card switch

| | |
|---|---|
| **FRD** | [STO-001](../frd/STO-001-school-store-revamp.md) |
| **Implements** | FR-STO-001.9 (the amount owed in family accounts, admins only, linking to Finanzas) · FR-STO-001.5 / BR-STO-001.14 (the *Tarjeta* switch in *Entrega y pago*) |
| **Status** | In review |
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
- [x] Nest `store`:
  - the owed aggregate in `StoreSummaryService`, admin-only;
  - `familyAccountEnabled` in the summary for the hiding rule;
  - specs.
- [x] OpenAPI: `bun run openapi`.
- [x] Angular `store/manage`:
  - the tile in `store-summary-page.ts`;
  - the *Pagos con tarjeta* switch and its note in `store-settings-page.ts` and assistant step 2;
  - specs.
- [x] e2e:
  - a new `store-owed.after.spec.ts` in a project `after-store-owed` that depends on `after-store-family`, with `owed` added to the `after` project's ignore list;
  - it creates its own family-account orders and pays one through the front desk, then restores the switches and cancels what's open.
- [x] Tests: Nest unit, Angular specs, and Playwright tagged `@FR-STO-001.9`, `@FR-STO-001.5` and `@BR-STO-001.14`.

## Built as decided, plus these calls taken while building:
- The aggregate counts only charges with something still owed (`netAmount > paidAmount`), so a fully paid charge adds nothing to the sum or to "{n} pedidos".
- The API sends the owed figure as `tiles.owed` (`{ total, orders }`, `null` for managers) and `familyAccountEnabled` at the top level of the summary.
- The tile links to `/financial-module/accounts`, the real Cuentas list (`/financial-module` is only the shell).
- The tile's subline reads "1 pedido" / "{n} pedidos" (the Gherkin's "1 pedidos" is the wording of the example, not of the singular).
- With the switch on, the tile shows at zero as "0 pedidos"; with it off, it stays only while something is still owed.
- In the assistant the both-off note is the info alert that replaced the old "pagan con tarjeta" line; in *Configuración* it is a plain line under the switches.
- The e2e reads the owed amount from the summary API before and after Paula's orders, because `store-family` leaves a delivered, unpaid order owing on the same account; the amounts come from the product price read from the API.

## Out of scope for this slice
- A store filter in Finanzas.
- A real card provider (BR .14).
- The mobile store (S11, S12), and digital items (S10).

## Done checklist
- [x] Acceptance criteria pass
- [x] Cross-tenant / wrong-role access refused (test)
- [x] FRD slice table + `capabilities.md` updated
