# MOB-006-S01 — Teachers get the app: Hoy with today's classes

| | |
|---|---|
| **FRD** | [MOB-006](../frd/MOB-006-teacher-mobile-experience.md) |
| **Implements** | FR-MOB-006.1, .2 · amends FR-MOB-001.8 |
| **Status** | Proposed |
| **Branch** | `feat/MOB-006-S01-teacher-hoy` |
| **Estimate** | 2–3 days |

## User-visible outcome
As Tomás, a teacher, I sign in to the Skooltrak app and see today's classes with whether I've taken attendance, instead of a screen telling me to use the web.

## Acceptance criteria
```gherkin
Scenario: a teacher signs in
  Given Tomás Docente has the TEACHER role and finished onboarding
  When he signs in to the app
  Then he sees the tabs "Hoy", "Horario", "Mensajes" and "Más"
  And he doesn't see the web-only screen

Scenario: today's classes
  Given Tomás teaches "Matemáticas 7° E2E" today at 8:40 a group with no attendance yet
  And the school's clock reads 9:00
  When he opens Hoy
  Then he sees "Matemáticas 7° E2E", the group, "8:40" and the room
  And the class reads "Sin lista"

Scenario: attendance already taken
  Given a list exists for that class today with 2 absences and 1 lateness
  Then the class reads "Lista tomada · 2 ausentes · 1 tarde"

Scenario: a day without classes
  Given Tomás has no classes today
  Then Hoy reads "Hoy no tienes clases"

Scenario: other roles still see the web-only screen
  Given Sofía Secretaría has the STAFF role
  When she signs in to the app
  Then she sees the web-only screen and no data

Scenario: another organization's data
  Given Tomás's active organization is "Org E2E"
  Then Hoy shows no class of another organization
```

## Layers touched
- [ ] Nest: none expected (`GET home/teacher/today?schoolId=` exists); confirm its slot states match FR-HOM-001.6 and that it answers in the active organization.
- [ ] `schoolId`: the teacher's only school in the active organization; a teacher at several schools gets the first (A–Z) until S11 adds the picker.
- [ ] `apps/mobile`: role gate (`TEACHER` → teacher shell), teacher tab routes, `teacher/hoy` screen from `home/teacher/today`, the bell placeholder hidden until S09.
- [ ] `libs/ui`: reuse the day-track and course cover components; no new component.
- [ ] Tests: mobile unit for the role gate and slot states; Playwright e2e `@FR-MOB-006.1 @FR-MOB-006.2` with the `teacher` and `staff` personas in the mobile viewport.

## Out of scope for this slice
- Opening attendance from a class (S02); Pendientes (S09); Horario (S03); Mensajes (S04).
- Choosing between several organizations or schools (S11).

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Other roles still get the web-only screen (test)
- [ ] `phone-feel.spec.ts` covers the teacher tabs
- [ ] FRD slice table + `capabilities.md` updated
