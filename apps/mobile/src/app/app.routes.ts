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
        path: 'account',
        title: 'Mi cuenta · Skooltrak',
        loadComponent: () => import('./account/account').then((m) => m.Account),
      },
    ],
  },
  { path: '**', redirectTo: '' },
];
