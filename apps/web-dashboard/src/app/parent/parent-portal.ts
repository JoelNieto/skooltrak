import { Button, Card, CardBody, Icon, PageHeader, Spinner, Toast, UiInput } from '#/ui';
import { HttpClient } from '@angular/common/http';
import { afterRenderEffect, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { apiErrorMessage } from '../core/api-error-message';
import { I18n } from '../core/i18n/i18n';
import { FAMILY_TEXTS } from './i18n/family.texts';
import { LinkedChild, ParentContext } from './parent-context.service';

interface ParentMeResponse {
  id: string;
  organizationId: string;
  students: Array<{
    id: string;
    firstName: string;
    fatherName: string;
    school: { id: string; name: string; shortName: string; logo: string } | null;
    classGroup: { id: string; name: string } | null;
  }>;
}

@Component({
  selector: 'app-parent-portal',
  imports: [Spinner, Card, CardBody, UiInput, Button, FormsModule, PageHeader, Icon, RouterLink],
  template: `
    <lib-page-header [title]="t('portal.title')" [subtitle]="t('portal.subtitle')" />

    <div uiCard class="mt-6">
      <div uiCardBody>
        <div class="flex items-center justify-between">
          <h2 class="text-lg font-semibold text-ink-strong">{{ t('portal.linkedChildren') }}</h2>
          <button uiButton variant="primary" size="sm" (click)="openAddChild()">
            <ui-icon name="plus" class="text-lg" />
            {{ t('portal.addChild') }}
          </button>
        </div>

        @if (loading()) {
          <div class="flex justify-center py-8">
            <span uiSpinner></span>
          </div>
        } @else if (children().length === 0) {
          <div class="py-8 text-center text-ink-muted">
            {{ t('portal.noChildren') }}
          </div>
        } @else {
          <div class="grid gap-4 md:grid-cols-2 mt-2">
            @for (child of children(); track child.studentId) {
              <div class="flex flex-col gap-1 border border-line rounded-lg p-4 hover:border-primary transition-colors">
                <button type="button" class="text-left" (click)="openChild(child)">
                  <p class="font-semibold text-ink-strong">{{ child.name }}</p>
                  <p class="text-sm text-ink-muted">{{ child.schoolName || t('portal.school') }}</p>
                  @if (child.classGroupName) {
                    <p class="text-sm text-ink-muted">{{ t('portal.group', { name: child.classGroupName }) }}</p>
                  }
                </button>
                <!-- PPL-002 §7: guardians open their child's profile from here. -->
                <a
                  class="link link-primary inline-flex min-h-11 items-center self-start text-sm"
                  [routerLink]="['/students', child.studentId]"
                  [attr.aria-label]="t('portal.viewProfileOf', { name: child.name })"
                >
                  {{ t('portal.viewProfile') }}
                </a>
              </div>
            }
          </div>
        }
      </div>
    </div>

    @if (showAddChild()) {
      <div class="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-50">
        <div uiCard class="w-full max-w-md">
          <div uiCardBody>
            <h3 class="text-lg font-semibold text-ink-strong">{{ t('portal.addChild') }}</h3>
            <p class="text-sm text-ink-muted">{{ t('portal.enterCode') }}</p>

            <input uiInput class="mt-2 uppercase" [placeholder]="t('portal.code')" [(ngModel)]="addCode" />

            @if (addError(); as error) {
              <p class="text-error text-sm mt-2">{{ error.apiText || t(error.key) }}</p>
            }

            <div class="flex justify-end gap-2 mt-4">
              <button uiButton variant="ghost" size="sm" (click)="closeAddChild()">{{ t('portal.cancel') }}</button>
              <button
                uiButton
                [loading]="addLoading()"
                variant="primary"
                size="sm"
                [disabled]="addLoading()"
                (click)="submitAddChild()"
              >
                @if (!addLoading()) {
                  {{ t('portal.link') }}
                }
              </button>
            </div>
          </div>
        </div>
      </div>
    }
  `,
})
export default class ParentPortal {
  private http = inject(HttpClient);
  private toasts = inject(Toast);
  private ctx = inject(ParentContext);
  private router = inject(Router);
  protected readonly t = inject(I18n).area(FAMILY_TEXTS);

  public loading = signal(true);
  public children = signal<LinkedChild[]>([]);
  public showAddChild = signal(false);
  public addCode = '';
  public addLoading = signal(false);
  /** The API's own text, else ours, written when shown. */
  public addError = signal<{ key: 'portal.codeRequired' | 'portal.linkFailed'; apiText?: string } | null>(null);

  constructor() {
    afterRenderEffect(() => {
      this.loadChildren();
    });
  }

  loadChildren() {
    this.loading.set(true);
    this.http.get<ParentMeResponse[]>('/api/v1/parents/me').subscribe({
      next: (parents) => {
        const list: LinkedChild[] = [];
        for (const p of parents ?? []) {
          for (const s of p.students ?? []) {
            list.push({
              studentId: s.id,
              name: `${s.firstName} ${s.fatherName}`,
              schoolId: s.school?.id ?? '',
              schoolName: s.school?.name ?? '',
              organizationId: p.organizationId,
              classGroupName: s.classGroup?.name ?? null,
            });
          }
        }
        this.children.set(list);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.toasts.showError(this.t('portal.childrenFailed'));
      },
    });
  }

  openAddChild() {
    this.addCode = '';
    this.addError.set(null);
    this.showAddChild.set(true);
  }

  closeAddChild() {
    this.showAddChild.set(false);
  }

  submitAddChild() {
    const code = this.addCode.trim().toUpperCase();
    if (!code) {
      this.addError.set({ key: 'portal.codeRequired' });
      return;
    }
    this.addLoading.set(true);
    this.addError.set(null);
    this.http
      .post<{ status?: string; message?: string }>('/api/v1/auth/link-child', { enrollmentCode: code })
      .subscribe({
        next: (res) => {
          this.addLoading.set(false);
          this.showAddChild.set(false);
          this.toasts.showSuccess(res?.message || this.t('portal.linked'));
          this.loadChildren();
        },
        error: (err) => {
          this.addLoading.set(false);
          this.addError.set({ key: 'portal.linkFailed', apiText: apiErrorMessage(err, '') });
        },
      });
  }

  openChild(child: LinkedChild) {
    this.ctx.select(child);
    // Navigate to the child's progress view (per-child org context)
    this.router.navigate(['/parent/progress']);
  }
}
