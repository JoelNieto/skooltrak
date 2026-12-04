# MOB-003-S11 — People have faces, conversations get the whole screen

| | |
|---|---|
| **FRD** | [MOB-003](../frd/MOB-003-family-mobile-experience.md) |
| **Implements** | FR-MOB-003.18 · BR-MOB-003.1, .6 |
| **Status** | In progress |
| **Branch** | `feat/MOB-003-S11-personas` |
| **Estimate** | 2 days |
| **Source** | UI audit of the family app, 2026-12-04 (items 8, 9, 13) |

## User-visible outcome
As Paula, I see a teacher's initials wherever a teacher appears, I can write to a course's teacher from the course, a conversation fills the screen, and each Mensajes row says in a few words what it is about.

## Acceptance criteria
```gherkin
Scenario: a teacher is shown with initials
  When Paula opens Matemáticas 7° for Ana, or one of its assignments
  Then the teacher's card shows "TD" for Tomás Docente, as Mensajes does, instead of the school icon
  And a course without a teacher shows "Sin docente asignado" with a neutral avatar

Scenario: writing to the course's teacher
  Given Tomás accepts messages from guardians (his teacher profile's `acceptsParentMessages`, on by default)
  When Paula taps "Escribir" on the course's teacher card
  Then "Nuevo mensaje" opens on Ana and Tomás (as from an assignment, FR .15)

Scenario: a teacher who doesn't accept guardians' messages
  Given Tomás turned off messages from guardians
  And Paula has no conversation with him about Ana yet
  Then the course's teacher card has no "Escribir"
  But if Paula already has a conversation with him about Ana, "Escribir" reopens it (COM-004 BR .1–.3)
  And the server still refuses a new conversation with "Este docente no recibe mensajes nuevos de acudientes"

Scenario: a conversation fills the screen
  When Paula opens a direct conversation or a channel
  Then the bottom tabs are hidden and the message box sits at the bottom of the screen
  And back returns to the list with the tabs showing again

Scenario: a channel row's second line
  Given Paula has two children at one school
  Then the "Familias de Matemáticas" row's second line reads "Matemáticas 7° · Ana y Beto"
  And a group channel's row reads "7°A · Ana y Beto"
  And the school's name appears only when Paula has children at more than one school
  And with one child, the child's name is left out
```

## Layers touched
- [ ] Nest (`home/parent-courses.service.ts`): course detail returns `teacherUserId` and `canWrite`: the teacher's `acceptsParentMessages`, or an existing conversation with messages about that child, the same rule `communication/direct.service.ts` enforces (`TEACHER_NOT_ACCEPTING`). *Decided 2026-12-04: the card offers Escribir only when the teacher accepts messages from guardians.*
- [ ] Shared types (`ParentCourseDetail`): the new fields.
- [ ] Angular UI: `courses/course-detail.ts` and `courses/assignment.ts` reuse `messages/row-avatar.ts` for initials and add *Escribir* on the course card; `family/family-shell.ts` hides the tabs on `/messages/direct/:id` and `/messages/channels/:id` (and a course's *Canal* stays inside the course, with tabs); `messages/message-rows.ts` builds the shorter context line.
- [ ] Tests: backend unit for the new fields (another child's course still 404); mobile unit for the context line (one/two children, one/two schools); e2e `@FR-MOB-003.18` (initials, *Escribir*, no tabs in a conversation). `phone-feel.spec.ts` stays green.

## Out of scope for this slice
- Teacher photos (no profile pictures in the product yet).
- Typing indicators or message reactions.

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Wrong-child / wrong-role access still refused (existing tests stay green)
- [ ] Tap targets: `phone-feel.spec.ts` stays green
- [ ] Previewed on :4400 (and checked on a phone) before merge
- [ ] FRD slice table + `capabilities.md` updated
