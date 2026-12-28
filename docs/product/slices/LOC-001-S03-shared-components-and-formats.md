# LOC-001-S03 — Shared components, dates, times and money in my language

| | |
|---|---|
| **FRD** | [LOC-001](../frd/LOC-001-interface-language.md) |
| **Implements** | FR-LOC-001.7 (shared components), .8 · BR-LOC-001.7, .10, .12 |
| **Status** | Done (#271) |
| **Branch** | `claude/admiring-johnson-a4bscg` |
| **Estimate** | 3 days |

## User-visible outcome
"As someone who uses Skooltrak in English, I read every date, time, number and amount the American way, and the tables, search boxes, dialogs and message composer speak English on every screen. In Spanish, dates and money look the same everywhere."

## Acceptance criteria
```gherkin
@FR-LOC-001.8 @BR-LOC-001.7
Given my language is English
Then a date reads "Dec 27, 2026", a time "8:40 AM" and an amount "$1,250.00"

@FR-LOC-001.8 @BR-LOC-001.7
Given my language is Spanish
Then the same values read "27 dic 2026", "8:40 a. m." and "$1,250.00" on every screen of the web dashboard

@FR-LOC-001.8
Given my language is English
Then relative times read "5 min ago", "Today" and "Yesterday"

@FR-LOC-001.7
Given my language is English
When I open a list of students
Then the search box, the filters, the row count, the paginator, the row menu and the empty and error states are in English

@FR-LOC-001.7
Given my language is English
When I write in a channel
Then the composer's placeholder, formatting buttons and send button are in English, for screen readers too

@FR-LOC-001.2 @FR-LOC-001.8
Given a list is open
When I switch language in my profile and go back to it
Then its shared text and its dates follow without a page reload

@BR-LOC-001.7
Given a school in a time zone other than mine
When I switch language
Then the hour, the currency and the amount don't change, only how they are written

@BR-LOC-001.12
Given I chose English
When I open the platform admin console
Then its tables, dialogs and messages are still in Spanish
```

## Decisions
- **One date format.** Lists, details and tables all use the BR .7 date, in place of today's mix (`27/12/2026`, `12/27/26`, `Dec 27, 2026`). Numeric dates such as `12/11/2026` are ambiguous between the two languages.
- **Money.** The currency symbol goes before the amount everywhere in the web dashboard. The store and the admin home showed `USD 12.50`; they now show `$12.50`, as Finance already did.
- **The week starts on Monday** in both languages, like the school schedule.
- **Text around a date** (for example "Vence el …") is translated by the slice of its screen. Until then an English reader sees an English date in a Spanish sentence (D5).
- **Values written by the server** (alerts, notifications, emails) keep their Spanish dates until S06–S09.
- **The mobile app doesn't change.** It keeps its Spanish formats and text until S23–S26, although it shares these components.
- **Times use the 12-hour clock in Spanish too**, also in schedules and the day track, which showed `13:00`. In a short schedule block the course name comes first.
- **Percentages** have no space before the sign (`92%`) in both languages.
- **Calendar days** (birth dates, grade dates) are written as the day they are, whatever the reader's time zone.
- **Schedule lines written by the server** (a course's `7:00–7:45`, a fee's `Mensual · mar–may`) keep their format until their screen's slice.
- **Native date and time pickers** follow the browser's language, not Skooltrak's.

## Layers touched
- Prisma, Nest, OpenAPI: none
- [x] `libs/shared`: one set of formatters per language
- [x] `libs/ui`: components read their own text and language from a token that is Spanish unless the app provides another
- [x] `apps/web-dashboard`: provides both from the active language; every date, time, number and amount goes through the shared formatters; lint rule against formatting on the side
- [x] Tests: formatters in both languages, component text with and without a provider, Playwright tagged `@FR-LOC-001.7` and `.8`

## Out of scope for this slice
- Status names, labels and sentences of each screen (S09–S21), API errors (S04).
- Components only the mobile app uses: child switcher and recipient sheets (S23, S24).
- CSV files and the headings of receipts, reports and printed sheets (S13, S15, S17, S21).

## Done checklist
- [x] Acceptance criteria pass
- [x] `web-admin` and the mobile app look the same as before
- [x] English text reviewed in the PR against the glossary (FRD §7)
- [x] FRD slice table + `capabilities.md` updated
