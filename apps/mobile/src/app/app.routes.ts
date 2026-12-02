import { Route } from '@angular/router';
import { familyGuard, landingGuard, signedOutGuard, webOnlyGuard } from './core/guards';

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
    path: 'home',
    canActivate: [familyGuard],
    title: 'Inicio · Skooltrak',
    loadComponent: () => import('./home/home').then((m) => m.Home),
  },
  {
    path: 'account',
    canActivate: [familyGuard],
    title: 'Mi cuenta · Skooltrak',
    loadComponent: () => import('./account/account').then((m) => m.Account),
  },
  { path: '**', redirectTo: '' },
];
