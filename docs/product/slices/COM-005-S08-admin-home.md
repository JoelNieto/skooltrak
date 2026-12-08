# COM-005-S08 — *Lo último en canales* with reading figures

| | |
|---|---|
| **FRD** | [COM-005](../frd/COM-005-channels-redesign.md) |
| **Implements** | FR-COM-005.18; BR-COM-005.8 |
| **Status** | Ready for review (#224) |
| **Branch** | `claude/COM-005-S08-admin-home` |
| **Estimate** | 1 day |
| **Design** | [Canales — rediseño, composer y vista en inicio](https://claude.ai/artifact/RpAfe8gMEHeKj3eN5mi1Ts) |

## User-visible outcome
"As a school admin, my home shows how the last three posts landed: who read, who confirmed and what is waiting."

## Acceptance criteria
```gherkin
Scenario: manager rows @FR-COM-005.18 @BR-COM-005.8
  Given an admin and three recent posts, one confirmed by 402 of 640 with 512 reads
  When they open the home
  Then "Lo último en canales" lists 3 posts
  And that row shows "512 de 640 leyeron" with a meter and "402 confirmaron"
  And a post with waiting replies shows "{n} por responder"
```

## Layers touched
- [ ] Nest `recent()`: `stats` and `toAnswer` for posts in channels the caller manages.
- [ ] Angular: `recent-channel-posts.ts` manager variant; `home.ts` passes `take=3`.
- [ ] Tests: Playwright `home/admin-channel-posts.after.spec.ts`.

## Out of scope for this slice
- Teacher home (HOM-001 FR .42 removed the card).

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Cross-tenant / wrong-role access refused (test)
- [ ] OpenAPI client regenerated (if the API changed)
- [ ] Storybook stories for new `libs/ui` pieces
- [ ] FRD slice table + `capabilities.md` updated
