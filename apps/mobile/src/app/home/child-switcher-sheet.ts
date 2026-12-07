import { ChildSwitcherSheet, SwitcherChild } from '@/ui';
import { ParentChildSummary } from '@/shared';
import { Component, computed, inject, input, output } from '@angular/core';
import { Haptics } from '../core/haptics';
import { MySchools } from '../core/my-schools';

/**
 * MOB-005-S02, FR-MOB-005.6 to .9: where Inicio, Cursos, Tareas and Horario showed the avatar row, a
 * pill with the current choice that opens the switcher sheet. Wraps the presentational
 * `ui-child-switcher-sheet`: it maps the children the screen already loaded, plays the selection
 * haptic (FR-MOB-001.21) only when the choice changed, and emits `choose`. The screen keeps
 * the choice, remembers it per screen (FR-MOB-003.3) and makes a child's school active before it
 * reloads (FR-MOB-001.7), exactly as it did for the row. The sheet shows alert counts only where the
 * screen asks for them (`showAlerts`: Inicio). One child: nothing is rendered.
 */
@Component({
  selector: 'mob-child-switcher-sheet',
  imports: [ChildSwitcherSheet],
  host: { class: 'block px-4 py-2', '[class.hidden]': 'children().length < 2' },
  template: `
    <ui-child-switcher-sheet
      [children]="items()"
      [selected]="selected()"
      [showAll]="showAll()"
      [showAlerts]="showAlerts()"
      (choose)="pick($event)"
    />
  `,
})
export class ChildSwitcherPill {
  readonly children = input.required<ParentChildSummary[]>();
  readonly selected = input.required<string>();
  /** "Todos los hijos" (Inicio); the other screens are always about one child. */
  readonly showAll = input(false);
  /** Alert counts and the pill's dot (Inicio only, BR-MOB-005.2). */
  readonly showAlerts = input(false);
  readonly choose = output<string>();

  readonly #haptics = inject(Haptics);
  readonly #schools = inject(MySchools);

  protected readonly items = computed<SwitcherChild[]>(() => {
    const logos = new Map(this.#schools.schools().map((s) => [s.id, s.logoUrl]));
    return this.children().map((c, colorIndex) => ({
      id: c.studentId,
      name: c.name,
      group: c.classGroup?.name ?? null,
      school: { id: c.school.id, name: c.school.name, logoUrl: logos.get(c.school.id) ?? null },
      alertCount: c.alertCount,
      colorIndex,
    }));
  });

  /** FR-MOB-005.8: the selection tick only when the choice changed; the sheet is already closed. */
  protected pick(value: string): void {
    if (value !== this.selected()) this.#haptics.selection();
    this.choose.emit(value);
  }
}
