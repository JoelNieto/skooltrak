# MOB-003-S14 — Más is the family's menu

| | |
|---|---|
| **FRD** | [MOB-003](../frd/MOB-003-family-mobile-experience.md) |
| **Implements** | FR-MOB-003.21 · FR-MOB-003.12 (Pagos later) |
| **Status** | In progress |
| **Branch** | `feat/MOB-003-S14-mas` |
| **Estimate** | 1 day |
| **Source** | UI audit of the family app, 2026-12-04 (items 14) |

## User-visible outcome
As Paula, Más lists every screen the family app has that isn't a tab, so I can find Tareas and Notificaciones without going through another screen.

## Acceptance criteria
```gherkin
Scenario: the family's screens
  When Paula opens Más
  Then she sees "Tareas", "Horario de clases" and "Notificaciones" (with its unread count) as rows at the top
  And "Tareas" and "Horario de clases" open on the child she last chose (Inicio's remembered child, else the first)
  And below them, her name, email, school, the version, "Cerrar sesión" and "Eliminar mi cuenta", as today

Scenario: Pagos when finances arrive
  Given FIN-001's family pages ship in the app
  Then "Pagos" joins the rows (FR .12), only with VIEW_FINANCIALS
```

## Layers touched
- [ ] Angular UI (`account/account.ts`): the screens' rows; the remembered child comes from Inicio's storage (FR .3).
- [ ] Tests: mobile unit for the rows and the remembered child; e2e `@FR-MOB-003.21` (open each row); `phone-feel.spec.ts` covers Más already.

## Out of scope for this slice
- Pagos itself (FIN-001).
- Settings such as notification preferences.

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Wrong-child / wrong-role access still refused (existing tests stay green)
- [ ] Tap targets: `phone-feel.spec.ts` stays green
- [ ] Previewed on :4400 (and checked on a phone) before merge
- [ ] FRD slice table + `capabilities.md` updated
