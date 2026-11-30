# COM-004-S06 — Inbox categories

| | |
|---|---|
| **FRD** | [COM-004](../frd/COM-004-parent-initiated-messages.md) |
| **Implements** | FR-COM-004.7 (category), .8 (shown to parents), .9 (filter), .12 (change), .16; BR-COM-004.13 |
| **Status** | In review |
| **Branch** | `claude/confident-ramanujan-qhosc0` |
| **Estimate** | 2–3 days |
| **Decided** | 2026-11-30: categories in v1 (Q4) |

## User-visible outcome
"As a parent I say what my question is about. As an admin I choose the categories and who gets each kind of question. As office staff I can filter by category and move a question that was filed in the wrong one."

## Acceptance criteria
```gherkin
Scenario: every school starts with five categories @FR-COM-004.16
  Then the parent picks from "Pagos y estado de cuenta", "Matrícula y documentos", "Horarios y calendario", "Transporte", "Otros"

Scenario: the admin manages them @FR-COM-004.16
  When the admin adds "Uniformes" with Sofía as default assignee and deactivates "Transporte"
  Then "Transporte" shows "Inactiva" and "Matrícula y documentos", which has a conversation, can't be deleted

Scenario: a category's questions go straight to its person @BR-COM-004.13
  When Paula asks about uniforms under "Uniformes"
  Then "Transporte" isn't offered, she sees "En atención" (never who)
  And Sofía sees it "Asignada automáticamente por categoría a Sofía Secretaría"

Scenario: staff filter and move @FR-COM-004.9 @FR-COM-004.12
  When Sofía filters "Uniformes" and moves the question to "Otros"
  Then the history shows "Sofía Secretaría cambió la categoría a Otros"

Scenario: rules @BR-COM-004.13
  Then deleting a category in use is 409, writing under an inactive one is 400, and office staff can't manage categories (403)
```

## Layers touched
- [x] Prisma migration `20261206120000_com004_inbox_categories`: table `school_inbox_categories` (`schoolId`, `name` unique per school, `position`, `active`, `defaultAssigneeUserId`); `DirectConversation.categoryId` (restrict delete; null for older conversations); `DirectInboxEvent.categoryId`; event `CATEGORY_CHANGED`.
- [x] Defaults are created the first time a school's categories are needed (`ensureInboxCategories`), which covers new schools and existing ones without touching school creation.
- [x] Nest: `InboxCategoriesService` (admin list / create / update / delete with the BR .13 rules); `DirectService` offers active categories to parents, requires one, auto-assigns to a default assignee who still handles the school (event without actor); `InboxService` category filter, `changeCategory`, `categoryOptions`, clears a removed handler's default assignments.
- [x] OpenAPI regenerated.
- [x] Angular: *Categorías de la bandeja* card on the school's *Bandeja* tab; the parent's *Categoría* select and the category on their threads; the staff category filter, the category in rows and header with *Cambiar categoría…*, history lines.
- [x] Tests: Nest unit (`inbox-categories.service.spec.ts` 6, `inbox.service.spec.ts` 5, `parent-direct.spec.ts` 2); Playwright `school-inbox.after.spec.ts` (4 more tests).

## Out of scope for this slice
- Categories shared across schools of an organization.
- Routing rules beyond one default assignee per category.

## Done checklist
- [x] Acceptance criteria pass
- [x] Wrong-role / other-school access refused (unit + e2e)
- [x] FRD slice table + `capabilities.md` updated
