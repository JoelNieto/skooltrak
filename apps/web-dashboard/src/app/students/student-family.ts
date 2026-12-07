import { Avatar, Badge, Card, CardBody, Icon } from '#/ui';
import { Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ChangeRequestAction } from './change-request-action';
import { StudentProfile } from './student-layout';
import { REVIEW_ADDRESS_LABEL, siblingSubtitle } from './student-household';

/**
 * The family of a student (PPL-002 FR .5, .9): the household's address and home phone, the siblings of every
 * school of the organization the caller may open, and the linked guardians. It is the *Familia y acudientes* card of
 * Resumen and the content of the Familia tab. The household is drawn only for the rows whose `sections.household`
 * the server set; the others see the guardians alone.
 */
@Component({
  selector: 'app-student-family',
  imports: [Avatar, Badge, Card, CardBody, ChangeRequestAction, Icon, RouterLink],
  template: `
    @if (student().household; as household) {
      <section uiCard aria-labelledby="household-title" data-testid="student-household">
        <div uiCardBody>
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h3 id="household-title" class="flex flex-wrap items-center gap-2 text-base/7 font-semibold">
              {{ household.name }}
              @if (household.addressNeedsReview) {
                <span uiBadge size="sm" tone="warning" data-testid="review-address">{{ reviewLabel }}</span>
              }
            </h3>
            @if (canEditHousehold() && editLink(); as link) {
              <a class="link link-primary inline-flex min-h-11 items-center text-sm" [routerLink]="link" fragment="section-family" data-testid="edit-household">Editar</a>
            }
          </div>
          <dl class="divide-y divide-line text-sm">
            <div class="grid gap-1 py-3 sm:grid-cols-3 sm:gap-4">
              <dt class="text-ink-muted">Dirección</dt>
              <dd class="text-ink sm:col-span-2" data-testid="household-address">{{ household.address || '—' }}</dd>
            </div>
            <div class="grid gap-1 py-3 sm:grid-cols-3 sm:gap-4">
              <dt class="text-ink-muted">Teléfono de la casa</dt>
              <dd class="text-ink sm:col-span-2" data-testid="household-phone">
                @if (household.phone) {
                  <a class="link link-hover" [href]="'tel:' + household.phone">{{ household.phone }}</a>
                } @else {
                  —
                }
              </dd>
            </div>
          </dl>
          @if (household.addressNeedsReview && canEditHousehold()) {
            <p class="text-xs text-ink-muted" data-testid="review-hint">
              Los hermanos tenían direcciones distintas y se conservó la más reciente. Confírmala o corrígela al editar.
            </p>
          }

          <app-change-request [student]="student()" section="HOUSEHOLD" />

          <h4 class="pt-2 text-sm font-semibold text-ink-strong">Hermanos</h4>
          <ul class="divide-y divide-line" data-testid="siblings">
            @for (sibling of household.siblings; track sibling.id) {
              <li class="flex items-center gap-3 py-2">
                <ui-avatar [name]="sibling.name" [size]="32" />
                <div class="min-w-0 flex-1">
                  <a class="link link-hover block truncate text-sm font-medium text-ink-strong" [routerLink]="['/students', sibling.id]">{{ sibling.name }}</a>
                  <p class="truncate text-xs text-ink-muted">{{ subtitle(sibling) }}</p>
                </div>
              </li>
            } @empty {
              <li class="py-2 text-sm text-ink-subtle">Sin hermanos registrados</li>
            }
          </ul>
        </div>
      </section>
    }

    <section uiCard aria-labelledby="family-title" data-testid="student-family">
      <div uiCardBody>
        <h3 id="family-title" class="text-base/7 font-semibold">{{ student().household ? 'Acudientes' : 'Familia y acudientes' }}</h3>
        <ul class="divide-y divide-line">
          @for (parent of student().parents ?? []; track parent.id) {
            <li class="flex flex-col gap-1 py-3">
              <div class="flex items-center gap-3">
                <ui-avatar [name]="parent.name" [size]="40" />
                <div class="min-w-0 flex-1">
                  <p class="truncate text-sm font-medium text-ink-strong">{{ parent.name }}</p>
                  <p class="truncate text-xs text-ink-muted">{{ parent.relationship || 'Acudiente' }}</p>
                </div>
                @if (parent.hasAccount) {
                  <span uiBadge size="sm" tone="success">Con cuenta</span>
                } @else {
                  <span uiBadge size="sm" tone="neutral" title="Aún no ha ingresado a Skooltrak">Sin cuenta</span>
                }
              </div>
              @if (parent.phone || parent.email) {
                <div class="flex flex-wrap gap-x-3 pl-[3.25rem] text-sm text-ink-muted">
                  @if (parent.phone) {
                    <a class="link link-hover" [href]="'tel:' + parent.phone">{{ parent.phone }}</a>
                  }
                  @if (parent.email) {
                    <a class="link link-hover break-all" [href]="'mailto:' + parent.email">{{ parent.email }}</a>
                  }
                </div>
              } @else if (canMessage() && parent.hasAccount) {
                <a class="link link-primary inline-flex min-h-11 items-center pl-[3.25rem] text-sm" routerLink="/communication/direct">
                  Enviar mensaje en Skooltrak
                </a>
              }
            </li>
          } @empty {
            <li class="py-3 text-sm text-ink-subtle">
              Ningún padre o acudiente vinculado todavía.
              @if (student().sections.enrollmentCode) {
                Comparte el código de vinculación o el QR para que se vinculen.
              }
            </li>
          }
        </ul>
      </div>
    </section>
  `,
  host: { class: 'flex flex-col gap-6' },
})
export class StudentFamily {
  readonly student = input.required<StudentProfile>();

  protected readonly reviewLabel = REVIEW_ADDRESS_LABEL;
  protected readonly canEditHousehold = computed(() => this.student().sections.household === 'edit');
  protected readonly editLink = computed(() => {
    const edit = this.student().actions.find((a) => a.id === 'edit');
    return edit ? [edit.link] : null;
  });
  /** The server only offers a message to a viewer who can send one (direct messages exist for them). */
  protected readonly canMessage = computed(
    () => this.student().sections.guardianContact === 'names' && this.student().actions.some((a) => a.id === 'message-guardians'),
  );

  protected subtitle = siblingSubtitle;
}
