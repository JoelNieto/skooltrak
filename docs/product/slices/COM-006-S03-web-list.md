# COM-006-S03 — Web list: search and Todas · Sin leer · Por responder

| | |
|---|---|
| **FRD** | [COM-006](../frd/COM-006-direct-messages-redesign.md) |
| **Implements** | FR-COM-006.5 .6; BR-COM-006.8 |
| **Status** | Done (#234) |
| **Branch** | `claude/zealous-gates-xh7g8d` |
| **Estimate** | 2–3 days |
| **Design** | [Mensajes directos — rediseño](https://claude.ai/artifact/Q8aLXwDYM39A6w183AFVND), artboard 1 |

## User-visible outcome
"As a teacher (or a parent), I find a conversation by typing a name, a student or a subject, I narrow the list to what is unread or waiting for my answer, and I move between conversations without the list reloading."

## Acceptance criteria
```gherkin
Scenario: search the list @FR-COM-006.6
  Given Tomás has conversations with Paula about Ana and about Beto
  When he types "ána e2e" in "Buscar acudiente o estudiante"
  Then only the conversation about Ana E2E stays in the list
  And "PAULA acudiente" finds both, ignoring case and accents
  And a search with no match says "Ninguna conversación coincide con «zzzz»"
  And a parent's box reads "Buscar docente o asunto" and also searches the subject and category

Scenario: Todas · Sin leer · Por responder @FR-COM-006.6
  Given Ana's conversation has an unread message from Paula as the last one
  Then the tabs show the count of all conversations, of those with unread messages and of those whose last message came from the other side
  And "Sin leer" and "Por responder" show their count in the accent tone when it is above zero
  And choosing "Sin leer" or "Por responder" lists those conversations only
  And the counts do not change with the search
  And an empty filter says "Nada sin leer" or "Nada por responder"

Scenario: choosing a row keeps the list @FR-COM-006.5
  Given the list at 1280 px with the conversation beside it
  When Tomás chooses another row
  Then the address changes to /communication/direct/:id and the conversation changes
  And the list does not show a skeleton, rebuild its rows or lose its search and filter

Scenario: narrow screens alternate @FR-COM-006.5
  Given a window of 800 px
  Then /communication/direct shows the list alone
  And /communication/direct/:id shows the conversation alone, with "Conversaciones" to go back to the list

Scenario: list states @FR-COM-006.6
  Then the first load shows skeleton rows with avatar circles (a refresh keeps the rows)
  And a failed load shows "No se pudieron cargar las conversaciones" with "Reintentar"
  And a failed refresh keeps the rows
  And no conversations says "Aún no hay conversaciones."
```

## Implementation notes
- **One route.** `/communication/direct` and `/communication/direct/:id` were two route entries, so going from the bare list to a row built the page again and reloaded the list. They are now one entry with a `matcher` (`communication/direct-route.ts`) that consumes both URLs and gives `id` as a param for the second. Angular reuses a component when the route config is the same, and `withComponentInputBinding` just changes the `id` input. A parent route with `''` and `':id'` children was rejected: the page's component sits on the parent route and can't see its children's params without reading the router by hand. `direct-reports` is not matched (`direct-reports` is another segment).
- **Breakpoint** `md` (768) → `lg` (1024) for the page layout. From `lg` the list (`w-80`) and conversation sit side by side; below it the list is shown on the bare route and the conversation on `:id` (and while choosing a recipient), with a back link ("Conversaciones", `lg:hidden`) above the conversation. Before, the two stacked below 768 px.
- **List state.** `list` has no `defaultValue` any more: with it `hasValue()` was always true, so the old spinner never showed and a failure read as "Aún no hay conversaciones." `rows` (a `linkedSignal`) keeps the last rows loaded, so a polling reload or a reload after opening a conversation (which marks it read) keeps the rows on screen, and a failed refresh is silent. The skeleton and the error with *Reintentar* (`lib-empty-state color="warning"`, as in the channels list) show only before the first rows. The 15 s polling and the refresh effects are unchanged.
- **Search** is a local signal, not the URL-backed `tableQuery`: it looks in the counterpart's name, the student's, the subject and the inbox category with `normalizeSearch` (`libs/ui`, shared with the tables).
- **Filter** with the pill `uiTabs` (as the channels list). *Sin leer* = `unread > 0`; *Por responder* = `lastFromCounterpart`. **Counts follow the whole list, not the search**, as the channels list does (COM-005 BR .6). `tone="new"` (accent) on those two counts when above zero (BR .8).
- **`ui-person-row`** (`libs/ui`, `a[uiPersonRow], button[uiPersonRow]`): the host is the caller's own link or button, so `routerLink`, focus and the accessible name ("{counterpart} … Sobre {student} …", from the row's text) stay native. Inputs `name`, `subtitle`, `detail`, `preview`, `time`, `unread`, `selected` (`aria-current="page"` and the `bg-action-subtle` tint); slots: the avatar (`ui-avatar` / `ui-avatar-stack`), `[slot=accessory]` before the name (school icon) and `[slot=status]` (inbox status badge). Every text line is ellipsised; the unread badge reads "N sin leer" to screen readers.
- Tokens only; the search has its label; the tabs keep their roles.

## Layers touched
- [x] Prisma / Nest / OpenAPI: none (`lastFromCounterpart` and `unread` were already in `DirectConversationSummary`).
- [x] `libs/ui`: `person-row.ts` (+ spec, story `Patterns/PersonRow`), exported.
- [x] Web (`apps/web-dashboard`): `communication/direct.ts`, `communication/direct-route.ts`, `dashboard.routes.ts`.
- [x] Tests: Vitest (`direct.spec.ts`, `direct-route.spec.ts`, `person-row.spec.ts`); Playwright `apps/web-dashboard-e2e/src/communication/direct-list.after.spec.ts` (`@FR-COM-006.5`, `@FR-COM-006.6`).

## Out of scope for this slice
- The *Detalles* panel, the *Reportar* and *Preferencias* dialogs (S04) and the *Nuevo mensaje* dialog (S05).
- **Phone adoption of `ui-person-row`.** The phone's rows (`mob-row-avatar`, S02) are left as they are. If a later slice moves them to `ui-person-row`, these selectors in the phone e2e specs would change: `apps/web-dashboard-e2e/src/mobile/thread-avatars.after.spec.ts` (row avatar, corner avatar and crest) and the mobile Mensajes list specs that read row names.
- Server-side search; the list is searched in the browser, over what `GET direct` returns.

## Done checklist
- [x] Acceptance criteria pass: Vitest, and `direct-list.after.spec.ts` in the full e2e suite (447 passed, 1 conditional skip)
- [x] No list refetch on choosing a row (`direct.spec.ts`, "Direct list routing")
- [x] Tokens only; search labelled; `aria-current` kept
- [x] FRD slice table + `capabilities.md` updated
