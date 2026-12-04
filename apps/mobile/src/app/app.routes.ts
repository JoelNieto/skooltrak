import { Route } from '@angular/router';
import {
  activeSchoolGuard,
  familyGuard,
  landingGuard,
  noPendingDeletionGuard,
  signedOutGuard,
  webOnlyGuard,
} from './core/guards';

export const appRoutes: Route[] = [
  { path: '', pathMatch: 'full', canActivate: [landingGuard], children: [] },
  {
    path: 'sign-in',
    canActivate: [signedOutGuard],
    title: 'Iniciar sesión · Skooltrak',
    loadComponent: () => import('./sign-in/sign-in').then((m) => m.SignIn),
  },
  {
    path: 'web-only',
    canActivate: [webOnlyGuard],
    title: 'Skooltrak',
    loadComponent: () => import('./web-only/web-only').then((m) => m.WebOnly),
  },
  {
    path: 'schools',
    canActivate: [familyGuard, noPendingDeletionGuard],
    title: 'Elige un colegio · Skooltrak',
    loadComponent: () => import('./schools/school-picker').then((m) => m.SchoolPicker),
  },
  {
    path: 'notifications-intro',
    canActivate: [familyGuard, noPendingDeletionGuard],
    title: 'Notificaciones · Skooltrak',
    loadComponent: () => import('./notifications/notifications-intro').then((m) => m.NotificationsIntro),
  },
  // MOB-001-S04: deleting the account (FR-MOB-001.11, BR-MOB-001.9).
  {
    path: 'account/delete',
    canActivate: [familyGuard],
    title: 'Eliminar mi cuenta · Skooltrak',
    loadComponent: () => import('./account/delete-account').then((m) => m.DeleteAccount),
  },
  {
    path: 'account/deletion-requested',
    canActivate: [signedOutGuard],
    title: 'Solicitud recibida · Skooltrak',
    loadComponent: () => import('./account/deletion-requested').then((m) => m.DeletionRequested),
  },
  {
    path: 'keep-account',
    canActivate: [familyGuard],
    title: 'Tu cuenta · Skooltrak',
    loadComponent: () => import('./account/keep-account').then((m) => m.KeepAccount),
  },
  // The guardian's app: an active school, the school header and the bottom tabs (MOB-003 §7).
  {
    path: '',
    canActivate: [familyGuard, noPendingDeletionGuard, activeSchoolGuard],
    loadComponent: () => import('./family/family-shell').then((m) => m.FamilyShell),
    children: [
      {
        path: 'home',
        title: 'Inicio · Skooltrak',
        loadComponent: () => import('./home/home').then((m) => m.Home),
      },
      {
        path: 'courses',
        title: 'Cursos · Skooltrak',
        loadComponent: () => import('./courses/courses').then((m) => m.Courses),
      },
      {
        path: 'courses/:studentId/:courseId',
        title: 'Curso · Skooltrak',
        loadComponent: () => import('./courses/course-detail').then((m) => m.CourseDetail),
      },
      {
        path: 'courses/:studentId/:courseId/assignments/:assignmentId',
        title: 'Tarea · Skooltrak',
        loadComponent: () => import('./courses/assignment').then((m) => m.AssignmentPage),
      },
      {
        path: 'tareas',
        title: 'Tareas · Skooltrak',
        loadComponent: () => import('./assignments/tareas').then((m) => m.TareasPage),
      },
      {
        path: 'schedule',
        title: 'Horario · Skooltrak',
        loadComponent: () => import('./schedule/schedule').then((m) => m.Schedule),
      },
      {
        path: 'messages',
        title: 'Mensajes · Skooltrak',
        loadComponent: () => import('./messages/messages').then((m) => m.Messages),
      },
      {
        path: 'messages/new',
        title: 'Nuevo mensaje · Skooltrak',
        loadComponent: () => import('./messages/new-message').then((m) => m.NewMessage),
      },
      {
        path: 'messages/channels/:id',
        title: 'Canal · Skooltrak',
        loadComponent: () => import('./messages/channel-view').then((m) => m.ChannelView),
      },
      {
        path: 'messages/direct/:id',
        title: 'Conversación · Skooltrak',
        loadComponent: () => import('./messages/direct-view').then((m) => m.DirectView),
      },
      {
        path: 'notifications',
        title: 'Notificaciones · Skooltrak',
        loadComponent: () => import('./notifications/notification-center').then((m) => m.NotificationCenter),
      },
      {
        path: 'account',
        title: 'Mi cuenta · Skooltrak',
        loadComponent: () => import('./account/account').then((m) => m.Account),
      },
    ],
  },
  { path: '**', redirectTo: '' },
];
