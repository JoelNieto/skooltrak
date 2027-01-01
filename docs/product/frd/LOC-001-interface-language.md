# LOC-001 — Interface language (Spanish / English)

| | |
|---|---|
| **Status** | Ready (2026-12-27) |
| **Context** | LOC — Localization (see [capabilities](../capabilities.md#loc-localization)) |
| **Owner** | — |
| **Last updated** | 2026-12-27 |
| **Related** | `libs/auth` (`auth-session.controller.ts`, `organizations/`, `email/templates.ts`) · `apps/web-dashboard/src/app/profile.ts`, `core/theme.service.ts`, `admin/admin-nav.ts` · `apps/mobile` · [MOB-002](MOB-002-notifications-and-live-updates.md) · [IAM-001](IAM-001-org-invitation-onboarding.md) · `.kilo/plans/1787920818475-school-communication-platform.md` (planned the same rule: no choice = organization default) |

## 1. Problem & outcome
Skooltrak only speaks Spanish. Its copy is written directly in the code of the apps and the API, and there is no translation layer. Bilingual and international schools have families, students and teachers who read English better, and today they can't use the product in it.

When this ships, each organization chooses a default language, Spanish or English. Each person can choose their own instead. The screens, error messages, notifications, emails and pushes then follow that choice, in the web dashboard first and in the mobile app after it. Content that people write (messages, assignments, course names) stays as they wrote it.

**Success metric:** in organizations whose default is English, fewer than 10 % of active users switch back to Spanish within 30 days of the web dashboard being fully translated.

### Decisions (2026-12-27)
| # | Decision |
|---|---|
| D1 | Web dashboard and mobile app are in scope, web first. The platform admin console (`web-admin`) is not. |
| D2 | The school admin sets the organization default, in the web dashboard. Nothing is added to `web-admin`. |
| D3 | API errors, in-app notifications, emails and pushes are also translated. |
| D4 | Signed-out pages use the browser's language and show an ES/EN switch that the device remembers. |
| D5 | English is available to everyone from the first slice. Screens not translated yet stay in Spanish until their slice ships. |
| D6 | People who never chose a language follow the organization default, including when it changes later. |
| D7 | English uses US formats. Spanish formats are unified on `es-PA`. |
| D8 | Receipts, grade reports and CSV exports use the language of the person who opens or exports them. |
| D9 | The ES / EN switch only affects signed-out pages. After sign-in, a user with no saved choice sees the organization default. |
| D10 | Account and onboarding errors that answered 500 and hid their message get their real 4xx status (2026-12-28). |

## 2. Personas & access
| Persona | Can | Permission | Scope |
|---|---|---|---|
| Everyone signed in (school admin, teacher, office staff, student, parent) | Choose their own interface language, or go back to the organization's | None beyond being signed in | Self |
| School admin | Set the organization's default language | `Perm.MANAGE_SCHOOLS` (existing; seeded only for `ORG_ADMIN` and `SYSADMIN`) | The caller's active organization |
| Prospective user (no organization yet) | Choose their own language during onboarding | None beyond being signed in | Self |
| Signed-out visitor | Switch the language of the public pages | Public | This device |
| Platform admin | Nothing new. `web-admin` stays as it is | — | — |

No new permission is needed.

## 3. Functional requirements

**Choosing a language**
- **FR-LOC-001.1**: A signed-in user can choose *Español*, *English* or *Usar el idioma de la organización (Español)* in **Mi perfil** (`/profile`), next to *Tema de la interfaz*. The third option names the organization's current default. It is selected until the user chooses a language.
- **FR-LOC-001.2**: The choice applies at once, without signing out, reloading the page or losing text typed in an open form. It is saved to the account, so the same user sees it on any device and in the mobile app.
- **FR-LOC-001.3**: A school admin can set the organization's default language in a new *Organización* section of the admin settings rail (`/admin/organization`, group *General*). The page states how many people follow the default.
- **FR-LOC-001.4**: A user who hasn't chosen a language sees the default of their active organization. When the default changes, they see the new one the next time the app loads.
- **FR-LOC-001.5**: A signed-out visitor sees login, register, password, magic-link, invitation and verification pages in the language given by BR .3, and can change it with a visible **ES / EN** switch.
- **FR-LOC-001.6**: A guardian can choose their language in the mobile app under **Más → Mi cuenta**, with the same three options and the same saved value.

**What gets translated**
- **FR-LOC-001.7**: Every persona sees the web dashboard's interface text in their language: navigation, page and browser-tab titles, labels, buttons, empty, loading and error states, dialogs, toasts, form validation, status names, tooltips and screen-reader labels.
- **FR-LOC-001.8**: Every persona sees dates, times, relative times, numbers, percentages and money in the format of their language (BR .7).
- **FR-LOC-001.9**: Users see API errors in their language.
- **FR-LOC-001.10**: Users read in-app notifications, and the alerts the API composes for the home pages, in their current language, including notifications received before they switched (BR .9).
- **FR-LOC-001.11**: A recipient gets each email in their language (BR .4): subject, body, dates and the HTML `lang` attribute.
- **FR-LOC-001.12**: A guardian gets push notifications in their language (BR .4).
- **FR-LOC-001.13**: A user gets receipts, grade reports, printed store sheets and labels, and CSV exports in their own language: headings, status values, dates and money.
- **FR-LOC-001.14**: A guardian sees every screen of the mobile app in their language, including signed-out screens and the messages shown offline.
- **FR-LOC-001.15**: While translation is in progress, a user who picks English is told that some screens are still in Spanish. The note is removed from each app when its last screen is translated.

## 4. Business rules
- **BR-LOC-001.1 — Supported languages.** `es` and `en`. Any other value is refused with `400` and nothing is saved.
- **BR-LOC-001.2 — Signed in.** Language = the user's own choice → else the default of their **active** organization → else, with no organization, the signed-out rule (BR .3). A guardian with children in several organizations follows the one they are currently in. The ES / EN switch on signed-out pages is not a saved choice: after signing in, someone who never chose a language sees the organization default, whatever the switch said (D9). An account created while the switch was used saves that language as its choice.
- **BR-LOC-001.3 — Signed out.** Language = the choice remembered on this device → else, on an invitation link, the inviting organization's default → else the browser's (or phone's) first supported language → else Spanish.
- **BR-LOC-001.4 — Messages the server sends.** Emails, pushes and scheduled jobs use the **recipient's** language, never the sender's: the recipient's choice → else the default of the organization the message is about → else, for emails requested from a signed-out page, that page's language → else Spanish. Two recipients of one event can get different languages.
- **BR-LOC-001.5 — Starting values.** Existing and new organizations default to Spanish. Existing and new users start with no choice. The release therefore changes nothing for anyone signed in until someone picks English.
- **BR-LOC-001.6 — Who can change what.** A user can change only their own language; there is no endpoint to change another person's. Changing the organization default without `MANAGE_SCHOOLS` returns `403`, and the section is hidden. The endpoint takes no organization id and always acts on the caller's active organization, so another organization can't be reached. With no active organization it returns `403`.
- **BR-LOC-001.7 — Formats.** The time zone, the currency and the amount never depend on language.

  | | Spanish (`es-PA`) | English (`en-US`) |
  |---|---|---|
  | Date | `27 dic 2026` | `Dec 27, 2026` |
  | Time | `8:40 a. m.` | `8:40 AM` |
  | Money | `$1,250.00` | `$1,250.00` |

  Money uses the school's `currencyCode`. Grade values and their decimals are the same in both languages.
- **BR-LOC-001.8 — What is never translated.** Anything a person or school entered: names, messages, channel posts, assignments, comments, course, subject, group, period, grade-category and habit names, products, charge descriptions, and files. It shows exactly as written in both languages. The global grade and habit metrics kept in `web-admin` count as entered content.
- **BR-LOC-001.9 — Notifications.** A notification stores its type and its values, and its text is composed when it is read. Rows created before this ships have only their Spanish text and keep it.
- **BR-LOC-001.10 — Missing translations.** A text without an English version shows in Spanish. The user never sees a blank or a technical key. In a screen already translated, a key missing in either language fails CI.
- **BR-LOC-001.11 — Errors.** Clients send the language on screen in `Accept-Language`; the API answers in it, and falls back to BR .2 when the header is missing or unsupported. Only a bare `es` or `en`, which is what our apps send, counts: the list a browser adds on its own (`en-US,en;q=0.9`) counts as missing, because it isn't the language on screen. Status codes don't change, except where a message was hidden behind a 500 (D10). Errors that are in English today, such as `Not authenticated`, also get a Spanish text.
- **BR-LOC-001.12 — Admin console unaffected.** `web-admin` uses the same `libs/ui` and `libs/auth`. Shared components and messages stay in Spanish unless the app sets a language, and `web-admin` never sets one, whatever the user's choice or browser.
- **BR-LOC-001.13 — Addresses and files in.** URLs don't change with language (`/store/manage/:id/pedidos` stays), so shared links work for everyone. CSV import accepts the same headers and values in both languages.
- **BR-LOC-001.14 — Account deletion.** Deleting an account clears its language, as it already clears `themePreference`.

## 5. Data
- `User.language String?`: `es`, `en` or null (no choice).
- `Organization.defaultLanguage String @default("es")`.
- `Notification.params Json?`: the values needed to compose the text (BR .9). `title` and `message` stay for old rows and as a fallback. `params` holds only what the text already shows today.
- `DeviceRegistration.locale` exists and records the phone's locale. It does **not** decide the push language; BR .4 does.
- Device memory: in the browser, a cookie with the ES / EN choice (a cookie because the server renders `/login`) and a key that avoids a flash on load when signed in; one key in the app.
- Tenancy: `User.language` is self only; `defaultLanguage` is read and written for the caller's active organization.
- Audit: none, for a user's own choice or the organization default (Q4).

## 6. API surface
| Method & path | Purpose | Permission | FRs |
|---|---|---|---|
| `GET /api/v1/auth/me` | **Changed:** adds `language` (own choice or null), `effectiveLanguage` and `organizationLanguage`, the last two from the active organization | Signed in | .1 .4 |
| `PATCH /api/v1/auth/me/language` | `{ language: 'es' \| 'en' \| null }`; null goes back to the default | Signed in, self | .1 .2 .6 |
| `GET /api/v1/organizations/current/language` | Default language and how many members follow it | `MANAGE_SCHOOLS` | .3 |
| `PATCH /api/v1/organizations/current/language` | `{ defaultLanguage: 'es' \| 'en' }` | `MANAGE_SCHOOLS` | .3 |
| `GET /api/v1/auth/org-invitations/:token` | **Changed:** adds the organization's language | Public | .5 |
| `POST /api/v1/auth/sign-up`, `POST /api/v1/auth/org-invitations/:token/accept`, `POST /api/v1/auth/reset-password` | **Changed:** optional `language`, saved when the account is created or first activated (Q6) | Unchanged | .5 |
| `GET /api/v1/notifications` | **Changed:** `title` and `message` are composed in the caller's language; same shape | Unchanged | .10 |
| Every endpoint | Reads `Accept-Language` for error and composed text | Unchanged | .9 .10 .13 |

`GET /auth/me` returns the user's home organization today (`User.organization`), which can differ from the active one. The language fields must be worked out from the active organization in the request context.

Side effects: every email in `libs/auth/src/lib/email/templates.ts`, `PushService`, the notification creators, and the scheduled reminders take the recipient's language.

## 7. UX
- **Mi perfil**: an *Idioma* field built like *Tema de la interfaz* (`ui-field` and a button group with `aria-pressed`). Each language is written in its own name, *Español* and *English*, in both interfaces, so anyone can find their way back.
- **In-progress note** (FR .15), in English under the field: "Translation is in progress. Some screens are still in Spanish."
- **Admin settings rail** → *General* → *Organización*: one field, *Idioma predeterminado*, with help text "Lo ven las personas que no han elegido un idioma en su perfil." and a save button.
- **Signed-out pages**: the same ES / EN switch on every one of them, reachable by keyboard and at least 44 px tall on phones.
- **Mobile**: an *Idioma* row in *Más → Mi cuenta* opens a bottom sheet with the three options (MOB-005 components).
- **States**: if saving fails, the previous language comes back and an error toast is shown. Offline, the mobile row is disabled with the reason. The first paint must not show one language and then change to the other.
- **Longer or shorter text**: every translated screen is checked at 390 px and at desktop width in both languages.
- **Glossary** (approved 2026-12-27, kept with the translations): *acudiente* → guardian, *docente* → teacher, *consejero* → homeroom teacher, *boletín* → report card, *cédula* → ID number, *tardanza* → late arrival, *plan de estudio* → study plan, *asignatura* → subject, *premedia / media* → middle school / high school.

## 8. Non-functional
- **One build, language chosen at run time.** Each person has their own language and can switch mid-session, and the mobile app ships as one bundle. This rules out Angular's built-in compile-time i18n, which needs one build per language and a reload to switch. A runtime library is needed; Transloco is the proposal, to be confirmed against Angular 22.2, zoneless and SSR in S01.
- **Performance**: only the active language is downloaded, split by feature. The web dashboard's initial-bundle budget (1 MB warning, 2 MB error) still passes.
- **Server rendering**: `/login` is rendered on the server, so it must read the language from the request (a cookie, then `Accept-Language`). `localStorage` isn't available there.
- **Accessibility**: `<html lang>` always matches the interface language. `aria-label`s and other hidden text are translated too.
- **Privacy**: translations are written ahead of time and stored in the repository. No user content goes to a translation service. Notification `params` hold minors' data and stay out of logs.
- **Offline (mobile)**: both languages are inside the bundle. Content saved offline keeps the language it was loaded in until it is fetched again.
- **Tests**: Playwright's default browser locale is `en-US` and the config doesn't set one, so signed-out pages would turn English under test. `web-dashboard-e2e` must set `locale: 'es-PA'` before S05; English runs opt in.
- **Copy review**: every PR that adds or changes English text lists it for review and follows the glossary (§7).
- **Ongoing rule**: from S01 on, new features write their copy in both languages. The "UI is Spanish" line in `frd/_template.md` changes in S01.

## 9. Out of scope
- `web-admin` and errors specific to `admin-backend`.
- Translating what people write, including automatic translation of messages (deferred in the communication plan, Phase 4).
- Languages other than Spanish and English; right-to-left layouts.
- A default per school. The default belongs to the organization, even when it has several schools.
- Forcing the organization's language on users.
- Bilingual names for courses, subjects or periods.
- App Store and Google Play listings, legal documents (terms, privacy policy) and support material.

## 10. Open questions

**Resolved**
- [x] **Q1 — Success metric.** Confirmed 2026-12-27, as written in §1.
- [x] **Q2 — English copy.** Decided 2026-12-27: the glossary in §7 is approved, and the English text is reviewed in each slice's PR.
- [x] **Q3 — Switch used before signing in.** Someone picks EN on the login page but has no saved choice. **Decided 2026-12-27:** after sign-in they see the organization default (D9, BR .2).
- [x] **Q4 — Audit.** Decided 2026-12-27: changes to the organization default are not logged; they are harmless and easy to undo.
- [x] **Q5 — Grade reports for third parties.** Decided 2026-12-27: reports and receipts use the reader's language (D8), so two people can print the same one in different languages. If a school asks for one official version, a language choice at print time would be a new slice.
- [x] **Q6 — Switch used while signing up.** Decided 2026-12-27: an account created while the ES / EN switch was used saves that language as the user's choice.

## 11. Slices
Each screen slice translates its screens **and** the API errors of the modules behind them, and leaves the rest in Spanish (D5). Slices for the same app can be reordered after S04.

**Foundation**
| Slice | Title | FRs / BRs | Status |
|---|---|---|---|
| [LOC-001-S01](../slices/LOC-001-S01-choose-my-language.md) | Choose English in my profile; the app frame and the profile page follow | .1 .2 .4 .7 (part) .15 · BR .1 .2 .5 .6 .10 .12 .14 | Done |
| [LOC-001-S02](../slices/LOC-001-S02-organization-default.md) | School admin sets the organization default | .3 .4 · BR .1 .2 .5 .6 | Done |
| [LOC-001-S03](../slices/LOC-001-S03-shared-components-and-formats.md) | Shared `libs/ui` components, dates, times and money in my language | .7 (part) .8 · BR .7 .12 | Done |
| [LOC-001-S04](../slices/LOC-001-S04-api-errors.md) | API errors in my language: the mechanism, plus auth, guard and validation errors | .9 · BR .11 | Done |
| [LOC-001-S05](../slices/LOC-001-S05-signed-out-pages.md) | Signed-out pages and the ES / EN switch | .5 · BR .2 .3 | Done |
| [LOC-001-S06](../slices/LOC-001-S06-notifications.md) | In-app notifications composed in the reader's language | .10 (part) .7 (part) · BR .9 | Done |
| [LOC-001-S07](../slices/LOC-001-S07-account-emails.md) | Account and invitation emails | .11 (part) · BR .4 | Done |
| [LOC-001-S08](../slices/LOC-001-S08-school-emails.md) | Grade, message-reminder and store emails | .11 · BR .4 | Done |

**Web dashboard screens**
| Slice | Title | FRs / BRs | Status |
|---|---|---|---|
| [LOC-001-S09](../slices/LOC-001-S09-parent-screens.md) | Parent: home, children's courses, progress, schedule, portal | .7 .8 .9 .10 | Done |
| [LOC-001-S10](../slices/LOC-001-S10-student-screens.md) | Student: home, assignments, quizzes, attendance | .7 .9 | Done |
| [LOC-001-S11](../slices/LOC-001-S11-onboarding.md) | Onboarding for families and students | .1 (part) .7 .9 | Done |
| [LOC-001-S12](../slices/LOC-001-S12-messages.md) | Channels, direct messages and school inbox | .7 .9 · BR .4 .8 | Done |
| [LOC-001-S13](../slices/LOC-001-S13-family-finances.md) | Family finances, checkout and receipt | .7 .9 .13 | Done |
| [LOC-001-S14](../slices/LOC-001-S14-store-buyers.md) | Store for buyers | .7 .9 | Done |
| [LOC-001-S15](../slices/LOC-001-S15-teacher-screens.md) | Teacher: home, gradebook with CSV, attendance | .7 .9 .13 | Done |
| [LOC-001-S16](../slices/LOC-001-S16-courses-files-groups.md) | Teacher: course page, assignments, quizzes, files, groups | .7 .9 | In progress |
| LOC-001-S17 | Student records, forms and grade report | .7 .9 .13 | Proposed |
| LOC-001-S18 | Teacher records and forms | .7 .9 | Proposed |
| LOC-001-S19 | School admin: home, settings sections, imports, setup wizard | .7 .9 · BR .13 | Proposed |
| LOC-001-S20 | Finance for staff | .7 .9 | Proposed |
| LOC-001-S21 | Store management, printed sheets and labels | .7 .9 .13 | Proposed |
| LOC-001-S22 | Web complete: sweep for leftover Spanish, lint rule against hard-coded copy, note removed | .7 .15 · BR .10 | Proposed |

**Mobile app**
| Slice | Title | FRs / BRs | Status |
|---|---|---|---|
| LOC-001-S23 | Choose my language in *Más*; sign-in, tabs and Inicio | .5 .6 .14 (part) .15 · BR .3 | Proposed |
| LOC-001-S24 | Mensajes and Notificaciones | .14 (part) | Proposed |
| LOC-001-S25 | Cursos, Tareas, Horario | .14 (part) | Proposed |
| LOC-001-S26 | Offline messages, account deletion, system permission texts; note removed | .14 .15 | Proposed |
| LOC-001-S27 | Push notifications in the recipient's language (after MOB-002-S01) | .12 · BR .4 | Proposed |

S14, S17, S19 and S21 cover the largest folders and may need splitting to stay within 3 days.
