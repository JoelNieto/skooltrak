# LOC-001-S14 — Store for buyers

| | |
|---|---|
| **FRD** | [LOC-001](../frd/LOC-001-interface-language.md) |
| **Implements** | FR-LOC-001.7, .9 (the store's buyer screens and the API behind them) · BR-LOC-001.7, .8, .10, .11 |
| **Status** | In review |
| **Estimate** | 6 days, built in two parts: API and browsing; checkout and orders |

## User-visible outcome
"As someone who reads Skooltrak in English, I can browse my school's store, buy and follow my orders without meeting a word of Spanish that the school didn't write."

## Acceptance criteria
```gherkin
@FR-LOC-001.7
Given a guardian, student, teacher or staff member who reads in English
When they open the store, a product, the cart, the checkout, the confirmation or their orders
Then every label, status, count, empty, loading and error state, dialog, toast, screen-reader label and tab title is in English

@FR-LOC-001.9
Given a buyer who reads in English
When the store refuses something
Then the reason is in English, with the same status as before

@FR-LOC-001.7
Given a buyer in the middle of a checkout
When they switch language
Then the cart, the note and what they chose are kept, and no order or payment is sent

@BR-LOC-001.8
Given a store, product, size, category, pickup place, note or cancellation reason
When it is read in English
Then it is exactly as it was written

@FR-LOC-001.7
Given the mobile app and the store's administration, which still read in Spanish
When someone opens them
Then they read as they did before this slice

@BR-LOC-001.10
Given a text of these screens without its English version
Then the build or the unit tests fail
```

## Screens
| Screen | Route | Seen by |
|---|---|---|
| School picker, catalog, product | `/store…` | Everyone |
| Cart, checkout, confirmation | `/store/:schoolId/…` | Buyers (not students) |
| My orders, an order and its cancellation | `/store/:schoolId/orders…` | Buyers |

## Design
- One text area, `store`, for the buyer's side. Order and payment labels are written so that S21 can use them.
- **Shared helpers** in `libs/shared` take a language and default to Spanish, so mobile and the administration don't change.
- **Errors** a buyer can meet join the S04 catalog. Status codes don't change. Those of the administration are S21.
- **Texts already stored** (starter category and size names, a store's default name, charge descriptions) stay as they are; the school can rename its own.

## Spanish that changes
- A catalog, product, cart, order or payment method that can't be loaded says so, with a retry button. They looked empty or missing.
- When a request fails without an answer, the message is in plain words.
- Tab titles name the screen, and an order's carries its number.
- In the orders table, long delivery texts and "Ver estado de cuenta" can wrap, so the actions stay in view.

## Out of scope for this slice
- The store's administration, printed sheets and labels (S21); the store in the mobile app.

## Done checklist
- [x] Acceptance criteria pass
- [x] Spanish reads as before, except the changes above
- [x] Every screen looked at in both languages, at 390 px and desktop width
- [ ] English text reviewed in the PR against the glossary (FRD §7)
- [x] FRD slice table + `capabilities.md` updated
