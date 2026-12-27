# ASM-002-S02 — Admins close and reopen a period

| | |
|---|---|
| **FRD** | [ASM-002](../frd/ASM-002-period-and-year-closure.md) |
| **Implements** | FR-ASM-002.4, .5, .7, .8; BR-ASM-002.1 (*Cerrado*), BR-ASM-002.3 (grade writes), BR-ASM-002.8 (without the closed-year condition, which comes with S08), BR-ASM-002.13 |
| **Status** | In progress |
| **Branch** | `claude/intelligent-ride-6dfjz6` |
| **Estimate** | 3 days |

## User-visible outcome
"As a school admin, I see each period's state on the school's *Periodos* tab, I set how many days teachers have after a period ends, and I close a period so nobody can change its grades. If something has to be fixed, I reopen it with a reason, and every close and reopen is kept in the period's history."

## Rules
- **New permission** `Perm.CLOSE_PERIODS`, described as "Close and reopen grading periods".
  - Add it to `libs/auth` permissions and to `prisma/scripts/seed-roles-permissions.ts`.
  - Grant it to no default role except what `ORG_ADMIN` already gets (every permission).
- **State.** `PeriodState` gains `CLOSED`, which applies when the school has a `SchoolPeriodClosure` row for the period. `CLOSED` wins over the dates.
- **Closed means closed for grades** (BR .3). In a `CLOSED` period every grade write path guarded in S01 refuses **everyone**, admins included: **409** *"El periodo {nombre} está cerrado"*.
  - That includes unpublishing, which goes through `PATCH /grades`.
  - Habit evaluations and attendance come in S04.
- **Closing.**
  - Needs `CLOSE_PERIODS`.
  - The period must belong to the school's current year: **400** *"Solo se pueden cerrar periodos del año escolar actual"*.
  - It must have ended (today in the school's timezone > `endDate`): **409** *"El periodo {nombre} aún no ha terminado"*. Closing during the grace days is allowed; it ends the teachers' grace early.
  - Closing an already closed period: **409** *"El periodo {nombre} ya está cerrado"*.
  - On success it writes the closure row and a `CLOSE` event in one transaction.
  - The pre-close checklist is S03; S02 only asks for confirmation.
- **Reopening.**
  - Needs `CLOSE_PERIODS` and a reason of 3–300 characters, trimmed: **400** *"Indica el motivo (entre 3 y 300 caracteres)"*.
  - Reopening a period that isn't closed: **409** *"El periodo {nombre} no está cerrado"*.
  - On success it deletes the closure row and writes a `REOPEN` event with the reason, in one transaction. The state then follows the dates again: *En revisión*, or *Abierto* if the grace deadline is still in the future.
- **Grace days.**
  - `PATCH schools` accepts `gradeGraceDays`, an integer 0–60, with `MANAGE_SCHOOLS`: **400** *"Los días deben estar entre 0 y 60"*.
  - The new value applies right away to every period that isn't closed.
- **Tenancy.** The school must be in the caller's organization, otherwise **403**. The period must be one the school uses (`assertPeriodForSchool`), otherwise **400**.

## Acceptance criteria
```gherkin
Scenario: Admin sees period states on Periodos  @FR-ASM-002.5
  Given a school whose current year has a period that ended 10 days ago (5 grace days) and one in progress
  When an org admin opens the school page → Periodos
  Then the ended period shows "En revisión" and "Plazo para calificar: {fecha}"
  And the period in progress shows "Abierto"

Scenario: Admin closes a period  @FR-ASM-002.7 @BR-ASM-002.3
  Given the ended period is "En revisión"
  When the admin clicks "Cerrar periodo" and confirms
  Then the period shows "Cerrado" with "Cerrado por {nombre} el {fecha}"
  And the course's teacher sees the banner "Periodo cerrado el {fecha}" and a read-only gradebook
  And an admin saving a cell of that period gets 409 "El periodo … está cerrado"
  And an admin unpublishing a column of that period gets 409

Scenario: A period that hasn't ended can't be closed  @BR-ASM-002.3
  When the admin sends POST …/close for the period in progress
  Then the API answers 409 "El periodo … aún no ha terminado"

Scenario: Admin reopens with a reason  @FR-ASM-002.8 @BR-ASM-002.8
  Given the period is "Cerrado"
  When the admin clicks "Reabrir periodo" and enters "Corrección de nota de Ana"
  Then the period shows "En revisión" again
  And "Historial" lists the close and the reopen with who, when and the reason
  When the admin tries to reopen with the reason "ok"
  Then the API answers 400

Scenario: Grace days  @FR-ASM-002.4
  When the admin sets "Días para calificar después del cierre del periodo" to 0 and saves
  Then a period that ended yesterday shows "En revisión" and its teacher can't save grades

Scenario: Who may close  @BR-ASM-002.13
  Then a teacher sending POST …/close gets 403
  And an admin of another organization gets 403
  And a custom role holding CLOSE_PERIODS can close and reopen
```

## Layers touched
- [ ] Prisma: `SchoolPeriodClosure` (unique `[schoolId, periodId]`, FKs to school and period with cascade, `closedById` to user with SetNull) and `PeriodClosureEvent` (append-only, index `[schoolId, periodId, createdAt]`); one migration.
- [ ] Auth: `Perm.CLOSE_PERIODS` in `libs/auth` and the seed.
- [ ] Nest `periods/`:
  - the `CLOSED` state in `period-state.ts`, and `assertPeriodWritable` reading the closure row;
  - `close`, `reopen` and `history` endpoints in `periods.controller.ts` with `@RequirePermissions(Perm.CLOSE_PERIODS)`;
  - `GET periods/schools/:schoolId` adds `state`, `gradeDeadline`, `closedAt` and `closedBy { id, name }` per period;
  - `GET gradebook/:courseId` reports `CLOSED` and `closedAt`.
- [ ] Nest `schools/`: `gradeGraceDays` in the update DTO (0–60).
- [ ] OpenAPI → `bun run openapi`.
- [ ] Angular:
  - `admin/components/school-periods.ts`: state badges (*Abierto* success, *En revisión* warning, *Cerrado* neutral), deadline, closed-by line, *Cerrar periodo* confirm dialog, *Reabrir periodo* dialog with a reason, *Historial* dialog, and the grace days field;
  - gradebook: the *Cerrado* badge and banner *"Periodo cerrado el {fecha}"*.
- [ ] Tests:
  - Nest unit tests: close and reopen rules and messages, the `CLOSED` state on every S01 write path (admin 409), cross-tenant 403, teacher 403 on close and reopen;
  - Playwright tagged `@FR-ASM-002.4`, `.5`, `.7`, `.8`.

## Out of scope for this slice
- Pre-close checklist (S03).
- Habits and attendance (S04).
- Period edit protections (S05).
- The closed-year condition on reopening (S08).
- Deadline notices (S11).

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Cross-tenant / wrong-role access refused (test)
- [ ] FRD slice table + `capabilities.md` updated
