import { Component, computed, input, model, output } from '@angular/core';
import { Alert } from '../components/alert';
import { Avatar, childColor } from '../components/avatar';
import { Badge } from '../components/badge';
import { Button } from '../components/button';
import { Icon } from '../components/icon';
import { OptionGroup, OptionRow } from '../components/option-row';
import { SelectorPill } from '../components/selector-pill';
import { Sheet } from '../components/sheet';
import { Skeleton } from '../components/skeleton';

/** The value of the "Todos los hijos" row. */
export const ALL_CHILDREN = 'all';

/** A school as the switcher shows it: a heading with its crest when the family spans several. */
export interface SwitcherSchool {
  id: string;
  name: string;
  /** The school's crest or logo; without one the heading shows a school icon. */
  logoUrl?: string | null;
}

/** A linked child as the switcher lists them. The order of the array is the order of the rows. */
export interface SwitcherChild {
  id: string;
  /** Full name. */
  name: string;
  /** "4.° B"; null or empty reads "Sin grupo". */
  group: string | null;
  /** "Primaria", shown after the group when known. */
  level?: string | null;
  school: SwitcherSchool;
  alertCount: number;
  /** The child's place in the family: their avatar colour (DSG-001-S04). */
  colorIndex: number;
}

export type SwitcherState = 'ready' | 'loading' | 'error';

interface SchoolGroup {
  school: SwitcherSchool;
  children: SwitcherChild[];
}

/** "1 alerta", "3 alertas". */
const alertsText = (n: number) => (n === 1 ? '1 alerta' : `${n} alertas`);

/**
 * FR-MOB-005.6 to .8: the header pill that names the current choice and the sheet it opens, to
 * choose which child a screen is about. Presentational: it is fed the children and the current
 * choice, and emits `choose` with a child id (or `all`); the screen applies it.
 *
 *   <ui-child-switcher-sheet [children]="kids" [selected]="id" [showAll]="true" [showAlerts]="true" (choose)="pick($event)" />
 *
 * - The pill shows the child's avatar and first name, or "Todos los hijos". With `showAlerts` it
 *   carries a dot when a child other than the chosen one has alerts.
 * - The sheet ("Ver información de") lists `Todos los hijos` first when `showAll`, then each child
 *   with their group and level, and with `showAlerts` their alert count or "Al día". Children are
 *   grouped under their school (crest and name) only when they span more than one school.
 * - When the children span several schools, one muted line under the pill names the chosen child's
 *   group and school (BR-MOB-005.3); with one school, or on `Todos los hijos`, there is no line.
 * - Tapping a row closes the sheet and emits `choose`; closing any other way changes nothing.
 * - With one child (or none) it renders nothing: there is nothing to choose.
 */
@Component({
  selector: 'ui-child-switcher-sheet',
  imports: [Alert, Avatar, Badge, Button, Icon, OptionGroup, OptionRow, SelectorPill, Sheet, Skeleton],
  host: { class: 'ui-child-switcher-sheet contents' },
  template: `
    @if (visible()) {
      <ui-selector-pill [label]="pillLabel()" [dot]="dot()" dotLabel="hay alertas en otros hijos" (click)="open.set(true)">
        @if (current(); as child) {
          <ui-avatar uiPillAvatar [name]="child.name" [color]="color(child)" [size]="32" />
        } @else {
          <ui-avatar uiPillAvatar icon="users" [size]="32" />
        }
      </ui-selector-pill>
      @if (detail(); as text) {
        <p class="mt-1 ps-1 text-xs text-ink-muted wrap-anywhere" data-testid="child-detail">{{ text }}</p>
      }

      <ui-sheet title="Ver información de" size="fit" [(open)]="open">
        @switch (state()) {
          @case ('loading') {
            <div class="flex flex-col gap-3 px-4 pb-6" role="status" aria-busy="true" aria-label="Cargando hijos">
              @for (n of [1, 2, 3]; track n) {
                <div class="flex items-center gap-3" data-testid="switcher-skeleton">
                  <span uiSkeleton class="block size-11 rounded-full"></span>
                  <span class="flex flex-1 flex-col gap-2">
                    <span uiSkeleton class="block h-4 w-2/3"></span>
                    <span uiSkeleton class="block h-3 w-1/3"></span>
                  </span>
                </div>
              }
            </div>
          }
          @case ('error') {
            <div class="px-4 pb-6">
              <div uiAlert tone="danger">
                <ui-icon name="circle-alert" />
                <span>No se pudieron cargar tus hijos.</span>
                <button uiButton variant="ghost" size="sm" type="button" (click)="retry.emit()">Reintentar</button>
              </div>
            </div>
          }
          @default {
            <div uiOptionGroup [selectOnArrow]="false" aria-label="Ver información de" class="pb-4">
              @if (showAll()) {
                <ui-option-row
                  title="Todos los hijos"
                  [subtitle]="allSubtitle()"
                  [label]="allLabel()"
                  [selected]="selected() === all"
                  (click)="pick(all)"
                >
                  <ui-avatar uiOptionLead icon="users" [size]="44" />
                  @if (showAlerts() && totalAlerts() > 0) {
                    <span uiBadge tone="new" size="sm" uiOptionTrail data-testid="switcher-count">{{ totalAlerts() }}</span>
                  } @else if (showAlerts()) {
                    <span uiBadge tone="success" size="sm" uiOptionTrail>Al día</span>
                  }
                </ui-option-row>
              }
              @for (group of groups(); track group.school.id) {
                @if (several()) {
                  <div class="flex items-center gap-2 px-4 pt-4 pb-1 text-xs font-semibold text-ink-muted" aria-hidden="true" data-testid="switcher-school">
                    <ui-avatar
                      class="[--ui-avatar-size:1.5rem]"
                      shape="square"
                      icon="school"
                      [src]="group.school.logoUrl ?? undefined"
                      [name]="group.school.name"
                      [size]="32"
                    />
                    <span class="min-w-0 wrap-anywhere">{{ group.school.name }}</span>
                  </div>
                }
                @for (child of group.children; track child.id) {
                  <ui-option-row
                    [title]="child.name"
                    [subtitle]="subtitle(child)"
                    [label]="rowLabel(child)"
                    [selected]="selected() === child.id"
                    (click)="pick(child.id)"
                  >
                    <ui-avatar uiOptionLead [name]="child.name" [color]="color(child)" [size]="44" />
                    @if (showAlerts() && child.alertCount > 0) {
                      <span uiBadge tone="new" size="sm" uiOptionTrail data-testid="switcher-count">{{ child.alertCount }}</span>
                    } @else if (showAlerts()) {
                      <span uiBadge tone="success" size="sm" uiOptionTrail>Al día</span>
                    }
                  </ui-option-row>
                }
              }
            </div>
          }
        }
      </ui-sheet>
    }
  `,
})
export class ChildSwitcherSheet {
  /** Every linked child, in the order of the rows and of their avatar colours. */
  readonly children = input.required<SwitcherChild[]>();
  /** The chosen child's id, or `all`. */
  readonly selected = input.required<string>();
  /** Adds "Todos los hijos" (Inicio); Cursos, Tareas and Horario are always about one child. */
  readonly showAll = input(false);
  /** Adds the alert counts and the pill's dot (Inicio only, BR-MOB-005.2). */
  readonly showAlerts = input(false);
  readonly state = input<SwitcherState>('ready');
  /** Whether the sheet is open; two-way bindable. */
  readonly open = model(false);
  /** A row was tapped: a child id or `all`. Fires even when it is the current one. */
  readonly choose = output<string>();
  /** "Reintentar" in the error state. */
  readonly retry = output<void>();

