import { Badge, Button, Card, CardBody, Icon, Toast } from '#/ui';
import { DatePipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, inject, input, output, signal } from '@angular/core';
import * as QRCode from 'qrcode';
import { isValidId } from '../core/validators';

/**
 * "Código de vinculación" (PPL-002 FR .5, admins): the enrollment code a guardian links their child
 * with, and the single-use QR for the welcome letter. Render it only when `sections.enrollmentCode`.
 */
@Component({
  selector: 'app-student-link-code',
  imports: [Badge, Button, Card, CardBody, DatePipe, Icon],
  template: `
    <section uiCard aria-labelledby="link-code-title" data-testid="student-link-code">
      <div uiCardBody>
        <h3 id="link-code-title" class="text-base/7 font-semibold">Código de vinculación</h3>
        <div class="flex flex-wrap items-center gap-2">
          @if (code()) {
            <span uiBadge tone="action" class="font-mono text-sm" data-testid="enrollment-code">{{ code() }}</span>
            <button uiButton variant="ghost" size="sm" iconOnly class="min-h-11 min-w-11" type="button" aria-label="Copiar código" (click)="copyCode()">
              <ui-icon name="copy" class="text-lg" />
            </button>
          } @else {
            <span class="text-sm text-ink-subtle">Sin código</span>
          }
        </div>
        <p class="text-xs text-ink-subtle">
          @if (code() && generatedAt()) {
            Generado {{ generatedAt() | date: 'dd/MM/yyyy HH:mm' }} ·
          }
          Solo administración
        </p>

        @if (qr(); as image) {
          <div class="flex flex-col gap-2">
            <!-- eslint-disable @nx/workspace-design-tokens -- QR codes need a white quiet zone to scan in dark mode -->
            <img [src]="image" alt="Código QR de conexión" class="h-40 w-40 rounded-lg border border-line bg-white p-2" />
            <!-- eslint-enable @nx/workspace-design-tokens -->
            <span class="text-xs text-ink-subtle">
              El código es de un solo uso y expira en 30 días. Regenerarlo invalida el anterior.
            </span>
          </div>
        }

        <div class="flex flex-wrap gap-2">
          <button uiButton size="sm" class="min-h-11" type="button" [loading]="qrLoading()" [disabled]="qrLoading()" (click)="showQr()">
            @if (!qrLoading()) {
              <ui-icon name="qr-code" class="text-lg" />
            }
            {{ qr() ? 'Regenerar QR' : 'Mostrar QR' }}
          </button>
          @if (qr()) {
            <button uiButton size="sm" class="min-h-11" type="button" (click)="copyLink()">
              <ui-icon name="link" class="text-lg" />
              Copiar enlace
            </button>
          }
          <button uiButton variant="ghost" size="sm" class="min-h-11" type="button" [loading]="regenerating()" [disabled]="regenerating()" (click)="regenerate()">
            @if (!regenerating()) {
              <ui-icon name="refresh-cw" class="text-lg" />
            }
            Regenerar código
          </button>
        </div>
      </div>
    </section>
  `,
})
export class StudentLinkCode {
  readonly studentId = input.required<string>();
  readonly code = input<string | null | undefined>(null);
  readonly generatedAt = input<string | null | undefined>(null);
  /** The code was replaced: reload the profile. */
  readonly regenerated = output<void>();

  private readonly http = inject(HttpClient);
  private readonly toasts = inject(Toast);

  protected readonly regenerating = signal(false);
  protected readonly qr = signal<string | null>(null);
  protected readonly qrLoading = signal(false);
  private readonly connectUrl = signal<string | null>(null);

  protected regenerate() {
    if (!isValidId(this.studentId())) return;
    if (!window.confirm('Regenerar el código revocará el actual. ¿Continuar?')) return;
    this.regenerating.set(true);
    this.http.post(`/api/v1/students/${this.studentId()}/enrollment-code/regenerate`, {}).subscribe({
      next: () => {
        this.regenerating.set(false);
        this.toasts.showSuccess('Código regenerado');
        this.regenerated.emit();
      },
      error: () => {
        this.regenerating.set(false);
        this.toasts.showError('No se pudo regenerar el código');
      },
    });
  }

  protected async copyCode() {
    const code = this.code();
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      this.toasts.showSuccess('Código copiado');
    } catch {
      this.toasts.showError('No se pudo copiar el código');
    }
  }

  /** Issues a fresh single-use child-connect token and draws it client-side. */
  protected showQr() {
    if (!isValidId(this.studentId())) return;
    this.qrLoading.set(true);
    this.http.post<{ token: string; url: string }>('/api/v1/auth/child-connect/issue', { studentId: this.studentId() }).subscribe({
      next: async ({ url }) => {
        try {
          this.qr.set(await QRCode.toDataURL(url, { width: 320, margin: 2 }));
          this.connectUrl.set(url);
        } catch {
          this.toasts.showError('No se pudo generar el código QR');
        } finally {
          this.qrLoading.set(false);
        }
      },
      error: () => {
        this.qrLoading.set(false);
        this.toasts.showError('No se pudo generar el código de conexión');
      },
    });
  }

  protected async copyLink() {
    const url = this.connectUrl();
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      this.toasts.showSuccess('Enlace copiado');
    } catch {
      this.toasts.showError('No se pudo copiar el enlace');
    }
  }
}
