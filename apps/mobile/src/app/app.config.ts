import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, withComponentInputBinding, withInMemoryScrolling, withViewTransitions } from '@angular/router';
import { appRoutes } from './app.routes';
import { apiInterceptor } from './core/api.interceptor';
import { offlineInterceptor } from './core/offline.interceptor';
import { onScreenTransition } from './core/screen-transitions';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    // FR-MOB-001.15: the router records scroll positions; core/scroll-memory.ts restores them once
    // the screen has rendered its data (the router's own restoration runs before the data arrives).
    // FR-MOB-001.17 (MOB-001-S08): screens slide in and out, tabs cross-fade (core/screen-transitions.ts).
    provideRouter(
      appRoutes,
      withComponentInputBinding(),
      withInMemoryScrolling({ scrollPositionRestoration: 'disabled' }),
      withViewTransitions({ skipInitialTransition: true, onViewTransitionCreated: onScreenTransition }),
    ),
    // The offline layer sees the app's own `/api/...` paths, before the API's address is added.
    provideHttpClient(withFetch(), withInterceptors([offlineInterceptor, apiInterceptor])),
  ],
};
