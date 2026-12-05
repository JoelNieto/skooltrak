import { isValidHex, schoolInitials, schoolRamp } from '@/shared';
import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';

/**
 * A school's logo, or its initials on the school colour's deep step (never the raw colour, DSG-001-S02) when there is no logo or it fails to load
 * (FR-MOB-001.7). Decorative: the school's name is always written next to it.
 */
@Component({
  selector: 'mob-school-crest',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true', '[style.--crest-bg]': 'deep()', '[style.--crest-fg]': 'deepContent()' },
  template: `
    @if (logoUrl() && !failed()) {
      <img [src]="logoUrl()" alt="" (error)="failed.set(true)" />
    } @else {
      <span>{{ initials() }}</span>
    }
  `,
  styles: `
    :host {
      flex: none;
      display: grid;
      place-items: center;
      width: var(--crest-size, 2.75rem);
      height: var(--crest-size, 2.75rem);
      border-radius: 0.75rem;
      overflow: hidden;
      border: 1px solid var(--ui-line);
      background: var(--crest-bg, color-mix(in oklab, var(--ui-action) 12%, var(--ui-surface-1)));
      color: var(--crest-fg, color-mix(in oklab, var(--ui-action) 70%, var(--ui-ink-strong)));
      font-weight: 600;
      font-size: 0.875rem;
    }
    img {
      width: 100%;
      height: 100%;
      object-fit: contain;
      background: var(--ui-surface-1);
    }
  `,
})
export class SchoolCrest {
  readonly name = input.required<string>();
  readonly logoUrl = input<string | null>(null);
  readonly primaryColor = input<string | null>(null);

  protected readonly failed = signal(false);
  protected readonly initials = computed(() => schoolInitials(this.name()));
  private readonly ramp = computed(() => {
    const c = this.primaryColor();
    return isValidHex(c) ? schoolRamp(c) : null;
  });
  protected readonly deep = computed(() => this.ramp()?.deep ?? null);
  protected readonly deepContent = computed(() => this.ramp()?.deepContent ?? null);
}
