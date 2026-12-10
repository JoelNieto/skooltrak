import { UiField, UiInput } from '#/ui';
import { Component, computed, effect, inject, input, model, signal, untracked } from '@angular/core';
import { toObservable, takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { catchError, debounceTime, filter, map, of, switchMap } from 'rxjs';
import { StoreApiService } from '../store-api.service';

export type LinkState = 'idle' | 'checking' | 'available' | 'taken' | 'invalid';

/**
 * The store link editor (STO-001-S02, FR .5 and .7): `skooltrak.com/store/{slug}` with a live,
 * debounced check against BR-STO-001.4 that answers Disponible / Ese enlace ya está en uso. / Enlace no válido.
 */
@Component({
  selector: 'app-store-link-field',
  imports: [FormsModule, UiField, UiInput],
  template: `
    <ui-field label="Enlace de la tienda" [error]="errorText()">
      <div class="flex items-center gap-2">
        <span class="shrink-0 text-sm text-ink-muted">skooltrak.com/store/</span>
        <input
          uiInput
          class="min-w-0 flex-1"
          autocomplete="off"
          autocapitalize="none"
          spellcheck="false"
          data-testid="store-slug"
          [ngModel]="slug()"
          (ngModelChange)="slug.set($event)"
        />
      </div>
    </ui-field>
    <p class="mt-1 min-h-5 text-sm" aria-live="polite" data-testid="store-slug-state">
      @switch (state()) {
        @case ('checking') {
          <span class="text-ink-muted">Comprobando…</span>
        }
        @case ('available') {
          <span class="text-success">Disponible</span>
        }
      }
    </p>
  `,
})
export class StoreLinkField {
  readonly #api = inject(StoreApiService);

  readonly schoolId = input.required<string>();
  /** The link as typed. */
  readonly slug = model('');
  /** What the check answered for the current text; the page reads it to enable *Siguiente* / *Guardar*. */
  readonly state = model<LinkState>('idle');

  protected readonly errorText = computed(() => {
    switch (this.state()) {
      case 'taken':
        return 'Ese enlace ya está en uso.';
      case 'invalid':
        return 'Enlace no válido.';
      default:
        return null;
    }
  });

  readonly #typed = signal('');

  constructor() {
    // Any change of the text starts a new check; an empty text has nothing to check.
    effect(() => {
      const value = this.slug().trim();
      untracked(() => {
        this.#typed.set(value);
        this.state.set(value ? 'checking' : 'idle');
      });
    });
    toObservable(this.#typed)
      .pipe(
        debounceTime(300),
        filter((value) => value.length > 0),
        switchMap((value) =>
          this.#api.slugAvailability(this.schoolId(), value).pipe(
            map((r) => (r.available ? 'available' : r.reason === 'TAKEN' ? 'taken' : 'invalid') as LinkState),
            catchError(() => of('invalid' as LinkState)),
          ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((state) => {
        // Ignore an answer for text that has since been cleared.
        if (this.#typed()) this.state.set(state);
      });
  }
}
