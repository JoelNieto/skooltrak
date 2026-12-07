import { Component, computed, input, linkedSignal } from '@angular/core';

/**
 * A person's picture: the photo (`alt` = their name) or, without one, their initials on `color`
 * (PPL-001 FR .9). The initials are `aria-hidden`: render the visible name next to it (§8).
 */
@Component({
  selector: 'app-person-photo',
  template: `
    @if (showImage()) {
      <div class="avatar">
        <div class="overflow-hidden rounded-full" [class]="sizeClass()">
          <img [src]="url()" [alt]="name()" class="h-full w-full object-cover" (error)="failed.set(true)" />
        </div>
      </div>
    } @else {
      <div class="avatar avatar-placeholder" aria-hidden="true">
        <div class="rounded-full text-white" [class]="sizeClass()" [style.background]="color() ?? 'var(--ui-ink-subtle)'">
          <span [class]="textClass()">{{ initials() }}</span>
        </div>
      </div>
    }
  `,
})
export class PersonPhoto {
  readonly url = input<string | null | undefined>(null);
  readonly name = input.required<string>();
  readonly initials = input.required<string>();
  readonly color = input<string | null | undefined>(null);
  readonly size = input<'sm' | 'md' | 'lg' | 'xl'>('md');

  /** A photo that fails to load falls back to the initials until the URL changes. */
  protected readonly failed = linkedSignal({ source: this.url, computation: () => false });
  protected readonly showImage = computed(() => !!this.url() && !this.failed());
  protected readonly sizeClass = computed(() => ({ sm: 'w-8', md: 'w-12', lg: 'w-24', xl: 'w-30' })[this.size()]);
  protected readonly textClass = computed(() => ({ sm: 'text-xs', md: 'text-lg', lg: 'text-3xl', xl: 'text-4xl' })[this.size()]);
}
