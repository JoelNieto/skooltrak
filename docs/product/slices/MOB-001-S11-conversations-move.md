# MOB-001-S11 — Conversations move smoothly

| | |
|---|---|
| **FRD** | [MOB-001](../frd/MOB-001-mobile-app-foundation.md) |
| **Implements** | FR-MOB-001.20 |
| **Status** | In progress |
| **Branch** | `feat/MOB-001-S11-conversations-move` |
| **Estimate** | 1 day |
| **Source** | Motion audit of the family app, 2026-12-04 (item 6) |

## User-visible outcome
"As a guardian, when I open a conversation the tab bar slides away and the message box settles at the bottom, and when I send a message it rises into place and the conversation follows it."

## Acceptance criteria
```gherkin
@FR-MOB-001.20
Given Paula is on Mensajes
When she opens a conversation
Then the tab bar slides down out of view and the message box moves down with it (about 220 ms), instead of jumping
When she goes back
Then the tab bar slides back up

Given Paula is at the bottom of a conversation
When she sends a message
Then it rises and fades into place at the bottom
And the conversation scrolls smoothly to show it

Given Paula scrolled up to read older messages
When a reply arrives
Then the conversation doesn't scroll away from what she's reading

Given Paula's phone is set to reduce motion
Then the tab bar and the message box change at once, and a sent message appears without moving
```

## Layers touched
- [ ] Prisma, Nest, OpenAPI: none.
- [ ] apps/mobile, the frame (`family/family-shell.ts`): `.tabs-hidden` moves the tab bar with `transform: translateY(100%)` and a transition (today it is removed), and `--mob-composer-bottom` / `--mob-composer-pad` move the composer (`messages/composer.ts`) with it. Hidden tabs are taken out of the tab order and the accessibility tree (`inert`), as today.
- [ ] apps/mobile, conversations (`messages/direct-view.ts`, `messages/channel-feed.ts` replies): a message added after the first render gets an enter animation (Angular's `animate.enter` class, or a one-off class set on new ids); the view scrolls to it smoothly only when Paula was already at the bottom (within about 80 px).
- [ ] Check with S08: opening a conversation is a forward screen transition; the tab bar's own `view-transition-name` must not fight its slide.
- [ ] Tests: mobile unit for "was at the bottom" and which messages are new; e2e that the tab bar is hidden and not focusable in a conversation, and that a sent message ends up in view. Feel checked on a phone, with the keyboard open.

## As built
- The tab bar stays in the page and slides down (`transform`, 220 ms), then is hidden and `inert`; it slides back up on leaving. The composer's `bottom` transitions with it while both are on screen; opening a conversation creates the composer already at the bottom.
- New messages and replies (`[data-message]`, `[data-reply]`) rise and fade in as they are added (`message-in` in `styles.css`); reloads keep the ones shown.
- After sending, the page scrolls smoothly to its end only if it was within 80 px of it (`nearBottom`, `scrollToEnd` in `messages/direct-view.ts`). Replies that arrive don't scroll.
- Not covered: a conversation still opens at its top, not at its latest message.

## Out of scope for this slice
- Typing indicators, read receipts.
- Haptics on send (S12).

## Done checklist
- [ ] Acceptance criteria pass
- [ ] `people.spec.ts` and `messages.after.spec.ts` stay green
- [ ] Previewed on :4400 and checked on a phone (keyboard open) before merge
- [ ] FRD slice table + `capabilities.md` updated
