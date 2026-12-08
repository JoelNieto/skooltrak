# COM-005-S09 — `lib-text-editor` fixes and restyle

| | |
|---|---|
| **FRD** | [COM-005](../frd/COM-005-channels-redesign.md) |
| **Implements** | FR-COM-005.21 |
| **Status** | Ready for review (#223) |
| **Branch** | `claude/COM-005-S09-forms-editor` |
| **Estimate** | 1.5 days |
| **Design** | [Canales — rediseño, composer y vista en inicio](https://claude.ai/artifact/RpAfe8gMEHeKj3eN5mi1Ts) |

## User-visible outcome
"As a teacher, the editor in assignment and quiz forms checks my spelling, looks like the rest of the app and has only the buttons I use."

## Acceptance criteria
```gherkin
Scenario: placeholder and spellcheck @FR-COM-005.21
  Given the assignment form's details editor with placeholder "Instrucciones para los estudiantes"
  Then it shows that placeholder
  And the editable area has spellcheck on

Scenario: toolbar @FR-COM-005.21
  Then the toolbar shows four groups: bold, italic, strike, underline · lists · heading 2, heading 3 · quote
  And has no H1, H4, H5, highlight or code buttons

Scenario: disabled and touched @FR-COM-005.21
  Given the form control is disabled
  Then the editor cannot be typed in
  And the control is touched only after the editor loses focus
```

## Layers touched
- [ ] `libs/ui` `text-editor.ts`, `editor-menu.ts`: `placeholder` input, `spellcheck: true`, Geist and tokens (no `oklch` literals, no `Google Sans Text`), drop daisyUI classes (`textarea`, `tooltip`; use a `title` attribute; there is no tooltip component yet), grouped toolbar sharing `lib-format-toolbar`'s look, `setEditable` in `setDisabledState`, `onTouched` on blur, typed `onChange`/`onTouched`.
- [ ] Existing HTML stored by these forms keeps rendering (headings H1/H4/H5 still display; only the buttons go).
- [ ] Tests: unit tests for the value accessor; Storybook; Playwright smoke on the assignment form.

## Out of scope for this slice
- Changing what these forms store (they keep HTML).

## Done checklist
- [ ] Acceptance criteria pass
- [ ] Cross-tenant / wrong-role access refused (test)
- [ ] OpenAPI client regenerated (if the API changed)
- [ ] Storybook stories for new `libs/ui` pieces
- [ ] FRD slice table + `capabilities.md` updated