  protected readonly all = ALL_CHILDREN;

  /** One child or none: nothing to choose, so neither pill nor sheet. Loading and error still show them. */
  protected readonly visible = computed(() => this.state() !== 'ready' || this.children().length > 1);

  protected readonly current = computed(() => this.children().find((c) => c.id === this.selected()) ?? null);
  protected readonly pillLabel = computed(() => {
    const child = this.current();
    if (child) return child.name.trim().split(/\s+/)[0] || child.name;
    return this.selected() === ALL_CHILDREN || this.state() === 'ready' ? 'Todos los hijos' : 'Elegir hijo';
  });

  /** FR-MOB-005.6: a dot when a child other than the chosen one has alerts. Todos already shows them all. */
  protected readonly dot = computed(
    () => this.showAlerts() && this.current() !== null && this.children().some((c) => c.id !== this.selected() && c.alertCount > 0),
  );

  protected readonly totalAlerts = computed(() => this.children().reduce((sum, c) => sum + c.alertCount, 0));
  protected readonly schoolCount = computed(() => new Set(this.children().map((c) => c.school.id)).size);
  protected readonly several = computed(() => this.schoolCount() > 1);

  /** FR-MOB-005.7: grouped by school (in order of first appearance) only when there are several; else one list. */
  protected readonly groups = computed<SchoolGroup[]>(() => {
    const groups: SchoolGroup[] = [];
    for (const child of this.children()) {
      const same = this.several() ? groups.find((g) => g.school.id === child.school.id) : groups[0];
      if (same) same.children.push(child);
      else groups.push({ school: child.school, children: [child] });
    }
    return groups;
  });

  /** BR-MOB-005.3: the chosen child's group and school, only when the family spans several schools. */
  protected readonly detail = computed(() => {
    const child = this.current();
    if (!child || !this.several()) return '';
    return `${child.group?.trim() || 'Sin grupo'} · ${child.school.name}`;
  });

  protected readonly allSubtitle = computed(() => {
    const kids = `${this.children().length} hijos`;
    return this.several() ? `${kids} · ${this.schoolCount()} escuelas` : kids;
  });
  protected readonly allLabel = computed(() => {
    const text = `Todos los hijos, ${this.allSubtitle().replace(' · ', ', ')}`;
    return this.showAlerts() ? `${text}, ${this.totalAlerts() > 0 ? alertsText(this.totalAlerts()) : 'al día'}` : text;
  });

  protected color(child: SwitcherChild) {
    return childColor(child.colorIndex);
  }

  protected subtitle(child: SwitcherChild): string {
    const group = child.group?.trim() || 'Sin grupo';
    return child.level ? `${group} · ${child.level}` : group;
  }

  /** "Sofía Herrera, 4.° B, Colegio San Agustín, 3 alertas"; "seleccionado" comes from aria-checked. */
  protected rowLabel(child: SwitcherChild): string {
    const parts = [child.name, child.group?.trim() || 'Sin grupo', child.school.name];
    if (this.showAlerts()) parts.push(child.alertCount > 0 ? alertsText(child.alertCount) : 'al día');
    return parts.join(', ');
  }

  protected pick(value: string): void {
    this.open.set(false);
    this.choose.emit(value);
  }
}
