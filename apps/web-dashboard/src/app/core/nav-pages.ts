import { BadgeTone, UiIconName } from '#/ui';
import { HttpClient } from '@angular/common/http';
import { computed, inject, Injectable } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { catchError, map, of, switchMap, timer } from 'rxjs';
import { ADMIN_NAV } from '../admin/admin-nav';
import Auth from '../auth/auth';
import { CommunicationApi } from '../communication/communication-api';
import { NotificationsBadge } from '../notifications/notifications-badge';
import { es } from './i18n/es';
import { I18n } from './i18n/i18n';
import Store from './store';

export type NavItem = {
  /** Stable across languages: what the sidebar tracks its links by. */
  id: string;
  label: string;
  icon: UiIconName;
  link: string | string[];
  count?: number | null;
  tone?: BadgeTone;
};

type NavKey = keyof typeof es.nav;

export type NavSection = { title?: string; items: NavItem[] };

/** A page the user may open, as the ⌘K palette lists it. */
export type NavPage = {
  label: string;
  icon: UiIconName;
  /** Absolute router commands. */
  link: string[];
  /** The section it lives in, to tell apart "Cursos" in the menu from "Cursos" in Administración. */
  context?: string;
};

/** STO-001-S03 BR .18: what `GET /api/v1/store/manage/badge` answers. */
export type StoreBadge = { schools: number; newOrders: number };

/**
 * STO-001-S03: the *Tienda* item. Admins (`MANAGE_STORE`) and managers (`OPERATE_STORE` with at least one store)
 * go to Tiendas with the count of new orders; everyone else gets the buyer item while the school's store is on.
 */
export function storeNavItem(input: {
  canManage: boolean;
  canOperate: boolean;
  badge: StoreBadge | undefined;
  storeVisible: boolean;
  buyerLink: string[];
  cart: number;
  /** The item's text in the active language. */
  label?: string;
}): NavItem | null {
  const item = { id: 'store', label: input.label ?? es.nav.store, icon: 'store' } as const;
  const manager = input.canOperate && (input.badge?.schools ?? 0) > 0;
  if (input.canManage || manager) {
    return { ...item, link: ['/store', 'manage'], count: input.badge?.newOrders, tone: 'new' };
  }
  return input.storeVisible ? { ...item, link: input.buyerLink, count: input.cart, tone: 'action' } : null;
}

/**
 * The pages the signed-in user may open: one list behind both the sidebar and the command palette
 * (DSG-001-S09 BR .5), so a page missing from the sidebar is missing from the palette too.
 */
@Injectable({ providedIn: 'root' })
export class NavPages {
  readonly #auth = inject(Auth);
  readonly #store = inject(Store);
  readonly #http = inject(HttpClient);
  readonly #notifications = inject(NotificationsBadge);
  readonly #i18n = inject(I18n);

  /** COM-003 FR .15: unread channel posts and direct messages. */
  readonly #unread = inject(CommunicationApi).unread;

