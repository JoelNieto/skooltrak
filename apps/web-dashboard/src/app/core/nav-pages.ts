import { BadgeTone, UiIconName } from '#/ui';
import { HttpClient } from '@angular/common/http';
import { computed, inject, Injectable } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { map, of, switchMap, timer } from 'rxjs';
import { ADMIN_NAV } from '../admin/admin-nav';
import Auth from '../auth/auth';
import { CommunicationApi } from '../communication/communication-api';
import { NotificationsBadge } from '../notifications/notifications-badge';
import Store from './store';

export type NavItem = {
  label: string;
  icon: UiIconName;
  link: string | string[];
  count?: number | null;
  tone?: BadgeTone;
};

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

    const general: NavItem[] = [
      { label: 'Inicio', icon: 'house', link: 'home' },
      ...(can('VIEW_COURSES') ? [{ label: 'Cursos', icon: 'book-open', link: 'courses' } as NavItem] : []),
      ...(can('VIEW_FILES') ? [{ label: 'Archivos', icon: 'folder-heart', link: 'files' } as NavItem] : []),
      ...(can('VIEW_STUDENTS') ? [{ label: 'Alumnos', icon: 'users', link: 'students' } as NavItem] : []),
      ...(can('VIEW_PARENTS')
        ? [{ label: 'Padres y acudientes', icon: 'users-round', link: 'parents' } as NavItem]
        : []),
      ...(can('VIEW_TEACHERS') ? [{ label: 'Docentes', icon: 'school', link: 'teachers' } as NavItem] : []),
      ...(can('VIEW_ASSIGNMENTS') ? [{ label: 'Asignaciones', icon: 'bookmark', link: 'assignments' } as NavItem] : []),
      ...(can('VIEW_CLASS_GROUPS') ? [{ label: 'Grupos', icon: 'users', link: 'groups' } as NavItem] : []),
      // Admins reach every school's store from Tiendas (STO-001-S01); families only where it is open.
      ...(can('MANAGE_STORE')
        ? [{ label: 'Tienda', icon: 'store', link: ['/store', 'manage'] } as NavItem]
        : this.#storeVisible()
          ? [{ label: 'Tienda', icon: 'store', link: this.#storeLink(), count: cart, tone: 'action' } as NavItem]
          : []),
      ...(can('COMMUNICATION_VIEW')
        ? [
            {
              label: 'Canales',
              icon: 'megaphone',
              link: 'communication/channels',
              count: unread?.channels,
              tone: 'new',
            } as NavItem,
          ]
        : []),
      ...(can('COMMUNICATION_DIRECT') && !auth.isStudent()
        ? [
            {
              label: 'Mensajes directos',
              icon: 'message-circle',
              link: 'communication/direct',
              count: unread?.direct,
              tone: 'new',
            } as NavItem,
          ]
        : []),
      // COM-004 FR .9, .13: the school inbox, for its handlers (and admins), with what needs them.
      ...(can('COMMUNICATION_INBOX')
        ? [
            {
              label: 'Bandeja de la escuela',
              icon: 'inbox',
              link: 'communication/inbox',
              count: unread?.inbox,
              tone: 'new',
            } as NavItem,
          ]
        : []),
      // COM-003 FR .20
      ...(auth.isAdmin()
        ? [{ label: 'Conversaciones reportadas', icon: 'flag', link: 'communication/direct-reports' } as NavItem]
        : []),
    ];

    const sections: NavSection[] = [{ items: general }];
    if (auth.isStudent()) {
      sections.push({
        title: 'Estudiante',
        items: [
          { label: 'Horario', icon: 'calendar-days', link: 'student/schedule' },
          { label: 'Entregas', icon: 'file-up', link: 'student/assignments' },
          { label: 'Asistencia', icon: 'clipboard-check', link: 'student/attendance' },
        ],
      });
    }
    if (auth.isParent()) {
      sections.push({
        title: 'Padres',
        items: [
          { label: 'Portal', icon: 'users-round', link: 'parent/portal' },
          ...(can('VIEW_SCHEDULES')
            ? [{ label: 'Horario', icon: 'calendar-days', link: 'parent/schedule' } as NavItem]
            : []),
          { label: 'Progreso', icon: 'chart-column', link: 'parent/progress' },
          ...(can('VIEW_FINANCIALS')
            ? [{ label: 'Estado de cuenta', icon: 'wallet', link: 'parent/finances' } as NavItem]
            : []),
        ],
      });
    }
    if (auth.isTeacher()) {
      sections.push({
        title: 'Docentes',
        items: [
          ...(can('VIEW_SCHEDULES')
            ? [{ label: 'Mi horario', icon: 'calendar-days', link: 'teacher/schedule' } as NavItem]
            : []),
          { label: 'Asistencia', icon: 'clipboard-check', link: 'teacher/attendance' },
          { label: 'Libro de calificaciones', icon: 'star', link: 'teacher/gradebook' },
          { label: 'Reportes', icon: 'chart-line', link: 'teacher/reports' },
        ],
      });
    }
    if (auth.isAdmin()) {
      sections.push({ title: 'Administración', items: [{ label: 'Administración', icon: 'settings', link: 'admin' }] });
    }
    if (this.#isFinanceStaff()) {
      sections.push({
        title: 'Finanzas',
        items: [{ label: 'Cuentas y cobros', icon: 'landmark', link: 'financial-module' }],
      });
    }
    return sections;
  });

  readonly notificationsItem = computed(
    (): NavItem => ({
      label: 'Notificaciones',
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
            context: `Administración · ${group.title}`,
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
