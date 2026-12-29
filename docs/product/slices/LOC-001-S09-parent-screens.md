# LOC-001-S09 — Guardian screens: home, children's courses, progress and schedule

| | |
|---|---|
| **FRD** | [LOC-001](../frd/LOC-001-interface-language.md) |
| **Implements** | FR-LOC-001.7, .8, .9 (these screens and the modules behind them), .10 (the alerts of the guardian's home; completes it) · BR-LOC-001.7, .8, .10, .11 · §8 (texts split by feature) |
| **Status** | In progress |
| **Branch** | `claude/admiring-johnson-a4bscg` |
| **Estimate** | 3 days |

## User-visible outcome
"As a guardian who reads Skooltrak in English, I can follow how my children are doing without meeting a word of Spanish that the school didn't write."

## Acceptance criteria
```gherkin
@FR-LOC-001.7
Given a guardian who reads in English
When they open Home, Courses, Progress, Schedule or Portal
Then every label, status, empty, loading and error state, tooltip, screen-reader label and tab title is in English

@FR-LOC-001.10
Given a child with an unexcused absence, a low grade and an overdue payment
When their guardian opens Home in English
Then each alert's title, detail and link are in English, with its date and amount in English formats

@FR-LOC-001.2
Given a guardian on Home
When they change their language and come back
Then the alerts follow, without reloading the page

@BR-LOC-001.8
Given a course, group, assignment, period or charge
When the guardian reads the screen in English
Then its name is exactly as the school wrote it

@FR-LOC-001.9
Given a guardian who reads in English
When they open a child who isn't theirs
Then the refusal is in English

@BR-LOC-001.10
Given a text of these screens without its English version
Then the build or the unit tests fail

@FR-LOC-001.7
Given the mobile app, which asks for Spanish
When a guardian opens Inicio
Then it reads as it did before this slice
```

## Screens
| Screen | Route | Also seen by |
|---|---|---|
| Home | `/home` | — |
| Children's courses | `/courses` (guardians and students) | Students: this part of S10 is done here |
| Progress | `/parent/progress` | — |
| Schedule | `/parent/schedule` | Students and teachers, at their own routes: done here for all three |
| Portal (linked children) | `/parent/portal` | — |

The school notices card on Home is shared with the student's home, so it is done for both. Its version for administrators stays in Spanish until S19.

## Design
- **Texts by feature** (FRD §8): from this slice on, a feature's texts live next to it and download with it, instead of with the first page. Only the frame of the app and the signed-out pages stay in the common file. English is downloaded before the screen opens, so it never shows one language and then the other. If it can't be downloaded, the screen shows in Spanish.
- **Texts shared with the mobile app** (`libs/shared`: types of work, statuses, key figures) take the language as a value, Spanish if left out. The app doesn't pass one until its own slices (S23–S26).
- **Alerts** are composed by the API when they are read, in the language of the request, as the notifications are (S06). The same goes for a course's days ("Mon, Wed").
- **Errors** of the guardian's home, *Mis cursos*, the schedule and the grades by student join the S04 catalog.

## Spanish that changes
- Amounts in the alerts follow BR .7 ("$75.00").
- The phone's schedule says "1 clase", not "1 clases".
- Progress says that the grades couldn't be loaded, with a retry button, when that is what happened. It said there were no published grades.
- When linking a child fails without an answer from the server, the message is in Spanish. It was a technical text in English.
- Tab titles name the screen: "Inicio", "Cursos", "Progreso", "Portal".

## Out of scope for this slice
- The course page (S16), assignments, account statement and payments (S13), messages and channels (S12), student record (S17), teachers' directory (S18).
- The mobile app (S23–S26).

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Spanish reads as before, except the changes above
- [ ] Every screen looked at in both languages, at 390 px and desktop width
- [ ] The first page's download doesn't grow
- [ ] English text reviewed in the PR against the glossary (FRD §7)
- [ ] FRD slice table + `capabilities.md` updated
