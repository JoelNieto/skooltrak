# LOC-001-S13 — Family finances, checkout and receipt

| | |
|---|---|
| **FRD** | [LOC-001](../frd/LOC-001-interface-language.md) |
| **Implements** | FR-LOC-001.7, .9, .13 (these screens and the API behind them) · BR-LOC-001.7, .8, .10, .11 |
| **Status** | Ready for review |
| **Estimate** | 4 days |

## User-visible outcome
"As a guardian who reads Skooltrak in English, I can see what I owe, pay it and keep a receipt I understand."

## Acceptance criteria
```gherkin
@FR-LOC-001.7
Given a guardian who reads in English
When they open the account statement or pay charges
Then every label, status, count, empty, loading and error state, screen-reader label and tab title is in English

@FR-LOC-001.9
Given a guardian who reads in English
When a payment is declined or refused
Then the reason is in English, with the same status as before

@FR-LOC-001.7
Given a guardian who has typed a partial amount and their card
When they switch language
Then nothing they typed is lost and no payment is sent

@FR-LOC-001.13
Given a receipt
When a guardian or a finance administrator opens or prints it
Then its labels, dates, amounts, method and voided notice are in the reader's language
And the file name offered for the PDF names the receipt

@BR-LOC-001.8
Given a charge description, note, void reason, or a school's or person's name
When it is read in English
Then it is exactly as it was written

@BR-LOC-001.10
Given a text of these screens without its English version
Then the build or the unit tests fail
```

## Screens
| Screen | Route | Seen by |
|---|---|---|
| Account statement | `/parent/finances` | Guardians |
| Pay | `/parent/finances/pay` | Guardians |
| Receipt | `/parent/finances/receipts/:id`, `/financial-module/payments/:id` | Guardians; finance administrators |

## Design
- **Errors** of the family's finance endpoints, and those they share with staff, join the S04 catalog. Status codes don't change. The rest of the module is S20.
- **Declined payments** answer with a reason in the reader's language. What is stored doesn't change.
- **Family names** the API composes ("Familia Pérez Ruiz") follow the reader's language: "Pérez Ruiz family".
- **Charge descriptions** are stored when the charge is created ("Mensualidad — marzo 2026"), so they stay as written.
- The receipt is one component for guardians and staff, so the void dialog in it is translated here too.

## Terms
Estado de cuenta: Account statement · Por pagar: Amount due · Vencido: Overdue · Pagado en parte: Partly paid · Saldo a favor: Credit balance · Anulado: Voided · Transferencia / ACH: Bank transfer / ACH · Recibo de pago: Payment receipt · Modo de prueba: Test mode

## Spanish that changes
- When the charges to pay can't be loaded the page says so, with a retry button. It said there was nothing to pay.
- Tab titles name the screen.
- The receipt writes the card brand properly ("Visa") and its tab, and so the PDF, carries its number.
- When a refresh fails, the statement and the receipt stay on screen; the receipt then hides the void button.
- Printing a finance page for staff leaves out the section's header and tabs.
- Three children or more read "Ana, Beto y Caro".

## Out of scope for this slice
- The store and its checkout (S14); the rest of the finance module for staff (S20); the mobile app (S24).

## Done checklist
- [x] Acceptance criteria pass
- [x] Spanish reads as before, except the changes above
- [x] Every screen looked at in both languages, at 390 px and desktop width
- [ ] English text reviewed in the PR against the glossary (FRD §7)
- [x] FRD slice table + `capabilities.md` updated