  /** STO-001-S01 FR .3: families only see the store of a school whose store is open or paused. */
  readonly #storeVisible = computed(() => {
    const status = this.#store.currentSchool()?.storeStatus;
    return status === 'OPEN' || status === 'PAUSED';
  });

  readonly #cartCount = rxResource({
    params: () => ({
      schoolId:
        this.#storeVisible() && !this.#auth.hasPermission('MANAGE_STORE')
          ? (this.#store.currentSchool()?.id ?? '')
          : '',
    }),
    stream: ({ params }) => {
      if (!params.schoolId) {
        return of(0);
      }
      const schoolId = params.schoolId;
      return timer(0, 120000).pipe(
        switchMap(() => this.#http.get<Array<{ quantity?: number }>>(`/api/v1/store/cart`, { params: { schoolId } })),
        map((items) => (items ?? []).reduce((sum, item) => sum + (item.quantity ?? 0), 0)),
      );
    },
  });

  /** STO-001-S03 BR .18: the stores the caller manages and their new orders (admins and managers only). */
  readonly #storeBadge = rxResource({
    params: () => ({ enabled: this.#auth.hasPermission('MANAGE_STORE') || this.#auth.hasPermission('OPERATE_STORE') }),
    stream: ({ params }) =>
      params.enabled
        ? timer(0, 120000).pipe(
            switchMap(() =>
              this.#http.get<StoreBadge>('/api/v1/store/manage/badge').pipe(catchError(() => of(undefined))),
            ),
          )
        : of(undefined),
  });

  /** Finance staff: admins, or staff holding VIEW_FINANCIALS (parents see their own account instead). */
  readonly #isFinanceStaff = computed(
    () =>
      this.#auth.isAdmin() ||
      (this.#auth.hasPermission('VIEW_FINANCIALS') && !this.#auth.isParent() && !this.#auth.isStudent()),
  );

  /** Shell hosts the store at `/store` (directory) and `/store/:slug` (catalog); `/store/manage` is Tiendas. */
  readonly #storeLink = computed((): string[] => {
    const slug = this.#store.currentSchool()?.slug;
    return slug ? ['/store', slug] : ['/store'];
  });

  readonly sections = computed((): NavSection[] => {
    const auth = this.#auth;
    const can = (p: string) => auth.hasPermission(p);
    const unread = this.#unread.hasValue() ? this.#unread.value() : undefined;
    const cart = this.#cartCount.hasValue() ? this.#cartCount.value() : 0;

    const t = this.#i18n.t;
    const item = (id: NavKey, icon: UiIconName, link: string, extra: Partial<NavItem> = {}): NavItem => ({
      id,
      label: t(`nav.${id}`),
      icon,
      link,
      ...extra,
    });

    const general: NavItem[] = [
      item('home', 'house', 'home'),
      ...(can('VIEW_COURSES') ? [item('courses', 'book-open', 'courses')] : []),
      ...(can('VIEW_FILES') ? [item('files', 'folder-heart', 'files')] : []),
      ...(can('VIEW_STUDENTS') ? [item('students', 'users', 'students')] : []),
      ...(can('VIEW_PARENTS') ? [item('parents', 'users-round', 'parents')] : []),
      ...(can('VIEW_TEACHERS') ? [item('teachers', 'school', 'teachers')] : []),
      ...(can('VIEW_ASSIGNMENTS') ? [item('assignments', 'bookmark', 'assignments')] : []),
      // ACA-004: teachers write quizzes, students take theirs.
      ...(can('MANAGE_QUIZZES') || (auth.isStudent() && can('VIEW_QUIZZES'))
        ? [item('quizzes', 'list-checks', 'quizzes')]
        : []),
      ...(can('VIEW_CLASS_GROUPS') ? [item('groups', 'users', 'groups')] : []),
      // Admins and managers reach their stores from Tiendas (STO-001-S01, S03); families only where it is open.
      ...[
        storeNavItem({
          canManage: can('MANAGE_STORE'),
          canOperate: can('OPERATE_STORE'),
          badge: this.#storeBadge.hasValue() ? this.#storeBadge.value() : undefined,
          storeVisible: this.#storeVisible(),
          buyerLink: this.#storeLink(),
          cart,
          label: t('nav.store'),
        }),
      ].filter((i): i is NavItem => !!i),
      ...(can('COMMUNICATION_VIEW')
        ? [item('channels', 'megaphone', 'communication/channels', { count: unread?.channels, tone: 'new' })]
        : []),
      ...(can('COMMUNICATION_DIRECT') && !auth.isStudent()
        ? [item('directMessages', 'message-circle', 'communication/direct', { count: unread?.direct, tone: 'new' })]
        : []),
      // COM-004 FR .9, .13: the school inbox, for its handlers (and admins), with what needs them.
      ...(can('COMMUNICATION_INBOX')
        ? [item('schoolInbox', 'inbox', 'communication/inbox', { count: unread?.inbox, tone: 'new' })]
        : []),
      // COM-003 FR .20
      ...(auth.isAdmin() ? [item('reportedConversations', 'flag', 'communication/direct-reports')] : []),
    ];

    const sections: NavSection[] = [{ items: general }];
    if (auth.isStudent()) {
      sections.push({
        title: t('nav.studentSection'),
        items: [
          item('schedule', 'calendar-days', 'student/schedule'),
          item('attendance', 'clipboard-check', 'student/attendance'),
        ],
      });
    }
    if (auth.isParent()) {
      sections.push({
        title: t('nav.parentsSection'),
        items: [
          item('portal', 'users-round', 'parent/portal'),
          ...(can('VIEW_SCHEDULES') ? [item('schedule', 'calendar-days', 'parent/schedule')] : []),
          item('progress', 'chart-column', 'parent/progress'),
          ...(can('VIEW_FINANCIALS') ? [item('accountStatement', 'wallet', 'parent/finances')] : []),
        ],
      });
    }
    if (auth.isTeacher()) {
      sections.push({
        title: t('nav.teachersSection'),
        items: [
          ...(can('VIEW_SCHEDULES') ? [item('mySchedule', 'calendar-days', 'teacher/schedule')] : []),
          item('attendance', 'clipboard-check', 'teacher/attendance'),
          item('gradebook', 'star', 'teacher/gradebook'),
          item('reports', 'chart-line', 'teacher/reports'),
        ],
      });
    }
    if (auth.isAdmin()) {
      sections.push({ title: t('nav.administration'), items: [item('administration', 'settings', 'admin')] });
    }
    if (this.#isFinanceStaff()) {
      sections.push({
        title: t('nav.finance'),
        items: [item('accountsAndCharges', 'landmark', 'financial-module')],
      });
    }
    return sections;
  });

  readonly notificationsItem = computed(
    (): NavItem => ({
      id: 'notifications',
      label: this.#i18n.t('nav.notifications'),
      icon: 'bell',
      link: 'notifications',
      count: this.#notifications.unread.hasValue() ? this.#notifications.unread.value() : 0,
      tone: 'new',
    }),
  );

  /** Every page of the sidebar (plus the pages of Administración the user may open), as absolute links. */
  readonly pages = computed((): NavPage[] => {
    const pages: NavPage[] = [];
    for (const section of this.sections()) {
      for (const item of section.items) {
        pages.push({ label: item.label, icon: item.icon, link: absolute(item.link), context: section.title });
      }
    }
    const notifications = this.notificationsItem();
    pages.push({ label: notifications.label, icon: notifications.icon, link: absolute(notifications.link) });
    if (this.#auth.isAdmin()) {
      for (const group of ADMIN_NAV) {
        for (const item of group.items) {
          if (!item.path || (item.permission && !this.#auth.hasPermission(item.permission))) continue;
          pages.push({
            label: item.label,
            icon: item.icon,
            link: ['/admin', item.path],
            // The admin rail's own names are translated with those screens (S19).
            context: `${this.#i18n.t('nav.administration')} · ${group.title}`,
          });
        }
      }
    }
    return pages;
  });
}

/** The sidebar's links are relative to the dashboard shell (`home`); the palette navigates from anywhere. */
function absolute(link: string | string[]): string[] {
  if (Array.isArray(link)) return link;
  return ['/', ...link.split('/')];
}
