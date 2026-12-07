# MOB-007-S01 — Students get the app: Hoy

| | |
|---|---|
| **FRD** | [MOB-007](../frd/MOB-007-student-mobile-experience.md) |
| **Implements** | FR-MOB-007.1, .2 · BR-MOB-007.1, .2, .7 · amends FR-MOB-001.8 |
| **Status** | Proposed |
| **Branch** | `feat/MOB-007-S01-student-hoy` |
| **Estimate** | 2–3 days |

## User-visible outcome
As Ana, a student, I sign in to the Skooltrak app and see the class I'm in now, the next one, and the work I have due, instead of a screen telling me to use the web.

## Acceptance criteria
```gherkin
Scenario: a student signs in
  Given Ana E2E has the STUDENT role and finished onboarding
  When she signs in to the app
  Then she sees the tabs "Hoy", "Tareas", "Canales" and "Más"
  And she doesn't see the web-only screen

Scenario: now and next
  Given Ana's group has "Historia 10° E2E" from 8:40 to 9:20 and the school's clock reads 9:00
  When she opens Hoy
  Then she sees "Ahora" with "Historia 10° E2E", "termina a las 9:20", the teacher and the room
  And the next class below it

Scenario: work due
  Given an assignment of her group due tomorrow that she hasn't handed in
  Then Hoy lists it as "Pendiente" with its course and due date
  And an assignment of another group doesn't appear

Scenario: quizzes open on the web
  Given a quiz of her course is open now
  Then Hoy lists it with its closing time
  And "Comenzar" opens it in the phone's browser

Scenario: no direct messages
  Then the app shows no direct inbox and no "Escribir"
  And it never calls a communication/direct endpoint for Ana
```

## Layers touched
- [ ] Nest: none expected (`GET home/student/today`, `GET home/student/work` exist); confirm both answer only for the caller's own records.
- [ ] `apps/mobile`: role gate (`STUDENT` → student shell), student tab routes, `student/hoy` screen; *Comenzar* opens the web quiz URL through MOB-004's link builder.
- [ ] Tests: mobile unit for the role gate; Playwright e2e `@FR-MOB-007.1 @FR-MOB-007.2` with the `student` persona in the mobile viewport, including a check that no `communication/direct` request is made.

## Out of scope for this slice
- Tareas, Canales, Más contents (S02–S06); store age-rating decision (open question, blocks the store release, not this slice).

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Another student's data refused (existing tests stay green)
- [ ] `phone-feel.spec.ts` covers the student tabs
- [ ] FRD slice table + `capabilities.md` updated
