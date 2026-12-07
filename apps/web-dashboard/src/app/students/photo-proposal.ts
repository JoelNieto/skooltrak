import { Badge, BadgeTone } from '#/ui';
import { httpResource } from '@angular/common/http';
import { Component, computed, input } from '@angular/core';
import { ProfilePhotoEditor } from '../core/profile-photo-editor';
import { proposalUrl } from '../core/profile-photo';

/** A photo proposal as `GET /students/:id/photo-proposals/mine` and the review queue return it (PPL-001 FR .11). */
export type ProposalStatus = 'PENDING' | 'APPROVED' | 'REJECTED';
export interface PhotoProposal {
  id: string;
  status: ProposalStatus;
  rejectionReason: string | null;
  createdAt: string;
  reviewedAt: string | null;
  /** Only while pending. */
  previewUrl: string | null;
}

/** Reasons are optional and at most this long (the server refuses more). */
export const REASON_MAX = 300;

export const PROPOSAL_REPLACE_MESSAGE = 'Ya tienes una foto en revisión. Si envías esta, la reemplaza. ¿Continuar?';

/** The state line of a guardian's latest proposal, or `null` when they never proposed. */
export function proposalState(proposal: Pick<PhotoProposal, 'status' | 'rejectionReason'> | null | undefined): { label: string; tone: BadgeTone } | null {
  if (!proposal) return null;
  switch (proposal.status) {
    case 'PENDING':
      return { label: 'Foto propuesta · en revisión', tone: 'warning' };
    case 'APPROVED':
      return { label: 'Aprobada', tone: 'success' };
    default: {
      const reason = proposal.rejectionReason?.trim();
      return { label: reason ? `Rechazada: ${reason}` : 'Rechazada', tone: 'danger' };
    }
  }
}

/** The Spanish refusal of a rejection reason before sending, or `null`. */
export function reasonError(reason: string): string | null {
  return reason.trim().length > REASON_MAX ? `El motivo no puede superar los ${REASON_MAX} caracteres.` : null;
}

/** The `POST /photo-proposals/:id/reject` body: the reason only when there is one. */
export function rejectBody(reason: string): { reason?: string } {
  const trimmed = reason.trim();
  return trimmed ? { reason: trimmed } : {};
}

/**
 * A guardian's way to propose a photo for their child, and what became of the last one. Render it
 * only when the server's `sections.photoProposal` is `propose`.
 */
@Component({
  selector: 'app-photo-proposal',
  imports: [ProfilePhotoEditor, Badge],
  template: `
    <div class="flex flex-col gap-3" data-testid="photo-proposal">
      @if (state(); as state) {
        <div class="flex items-center gap-3">
          @if (mine.value()?.proposal?.previewUrl; as preview) {
            <img [src]="preview" alt="Foto propuesta" class="h-16 w-16 rounded-full border border-line object-cover" />
          }
          <span uiBadge size="sm" [tone]="state.tone" data-testid="photo-proposal-state">{{ state.label }}</span>
        </div>
      }
      <app-profile-photo-editor
        [proposal]="true"
        [personId]="studentId()"
        [name]="name()"
        [initials]="initials()"
        [replaceMessage]="pending() ? replaceMessage : null"
        (changed)="mine.reload()"
      />
    </div>
  `,
})
export class StudentPhotoProposal {
  readonly studentId = input.required<string>();
  readonly name = input.required<string>();
  readonly initials = input.required<string>();

  protected readonly replaceMessage = PROPOSAL_REPLACE_MESSAGE;
  protected readonly mine = httpResource<{ proposal: PhotoProposal | null }>(() => `${proposalUrl(this.studentId())}/mine`);
  protected readonly state = computed(() => proposalState(this.mine.hasValue() ? this.mine.value().proposal : null));
  protected readonly pending = computed(() => this.mine.hasValue() && this.mine.value().proposal?.status === 'PENDING');
}
