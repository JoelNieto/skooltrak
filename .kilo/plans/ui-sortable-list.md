# Plan: drag-and-drop reordering in `libs/ui` (`ui-sortable-list`)

Status: **Planned** (asked for on 2026-12-10, while building STO-001-S05). Not scheduled. It becomes a DSG slice when it is picked up.

## Why
Several lists are reordered with up/down buttons, one step at a time. They work, but moving an item five places takes five taps, and the lists don't feel direct. The lists:

| Where | Today | Code |
|---|---|---|
| Store categories (*Categorías* sheet) | up/down arrows, one `PATCH` per swap | STO-001-S05, `store-products-page` |
| Product sizes in the editor | list order by `sortOrder` | STO-001-S14 (planned) |
| Student emergency contacts | `moveContact(list, index, ±1)` | `apps/web-dashboard/src/app/students/student-emergency-contacts.ts:70` |
| Student health items | `position` | `apps/web-dashboard/src/app/students/student-health-editor.ts` |

`libs/ui` has no reorder primitive. `@angular/cdk` 22.2 is already a dependency (`package.json`), and nothing uses `@angular/cdk/drag-drop` yet.

## What to build
A `libs/ui` component, built on `@angular/cdk/drag-drop`, that every list above can use:

```html
<ui-sortable-list [items]="categories()" [itemLabel]="labelOf" (reordered)="move($event)">
  <ng-template uiSortableItem let-category>…row content…</ng-template>
</ui-sortable-list>
```

- **Output.** `reordered` emits `{ previousIndex, currentIndex }` once per drop. The component never mutates `items`: the caller applies the move (`moveItemInArray` on a copy) and saves.
- **Drag handle.** Each row gets a grip handle as a real `<button>` (icon `grip-vertical` from the `ui-icon` registry) with `aria-label="Mover {itemLabel}"`. Only the handle starts a drag, so inputs and switches in the row stay usable.
- **Keyboard.** CDK drag-drop has no keyboard support, so the component adds it:
  - focus the handle and press Space or Enter to pick the item up;
  - ↑/↓ move it;
  - Space or Enter drops it, and Esc puts it back;
  - a polite live region announces *"{item} tomado, posición 2 de 5"*, *"movido a la posición 3"*, *"{item} soltado en la posición 3"* and *"Movimiento cancelado"* (Spanish UI).
- **Fallback.** An optional `showStepButtons` input keeps up/down buttons next to the handle, for screens where dragging is awkward.
- **Touch.** It must work in `apps/mobile` (Capacitor). Use CDK's `cdkDragStartDelay` (about 200 ms) on touch, so scrolling the list doesn't start a drag. Targets are ≥ 44 px (FRD rule).
- **Look.** Semantic tokens only. The lifted row gets the raised surface and shadow tokens, and the drop slot gets a dashed `line` placeholder. Motion follows the reduced-motion setting: no animation when `prefers-reduced-motion`.
- **States.** `disabled` (no handles, for read-only views such as a manager's read-only list) and `busy` (handles disabled while a save is in flight).

## Tests and docs
- **Unit (Vitest, `@angular/cdk/testing`):**
  - keyboard pick, move, drop and cancel;
  - the emitted indexes;
  - `disabled` and `busy`;
  - the live-region text.
- **Storybook:**
  - `sortable-list.stories.ts` with plain rows, rows with a switch inside, step buttons, and disabled;
  - this follows the other components in `libs/ui/src/lib/ui/components/*.stories.ts`.
- **e2e:** each adopting slice drags with Playwright's `dragTo`. It also checks the keyboard path, which is the reliable one in CI.

## Adoption (one PR each, after the component ships)
1. Store categories: replace S05's arrows. The save stays one `PATCH` per moved category, or a batch endpoint if it's added then.
2. Product sizes in the S14 editor (if S14 ships first, it uses arrows and switches later).
3. Emergency contacts and health items (PPL-002): swap the arrow helpers for the component and keep their pure move helpers for tests.

## Size
About 1.5–2 days for the component, its keyboard layer, its specs and its stories. Each adoption takes about half a day.

## Open points (decide when scheduled)
- One `PATCH` per moved item, or a `PUT …/order` batch endpoint per list? A drag can move one item across many places, but only that item's position changes if positions are recomputed on the server.
- Should the step buttons stay visible by default on touch devices?
