# COM-005 — Channels redesign: list, composer and home previews

| | |
|---|---|
| **Status** | Ready (proposed answers to Q1–Q4 to confirm while S01 is built) |
| **Context** | COM — Communication (see [capabilities](../capabilities.md#com-communication)) |
| **Owner** | — |
| **Last updated** | 2026-12-07 |
| **Related** | Approved designs: [Canales — rediseño, composer y vista en inicio](https://claude.ai/artifact/RpAfe8gMEHeKj3eN5mi1Ts) (approved 2026-12-07) · Redesigns the UI of [COM-003](COM-003-channels-and-direct.md) (no rule of it changes) · Home cards of [HOM-001](HOM-001-persona-home-dashboards.md) FR .36 (admin) and the student and parent homes · Composer footer leaves room for the urgency of [MOB-002](MOB-002-notifications-and-live-updates.md) FR .7 · Code: `apps/web-dashboard/src/app/communication/{channels,channel,channel-replies,recent-channel-posts}.ts`, `libs/ui/src/lib/ui/components/{thread-composer,text-editor,editor-menu,message-text}.ts`, `apps/dashboard-backend/src/app/communication/channels.service.ts` |

## 1. Problem & outcome
COM-003 shipped channels with the minimum UI. Four problems came out of the 2026-12-07 audit:

1. **The channels list doesn't help a manager decide where to go.** It splits channels only into *Canales que administras* and *Tus canales*. A row shows a generic megaphone, the scope label and the last post preview, but not who the channel reaches, who can reply, how the last post was read, or which posts still wait for confirmations. Archived and closed channels sit in the same list.
2. **Posts are written in a plain `textarea`.** Staff can't mark what matters (a date, a list of things to bring), and the box doesn't say how many people the post will reach. The confirmation checkbox sits apart from *Publicar*.
3. **The rich editor that exists (`lib-text-editor`, Tiptap) is unfit for messages and has defects of its own:** a fixed placeholder (*"Escribe algo..."*) that ignores the input, spellcheck turned off (bad for Spanish), a font outside the system (*Google Sans Text*), fixed `oklch` colours in its table styles, daisyUI classes (`textarea`, `tooltip`) with no styles behind them, 14 ungrouped toolbar buttons (H1–H5, highlight, code, tables), a `disabled` state that never reaches the editor, and `onTouched` firing on every key. And `MessageText` never reads formatting, so any style written in it would be lost when shown.
4. **Home previews are a list of plain cards.** Admins can't see how a post landed; parents and students see *"Por confirmar"* as a badge but have to open the channel to confirm.

After this ships:

- Managers find their channels grouped by level, filter to what needs them (*Por responder*, *Falta confirmar*), and see each channel's reach and last post's reading at a glance.
- Everyone writes posts and replies in one composer, **`lib-composer`**, with a short set of formats (bold, italic, lists, links) stored as text and shown the same on web and phone.
- Managers see, per post, read and confirmed meters and who is missing. Members confirm from the post's footer.
- The admin home shows how the latest posts landed; families confirm a post from their home page.

**Success metric:** the share of posts that ask for confirmation and reach ≥ 90 % of their audience confirmed within 48 h rises from today's baseline; secondary: the median age of *por responder* replies (BR-COM-003.12) drops.

## 2. Personas & access
No new permission. Everything reuses COM-003's.

| Persona | Can | Permission | Scope |
|---|---|---|---|
| School admin | Everything below for every channel of the organization; the admin home card with read and confirmation figures | `COMMUNICATION_CHANNELS`, `COMMUNICATION_VIEW`; home: `VIEW_SCHOOL_DASHBOARD` | Organization |
| Teacher | The grouped, filterable list and the redesigned channel page for the channels they manage (BR-COM-003.2, .3); write posts and replies with `lib-composer` | `COMMUNICATION_CHANNELS`, `COMMUNICATION_VIEW` | Own courses and related groups |
| Parent | The redesigned channel page as a member; confirm from the post footer or from home; the home card for the child chosen on the parent home | `COMMUNICATION_VIEW` | Linked children (BR-HOM-001.9) |
| Student | Same as a parent, for themselves | `COMMUNICATION_VIEW` | Self |

## 3. Functional requirements

### Formatted text
- **FR-COM-005.1**: Posts, replies and direct messages show **bold**, *italic*, bulleted and numbered lists and links written in the message's text (BR .1). Assignment chips (ACA-003) keep working inside formatted text. This applies on the web and in the mobile app.
- **FR-COM-005.2**: Every plain-text preview of a message (channels list, home cards, mobile push and digest, the *Esperan tu respuesta* panel) shows the text without its format markers (BR .2).

### Composer
- **FR-COM-005.3**: A manager writes a post in **`lib-composer`** (post size). At rest it is one line with the author's initials and *"Escribe un aviso para {channel}…"*. It expands on focus, and stays expanded while it holds a draft.
- **FR-COM-005.4**: The expanded composer has a toolbar in three groups: *Negrita*, *Cursiva* · *Lista*, *Lista numerada*, *Enlace* · *Asignación*. Each button shows its state (`aria-pressed`). Ctrl/⌘+B, +I and +K do the same as the buttons. *Asignación* types `#` and opens the existing suggestions (ACA-003 FR .8). Text pasted from elsewhere keeps only these formats (BR .3).
- **FR-COM-005.5**: *Vista previa* shows the draft exactly as members will see it (FR .1), and switches back to editing.
- **FR-COM-005.6**: The footer holds, in this order: the *"Pedir confirmación de lectura"* switch, the reach (*"Llega a 31 estudiantes y 54 acudientes"*, BR .4), the shortcut hint *"Ctrl + Enter"*, and *Publicar*. Ctrl/⌘+Enter publishes. MOB-002-S02 adds its urgency choice to this footer, left of *Publicar*.
- **FR-COM-005.7**: If publishing fails, the draft and the switch stay as they were, with the error shown above the footer. The composer clears only after the server saved the post.
- **FR-COM-005.8**: Replies (channel replies, direct messages, the school inbox) use `lib-composer` in reply size: one rounded box that grows up to 6 lines, an *Aa* button that shows the same toolbar above it, and a round send button. On desktop Enter sends and Shift+Enter adds a line; on touch devices Enter adds a line and only the button sends (as `mob-composer`, BR-MOB-003.9). It replaces `lib-thread-composer`.
- **FR-COM-005.9**: Above a reply box, one line says who will see the reply: *"Tu respuesta solo la ven los docentes del canal"* (member in a `PRIVATE` channel), *"Todos los miembros del canal ven tu respuesta"* (`PUBLIC`), *"Conversación privada con {member} · solo la ven {member} y los docentes del canal"* (manager in a member's private conversation).

### Channels list
- **FR-COM-005.10**: The list (`/communication/channels`) groups channels by level, in this order: *Grupos*, *Cursos*, *Preguntas de asignaciones*, *Planes de estudio*, *Escuela*, *Organización* (BR .5). Empty groups are hidden. Within a group, the newest post first.
- **FR-COM-005.11**: Above the list, a search box filters by channel name or target (client-side), and a segmented filter shows *Todos*, *Por responder*, *Falta confirmar* and *Archivados*, each with its count (BR .6). *Por responder* and *Falta confirmar* show only to managers. Archived and closed channels appear only under *Archivados*.
- **FR-COM-005.12**: Each row shows:
  - the level tile (BR .7);
  - the channel's name, the assignment key in mono for `ASSIGNMENT` channels, and *"{n} sin leer"* for members;
  - one meta line: level · target · audience · who may reply and how (*"Responden acudientes, en privado"*, *"Solo avisos"*);
  - the last post as *"{author}: {preview}"*, or *"Sin publicaciones todavía"*;
  - on the right: its time, *"{n} por responder"* (managers), a read meter *"Leído {read} de {audience} · Confirmado {confirmed}"* for the last post (managers), and *"Cierra el {date}"* for open assignment channels.
- **FR-COM-005.13**: Managers see a side panel **"Esperan tu respuesta"** with the 3 oldest replies waiting for an answer across their channels (channel, author, preview, age; ages over 24 h in `accent-text`), and *"Ver las {n}"*, which applies the *Por responder* filter. Below it, **"Falta confirmar"** lists up to 5 posts from the last 30 days that ask for confirmation and aren't confirmed by their whole audience, with *"{confirmed} de {audience}"*, and the line *"Quien no confirme recibe un recordatorio por correo a las 24 horas."* (BR-COM-003.15). Panels with nothing to show are hidden.

### Channel page
- **FR-COM-005.14**: On screens ≥ 1024 px, the channel page has a rail of the caller's channels on the left (tile, name, level or key and close date, unread or *por responder* count), with the current one selected and *"Todos los canales"* on top. Below 1024 px the rail is hidden and the breadcrumb leads back.
- **FR-COM-005.15**: The header shows the level tile, the name, and chips for level and target, reach (*"31 estudiantes · 54 acudientes"*, managers) and reply rules, plus *Miembros* and *Configurar* for managers. For assignment channels the key and *"Cierra el {date}"* join the chips.
- **FR-COM-005.16**: For managers each post has a footer with a *Leído* meter (`brand`) and, when it asks for confirmation, a *Confirmado* meter (`success`), each with *"{n} de {audience}"*; *"Ver quién falta ({n})"*, which opens the receipts list filtered to members who haven't read or confirmed; and the replies button: *"{n} conversaciones"* (`PRIVATE`) or *"{n} respuestas"* (`PUBLIC`), with *"{n} por responder"* for that post (BR .8). A post that asks for confirmation shows the *"Pide confirmación"* chip in its header.
- **FR-COM-005.17**: For members, a post that asks for confirmation and isn't confirmed has a footer with *"{author} pide que confirmes que lo leíste."* and a full-width *Confirmar lectura* button on phones. Once confirmed it reads *"Confirmaste el {date}, {time}"* in `success`. Unread posts show *Nuevo*. In a `PRIVATE` channel, a member with replies sees *"Tu conversación con {author} ({n})"*.

- **FR-COM-005.22**: *Miembros* opens the channel's members page (managers only): the students and parents with an account the channel reaches now, the same people as the reach counts (BR .4). Tabs *Todos*, *Estudiantes*, *Acudientes* with counts (a side the channel doesn't address has no tab), a search by name or child's name, and per row the member's name with *Estudiante · {group}* or *Acudiente de {children}*. The audience is still edited in *Configurar*. *(Added 2026-12-08, after the design was approved; no artboard.)*

### Home previews
- **FR-COM-005.18**: The admin home's *"Lo último en canales"* (HOM-001 FR .36) shows the 3 latest posts of the channels the admin manages. Each row has the level tile, channel name, author and time, a two-line preview, the read meter *"{read} de {audience} leyeron"*, *"{confirmed} confirmaron"* when asked, and *"{n} por responder"* (BR .8). *Ver canales* leads to the list.
- **FR-COM-005.19**: The student and parent homes show **"Avisos de la escuela"**. On the parent home it covers only the channels of the child chosen in the switcher (HOM-001 FR .18; BR .9). The newest post from the last 30 days that asks for confirmation and that the caller hasn't confirmed comes first, highlighted, with *"Necesita tu confirmación"*, its channel and time, the preview, and two actions: *Confirmar lectura* (confirms in place, COM-003 FR .8) and *Abrir el aviso*. Then the rest of the 5 latest posts, with an unread dot and a bolder channel name when unread. *Ver todos* leads to the list.
- **FR-COM-005.20**: The teacher home keeps no channels card (HOM-001 FR .42).

### Forms editor
- **FR-COM-005.21**: `lib-text-editor` (assignment details, quiz questions and options, grade comments) is fixed and restyled: it honours `placeholder`, has spellcheck on, uses Geist and design tokens only, drops the daisyUI classes, groups its toolbar (text · lists · headings 2–3 · quote) and drops H1, H4, H5, highlight and code, applies `disabled` to the editor (`setEditable`), and calls `onTouched` on blur.

## 4. Business rules
- **BR-COM-005.1**: **Format subset**, written in the message's `body` as text (no schema change):
  - `**bold**` and `*italic*` (also `_italic_`), only when the markers are paired within one line and touch the text inside them (`2 * 3 * 4` stays as typed);
  - lines starting with `- ` or `* ` form a bulleted list, and lines starting with `1. `, `2. ` … a numbered one;
  - `[text](url)` and bare URLs become links, only for `https:`, `http:` and `mailto:`. Anything else stays text;
  - a backslash before a marker shows it literally (`\*`);
  - nothing else is read: no headings, quotes, code, tables, images or HTML. `MessageText` builds Angular nodes from tokens, never an HTML string, and keeps whitespace and line breaks as today.
  - Links open in a new tab with `rel="noopener noreferrer"`. A bare link shows its host and path without the scheme.
- **BR-COM-005.2**: **Plain previews.** One shared function in `libs/shared`, `plainText(body)`, removes the markers of BR .1 (keeping each link's text), and every preview and notification uses it before cutting to length (`preview()` in `channels.service.ts`, MOB-002 push and digest). The confirmation reminder email still never copies the post (BR-COM-003.15).
- **BR-COM-005.3**: **The editor writes only the subset.** `lib-composer` uses Tiptap with bold, italic, bulleted and numbered lists, link and the `#` suggestion, and nothing more. It serializes to the BR .1 text and reads it back. Pasted HTML is reduced to the subset; other formatting becomes plain text. Body limits are unchanged (posts 10,000 characters, replies and direct messages 5,000), counted on the stored text.
- **BR-COM-005.4**: **Reach.** *"Llega a {s} estudiantes y {p} acudientes"* uses the channel's current audience (BR-COM-003.4, .10): `s` = students with an account in the audience when `audienceStudents`, `p` = parents with an account when `audienceParents`. A side with no audience is left out (*"Llega a 58 estudiantes"*). Managers only.
- **BR-COM-005.5**: **Groups.** `CLASS_GROUP` → *Grupos*, `COURSE` → *Cursos*, `ASSIGNMENT` → *Preguntas de asignaciones*, `STUDY_PLAN` → *Planes de estudio*, `SCHOOL` → *Escuela*, `ORGANIZATION` → *Organización*. The order puts the levels closest to the classroom first. A parent's list across organizations (MOB-003 BR .2) adds the school's name to the meta line when the caller has channels in more than one organization.
- **BR-COM-005.6**: **Filter counts.** *Todos*: channels not archived or closed. *Por responder*: open channels with `toAnswer > 0` (BR-COM-003.12). *Falta confirmar*: open channels with at least one post of the last 30 days that asks for confirmation and has `confirmed < audience`. *Archivados*: archived or closed (BR-COM-003.11). 30 days matches the reminder window (BR-COM-003.15).
- **BR-COM-005.7**: **Level tile.** A 44 px rounded square (36 px in compact lists). `COURSE` and `ASSIGNMENT` channels use their course's colour and icon (ACA-001-S01 `course-appearance`). Other levels use fixed tokens with the target's initials: `CLASS_GROUP` teal, `STUDY_PLAN` violet, `SCHOOL` and `ORGANIZATION` `brand`. Tile colours come from the `course-*` tokens; no raw palette colours.
- **BR-COM-005.8**: **Per-post *por responder*.** The count of BR-COM-003.12 applied to one post: in `PRIVATE`, that post's member conversations whose latest reply is from the member; in `PUBLIC`, the member replies under the post newer than its latest manager reply. Managers only; members get `0`. The channel's `toAnswer` stays the sum.
- **BR-COM-005.9**: **Home scope for parents.** `GET channels/recent?studentId=` returns only posts of channels whose audience includes that child as seen by a parent: channels at the child's organization, school, plan, group, courses and assignments with `audienceParents`. The child must be linked to the caller (`403 No puedes ver la información de este estudiante`, BR-HOM-001.9). Without `studentId`, the endpoint behaves as today.
- **BR-COM-005.10**: **Accent stays "new".** `accent` (Runner Orange) marks only unread and waiting things: unread counts, *Nuevo*, *por responder*, *Necesita tu confirmación*. Closing dates use `warning`, read meters `brand`, confirmations `success`. Colour never carries meaning alone; each state has its word.

## 5. Data
- **No migration.** Formatting lives in the existing `body` text.
- `ChannelSummary` gains, for managers (`null` for members): `reach` (counts, BR .4; the same field as `ChannelDetail`) and `lastPost: { author: CommPerson | null; requiresConfirmation: boolean; stats: ChannelPostStats } | null`; for everyone: `lastPostAuthor` (FR .12), `courseColor`, `courseIcon` (`COURSE` and `ASSIGNMENT`), `schoolName` (BR .5, `null` for organization channels), and `unconfirmedPosts` (managers, `0` for members, BR .6). `lastPostPreview` becomes `plainText()` (BR .2).
- `ChannelDetail` gains `reach: { students: number | null; parents: number | null } | null` for managers (`null` for members; a side is `null` when the channel has no audience of that kind, BR .4). It is not named `audienceStudents` / `audienceParents`: those are already the channel's on/off settings.
- `ChannelPost` gains `toAnswer: number` (managers, BR .8) and `conversations: number` (managers, `PRIVATE` channels: the member conversations under the post, for *"{n} conversaciones"*; `replyCount` counts every reply). Members get `0` for both.
- `RecentChannelPost` gains `channelScope`, `courseColor`, `courseIcon`, `targetName`, and for managers `stats: ChannelPostStats` and `toAnswer`.
- New read model `ChannelAttention` for the side panel: `{ toAnswer: { total, items: [{ channelId, channelName, postId, threadUserId, author, preview, createdAt }] }, unconfirmed: [{ channelId, channelName, postId, preview, confirmed, audience, createdAt }] }`.
- Tenancy and performance: audience counts use the grouped audience query already used for read counts (COM-003 §8), one per page, not one per channel.

## 6. API surface
All under `/api/v1/communication`. Existing endpoints keep their permissions and gain the fields of §5.

| Method & path | Purpose | Permission | FRs |
|---|---|---|---|
| `GET channels` | List with reach, last post stats, tile data, `unconfirmedPosts` | `COMMUNICATION_VIEW` | .10–.12 |
| `GET channels/attention?take=3` | **New.** *Esperan tu respuesta* + *Falta confirmar* for managers (members get empty lists) | `COMMUNICATION_CHANNELS` | .13 |
| `GET channels/:id` | Detail with reach and per-post `toAnswer` | `COMMUNICATION_VIEW` | .15–.17 |
| `GET channels/:id/members` | **New.** The students and parents with an account the channel reaches (managers of the channel) | `COMMUNICATION_CHANNELS` | .22 |
| `GET channels/recent?take=&studentId=` | Gains `studentId` (BR .9) and manager stats | `COMMUNICATION_VIEW` | .18 .19 |
| `POST channels/:id/posts/:postId/confirm` | Unchanged; now also called from home | `COMMUNICATION_VIEW` | .19 |

Events / side effects: none new. MOB-002 push and digest use `plainText()` (BR .2).

## 7. UX
- Designs: list (artboard 1), open channel with the composer (2), composer before / after (3), home cards (4), member on a phone (5) in the [approved canvas](https://claude.ai/artifact/RpAfe8gMEHeKj3eN5mi1Ts).
- **New `libs/ui` pieces, each with Storybook stories:** `lib-composer` (sizes `post` and `reply`; states at rest, writing, preview, sending, error, disabled), `lib-format-toolbar`, `ui-channel-tile`, and a `switch` look for `uiCheckbox`. The filter reuses `ui-tabs` with a pill variant (added if missing). Reuse `ui-meter` (HOM-001-S02) for every meter.
- `lib-thread-composer` is removed once S03 lands; `MessageText` gains formatting (S01).
- States: list loading (skeleton rows), error with *Reintentar*, empty per filter (*"Nada por responder"*, *"Todo confirmado"*, *"No hay canales archivados"*), search with no match (*"Ningún canal coincide con «{q}»"*).
- Message text uses `type-body-lg` (18/28 on phones, 17/28 on desktop) per the design system; dense lists stay at 14 px.

## 8. Non-functional
- **Security:** BR .1 is the only place message text becomes markup, and it never produces HTML. Unit tests cover `javascript:` and `data:` links, nested and unpaired markers, and very long lines.
- **Privacy:** message bodies stay out of logs (COM-003 §8). Previews are cut after `plainText()`.
- **Accessibility:** toolbar is a `role="toolbar"` with arrow-key navigation and `aria-pressed`; the switch is a real checkbox; the filter is a tablist; targets ≥ 44 px on phones; meters carry their numbers in text.
- **Performance:** `GET channels` stays one grouped query per figure for the page, p95 ≤ 500 ms for a teacher with 30 channels; `GET channels/attention` ≤ 300 ms.
- **Mobile app:** S01 ships the formatted `MessageText` to `apps/mobile` (channel feed, direct view) in the same release, so phones never show raw markers.

## 9. Out of scope
- Attachments, scheduling and editing posts (COM-003 §9).
- A formatting toolbar in `mob-composer`; phones read formatting but write plain text for now (Q2).
- Showing the author's role (*Consejera*, *Docente*) next to their name (Q3); the design shows it, but `CommPerson` has only `id` and `name`.
- Channel-post urgency and push (MOB-002-S02); this FRD only leaves its place in the composer footer.

## 10. Open questions
- [ ] **Q1 — Existing posts with asterisks.** Posts written before S01 that contain paired `*` or `_` will now show as italic or bold. **Proposed:** accept it (the pairing rule of BR .1 keeps accidents rare) and run a one-off count on production before S01 ships to confirm.
- [ ] **Q2 — Formatting from the phone.** Should `mob-composer` get the toolbar when teachers post from the mobile app (MOB-006)? **Proposed:** not now; revisit with MOB-006.
- [ ] **Q3 — Author role label.** Show *"· Docente"*, *"· Dirección"* after the author's name? Needs a role or title on `CommPerson`. **Proposed:** defer to its own slice.
- [ ] **Q4 — Home on the admin side.** The design shows 3 posts on the admin home and 5 on family homes. **Proposed:** keep those numbers.

## 11. Slices
| Slice | Title | FRs | Status |
|---|---|---|---|
| [COM-005-S01](../slices/COM-005-S01-formatted-text.md) | Formatted text in messages (web + mobile) and plain previews | .1 .2, BR .1 .2 | Done (#213) |
| [COM-005-S02](../slices/COM-005-S02-post-composer.md) | `lib-composer` for posts: toolbar, preview, reach, confirmation switch | .3–.7, BR .3 .4 | Done (#216) |
| [COM-005-S03](../slices/COM-005-S03-reply-composer.md) | `lib-composer` for replies and direct messages, who-sees-this line | .8 .9, BR .3 | In review (#217; reaches main with #218) |
| [COM-005-S04](../slices/COM-005-S04-channels-list.md) | Channels list grouped by level, search, filters, rich rows | .10–.12, BR .5–.7 .10 | In review (#218) |
| [COM-005-S05](../slices/COM-005-S05-attention-panel.md) | *Esperan tu respuesta* and *Falta confirmar* panel | .13, BR .6 | In review (#219) |
| [COM-005-S06](../slices/COM-005-S06-channel-page.md) | Channel page: rail, header, per-post meters and *por responder*, member footer | .14–.17, BR .7 .8 | In review (#220) |
| [COM-005-S07](../slices/COM-005-S07-family-home.md) | *Avisos de la escuela* on student and parent homes, confirm in place | .19 .20, BR .9 | In review (#221) |
| [COM-005-S08](../slices/COM-005-S08-admin-home.md) | *Lo último en canales* on the admin home with reading figures | .18, BR .8 | Proposed |
| [COM-005-S09](../slices/COM-005-S09-forms-editor.md) | `lib-text-editor` fixes and restyle for forms | .21 | Proposed |
| [COM-005-S10](../slices/COM-005-S10-channel-members.md) | Channel members page | .22, BR .4 | In review (#222) |
