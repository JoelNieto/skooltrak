import { Button, Icon, ModalFooter, UiCheckbox, UiChoice, UiField, UiInput, UiSelect } from '#/ui';
import { HttpClient } from '@angular/common/http';
import { Component, computed, inject, input, linkedSignal, output, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import {
  ChangeSection,
  createBody,
  draftChanges,
  errorMessage,
  GENDER_LABELS,
  HOUSEHOLD_WARNING,
  initialDrafts,
  NO_CHANGES_MESSAGE,
  noteError,
  NOTE_MAX,
  PERSONAL_LABELS,
  PersonalField,
  personalIssues,
  REPLACE_NOTICE,
  RequestDrafts,
  sectionPayload,
} from './change-request';
import { addContact, canAddContact, canRemoveContact, contactIssues, ContactDraft, moveContact, removeContact } from './student-emergency-contacts';
import {
  addHealthItem,
  BLOOD_TYPES,
  canAddHealthItem,
  HEALTH_KINDS,
  HEALTH_SEVERITIES,
  healthItemIssues,
  HealthItemDraft,
  KIND_LABELS,
  MAX_MEDICATIONS,
  removeHealthItem,
  SEVERITY_LABELS,
} from './student-health-editor';
import { StudentProfile } from './student-layout';

/** What the modal opens with. */
export interface ChangeRequestFormData {
  student: StudentProfile;
  section: ChangeSection;
  /** The guardian already has an open request for this section: sending replaces it. */
  replacing: boolean;
}

/**
 * *Solicitar cambio* (PPL-002 FR .13): the section's form, prefilled with the current values, and an optional note.
 * It sends only what changed for personal data and the household, the whole list or record for contacts and health.
 * Closes with `true` once the request is stored.
 */
@Component({
  selector: 'app-change-request-form',
  imports: [Button, Icon, ModalFooter, UiCheckbox, UiChoice, UiField, UiInput, UiSelect],
  template: `
    <form class="flex flex-col gap-4" (submit)="submit($event)" [attr.aria-label]="'Solicitar cambio: ' + data().section">
      @if (data().replacing) {
        <p class="text-sm text-ink-muted" data-testid="replace-notice">{{ replaceNotice }}</p>
      }

      @switch (data().section) {
        @case ('PERSONAL') {
          <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
            @for (field of personalFields; track field) {
              @if (field !== 'phone' || data().student.sections.contact === 'full') {
                <ui-field [label]="personalLabels[field]" [optional]="isOptional(field)" [error]="showIssues() ? personalProblems()[field] ?? null : null">
                  @if (field === 'gender') {
                    <select uiSelect class="min-h-11" [value]="drafts().personal.gender" (change)="setPersonal('gender', $event)">
                      <option value="">Elige…</option>
                      @for (option of genderOptions; track option[0]) {
                        <option [value]="option[0]" [selected]="drafts().personal.gender === option[0]">{{ option[1] }}</option>
                      }
                    </select>
                  } @else {
                    <input
                      uiInput
                      class="min-h-11"
                      autocomplete="off"
                      [type]="field === 'birthDate' ? 'date' : field === 'phone' ? 'tel' : 'text'"
                      [value]="drafts().personal[field]"
                      (input)="setPersonal(field, $event)"
                    />
                  }
                </ui-field>
              }
            }
          </div>
        }
        @case ('HOUSEHOLD') {
          <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <ui-field label="Dirección" [error]="showIssues() ? addressProblem() : null">
              <input uiInput class="min-h-11" autocomplete="off" [value]="drafts().household.address" (input)="setHousehold('address', $event)" />
            </ui-field>
            <ui-field label="Teléfono de la casa" optional>
              <input uiInput class="min-h-11" type="tel" autocomplete="off" [value]="drafts().household.phone" (input)="setHousehold('phone', $event)" />
            </ui-field>
          </div>
          <p class="text-sm text-ink-muted" data-testid="household-warning">
            {{ householdWarning }}@if (siblings(); as names) { Hermanos: {{ names }}.}
          </p>
        }
        @case ('EMERGENCY_CONTACTS') {
          <ol class="flex flex-col gap-4" aria-label="Contactos de emergencia">
            @for (contact of drafts().contacts; track contact.key; let i = $index) {
              <li class="flex flex-col gap-3 rounded-lg border border-line p-3">
                <div class="flex items-center justify-between gap-2">
                  <span class="text-sm font-semibold text-ink-strong">Contacto {{ i + 1 }}</span>
                  <span class="flex gap-1">
                    <button uiButton variant="ghost" size="sm" iconOnly type="button" class="min-h-11 min-w-11" [attr.aria-label]="'Subir el contacto ' + (i + 1)" [disabled]="i === 0" (click)="moveContact(i, -1)">
                      <ui-icon name="arrow-up" />
                    </button>
                    <button uiButton variant="ghost" size="sm" iconOnly type="button" class="min-h-11 min-w-11" [attr.aria-label]="'Bajar el contacto ' + (i + 1)" [disabled]="i === drafts().contacts.length - 1" (click)="moveContact(i, 1)">
                      <ui-icon name="arrow-down" />
                    </button>
                    <button uiButton variant="ghost" size="sm" iconOnly type="button" class="min-h-11 min-w-11" [attr.aria-label]="'Quitar el contacto ' + (i + 1)" [disabled]="!canRemove()" (click)="removeContact(i)">
                      <ui-icon name="trash-2" />
                    </button>
                  </span>
                </div>
                <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <ui-field label="Nombre" [error]="showIssues() ? contactProblems(contact).name ?? null : null">
                    <input uiInput class="min-h-11" autocomplete="off" [value]="contact.name" (input)="setContact(i, 'name', $event)" />
                  </ui-field>
                  <ui-field label="Parentesco" optional>
                    <input uiInput class="min-h-11" autocomplete="off" [value]="contact.relationship" (input)="setContact(i, 'relationship', $event)" />
                  </ui-field>
                  <ui-field label="Teléfono" [error]="showIssues() ? contactProblems(contact).phone ?? null : null">
                    <input uiInput class="min-h-11" type="tel" autocomplete="off" [value]="contact.phone" (input)="setContact(i, 'phone', $event)" />
                  </ui-field>
                </div>
              </li>
            }
          </ol>
          <div>
            <button uiButton variant="ghost" type="button" class="min-h-11" [disabled]="!canAdd()" (click)="addContact()">
              <ui-icon name="circle-plus" class="text-base" /> Agregar contacto
            </button>
          </div>
        }
        @case ('HEALTH') {
          <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <ui-field label="Tipo de sangre" optional>
              <select uiSelect class="min-h-11" (change)="setHealth('bloodType', $event)">
                <option value="" [selected]="!drafts().health.bloodType">Sin registrar</option>
                @for (type of bloodTypes(); track type) {
                  <option [value]="type" [selected]="drafts().health.bloodType === type">{{ type }}</option>
                }
              </select>
            </ui-field>
          </div>
          <ui-field label="Medicamentos" optional [hint]="drafts().health.medications.length + ' / ' + maxMedications">
            <textarea uiInput rows="3" [attr.maxlength]="maxMedications" [value]="drafts().health.medications" (input)="setHealth('medications', $event)"></textarea>
          </ui-field>
          <fieldset class="flex flex-col gap-3">
            <legend class="text-sm font-medium text-ink-strong">Alergias y condiciones</legend>
            @for (item of drafts().health.items; track item.key; let i = $index) {
              <div class="flex flex-col gap-3 rounded-lg border border-line p-3">
                <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <ui-field label="Tipo">
                    <select uiSelect class="min-h-11" (change)="setItem(i, 'kind', $event)">
                      @for (kind of kinds; track kind) {
                        <option [value]="kind" [selected]="item.kind === kind">{{ kindLabels[kind] }}</option>
                      }
                    </select>
                  </ui-field>
                  <ui-field label="Nombre" [error]="showIssues() ? itemProblems(item).name ?? null : null">
                    <input uiInput class="min-h-11" autocomplete="off" [value]="item.name" (input)="setItem(i, 'name', $event)" />
                  </ui-field>
                  <ui-field label="Severidad">
                    <select uiSelect class="min-h-11" (change)="setItem(i, 'severity', $event)">
                      @for (severity of severities; track severity) {
                        <option [value]="severity" [selected]="item.severity === severity">{{ severityLabels[severity] }}</option>
                      }
                    </select>
                  </ui-field>
                </div>
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <ui-choice label="Mostrar en el aula">
                    <input type="checkbox" uiCheckbox [checked]="item.showInClassroom" (change)="toggleItem(i, $event)" />
                  </ui-choice>
                  <button uiButton variant="ghost" size="sm" type="button" class="min-h-11" (click)="removeItem(i)">
                    <ui-icon name="trash-2" /> Quitar
                  </button>
                </div>
              </div>
            }
            <div>
              <button uiButton variant="ghost" type="button" class="min-h-11" [disabled]="!canAddItem()" (click)="addItem()">
                <ui-icon name="circle-plus" class="text-base" /> Agregar alergia o condición
              </button>
            </div>
          </fieldset>
          <p class="text-xs text-ink-subtle">El plan de emergencia no se puede solicitar aquí; entrega el archivo en la escuela.</p>
        }
      }

      <ui-field label="Nota para la escuela" optional [hint]="note().length + ' / ' + noteMax" [error]="noteProblem()">
        <textarea uiInput rows="2" [attr.maxlength]="noteMax" [value]="note()" (input)="note.set($any($event.target).value)"></textarea>
      </ui-field>

      @if (error(); as message) {
        <p class="text-sm text-error" role="alert" data-testid="request-error">{{ message }}</p>
      }
      <div uiModalFooter class="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button uiButton variant="ghost" type="button" class="min-h-11" (click)="closeModal.emit(false)">Cancelar</button>
        <button uiButton variant="primary" type="submit" class="min-h-11" [loading]="busy()">Enviar solicitud</button>
      </div>
    </form>
  `,
})
export class ChangeRequestForm {
  readonly data = input.required<ChangeRequestFormData>();
  readonly closeModal = output<boolean>();

  private readonly http = inject(HttpClient);

  protected readonly personalFields = ['firstName', 'middleName', 'fatherName', 'motherName', 'preferredName', 'documentId', 'birthDate', 'gender', 'phone'] as const;
  protected readonly personalLabels = PERSONAL_LABELS;
  protected readonly genderOptions = Object.entries(GENDER_LABELS);
  protected readonly kinds = HEALTH_KINDS;
  protected readonly severities = HEALTH_SEVERITIES;
  protected readonly kindLabels = KIND_LABELS;
  protected readonly severityLabels = SEVERITY_LABELS;
  protected readonly maxMedications = MAX_MEDICATIONS;
  protected readonly noteMax = NOTE_MAX;
  protected readonly replaceNotice = REPLACE_NOTICE;
  protected readonly householdWarning = HOUSEHOLD_WARNING;

  /** Starts from the current values and follows the modal's data; the guardian's edits replace it. */
  protected readonly drafts = linkedSignal<RequestDrafts>(() => initialDrafts(this.data().student));
  protected readonly note = signal('');
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly showIssues = signal(false);

  protected readonly personalProblems = computed(() => personalIssues(this.drafts().personal));
  protected readonly noteProblem = computed(() => noteError(this.note()));
  /** An address the guardian changed to nothing (the API refuses it too). */
  protected readonly addressProblem = computed(() => {
    const saved = this.data().student.household?.address ?? '';
    const draft = this.drafts().household.address;
    return draft.trim() !== saved.trim() && !draft.trim() ? 'Escribe la dirección' : null;
  });
  protected readonly canAdd = computed(() => canAddContact(this.drafts().contacts));
  protected readonly canRemove = computed(() => canRemoveContact(this.drafts().contacts));
  protected readonly canAddItem = computed(() => canAddHealthItem(this.drafts().health.items));
  protected readonly siblings = computed(() => this.data().student.household?.siblings.map((s) => s.name).join(', ') ?? '');
  /** The saved blood type is kept in the list even when it isn't one of the eight (imported records). */
  protected readonly bloodTypes = computed(() => {
    const saved = this.drafts().health.bloodType;
    return saved && !(BLOOD_TYPES as readonly string[]).includes(saved) ? [...BLOOD_TYPES, saved] : [...BLOOD_TYPES];
  });

  protected isOptional(field: PersonalField): boolean {
    return ['middleName', 'motherName', 'preferredName', 'phone'].includes(field);
  }

  private update(change: (drafts: RequestDrafts) => RequestDrafts): void {
    this.drafts.update(change);
    this.error.set(null);
  }

  protected setPersonal(field: PersonalField, event: Event): void {
    const value = (event.target as HTMLInputElement | HTMLSelectElement).value;
    this.update((d) => ({ ...d, personal: { ...d.personal, [field]: value } }));
  }

  protected setHousehold(field: 'address' | 'phone', event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.update((d) => ({ ...d, household: { ...d.household, [field]: value } }));
  }

  protected setContact(index: number, field: 'name' | 'relationship' | 'phone', event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.update((d) => ({ ...d, contacts: d.contacts.map((c, i) => (i === index ? { ...c, [field]: value } : c)) }));
  }

  protected addContact(): void {
    this.update((d) => ({ ...d, contacts: addContact(d.contacts) }));
  }

  protected removeContact(index: number): void {
    this.update((d) => ({ ...d, contacts: removeContact(d.contacts, index) }));
  }

  protected moveContact(index: number, step: -1 | 1): void {
    this.update((d) => ({ ...d, contacts: moveContact(d.contacts, index, step) }));
  }

  protected contactProblems(contact: ContactDraft) {
    return contactIssues(contact);
  }

  protected setHealth(field: 'bloodType' | 'medications', event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.update((d) => ({ ...d, health: { ...d.health, [field]: value } }));
  }

  protected setItem(index: number, field: 'kind' | 'name' | 'severity', event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.update((d) => ({ ...d, health: { ...d.health, items: d.health.items.map((it, i) => (i === index ? { ...it, [field]: value } : it)) } }));
  }

  protected toggleItem(index: number, event: Event): void {
    const checked = (event.target as HTMLInputElement).checked;
    this.update((d) => ({ ...d, health: { ...d.health, items: d.health.items.map((it, i) => (i === index ? { ...it, showInClassroom: checked } : it)) } }));
  }

  protected addItem(): void {
    this.update((d) => ({ ...d, health: { ...d.health, items: addHealthItem(d.health.items) } }));
  }

  protected removeItem(index: number): void {
    this.update((d) => ({ ...d, health: { ...d.health, items: removeHealthItem(d.health.items, index) } }));
  }

  protected itemProblems(item: HealthItemDraft) {
    return healthItemIssues(item);
  }

  protected async submit(event: Event): Promise<void> {
    event.preventDefault();
    const { student, section } = this.data();
    const drafts = this.drafts();
    this.showIssues.set(true);
    if (this.noteProblem()) return;
    if (this.hasIssues(section, drafts)) return;
    if (!draftChanges(section, student, drafts)) {
      this.error.set(NO_CHANGES_MESSAGE);
      return;
    }
    this.busy.set(true);
    try {
      await firstValueFrom(this.http.post(`/api/v1/students/${student.id}/change-requests`, createBody(section, sectionPayload(section, student, drafts), this.note())));
      this.closeModal.emit(true);
    } catch (failure: unknown) {
      this.error.set(errorMessage(failure, 'No se pudo enviar la solicitud. Inténtalo de nuevo.'));
    } finally {
      this.busy.set(false);
    }
  }

  /** The same blanks the API refuses, shown beside the fields before sending. */
  private hasIssues(section: ChangeSection, drafts: RequestDrafts): boolean {
    switch (section) {
      case 'PERSONAL':
        return Object.keys(personalIssues(drafts.personal)).length > 0;
      case 'HOUSEHOLD':
        return this.addressProblem() !== null;
      case 'EMERGENCY_CONTACTS':
        return drafts.contacts.some((c) => Object.keys(contactIssues(c)).length > 0);
      case 'HEALTH':
        return drafts.health.items.some((i) => Object.keys(healthItemIssues(i)).length > 0);
    }
  }
}
