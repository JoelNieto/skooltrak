import { Route } from '@angular/router';
import { activeSchoolGuard, familyGuard, landingGuard, signedOutGuard, webOnlyGuard } from './core/guards';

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
    canActivate: [familyGuard],
    title: 'Elige un colegio · Skooltrak',
    loadComponent: () => import('./schools/school-picker').then((m) => m.SchoolPicker),
  },
  {
    path: 'notifications-intro',
    canActivate: [familyGuard],
    title: 'Notificaciones · Skooltrak',
    loadComponent: () => import('./notifications/notifications-intro').then((m) => m.NotificationsIntro),
  },
  // The guardian's app: an active school, the school header and the bottom tabs (MOB-003 §7).
  {
    path: '',
    canActivate: [familyGuard, activeSchoolGuard],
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
