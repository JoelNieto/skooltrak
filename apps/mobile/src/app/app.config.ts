import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, withComponentInputBinding, withInMemoryScrolling } from '@angular/router';
import { appRoutes } from './app.routes';
import { apiInterceptor } from './core/api.interceptor';
import { offlineInterceptor } from './core/offline.interceptor';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    // FR-MOB-001.15: the router records scroll positions; core/scroll-memory.ts restores them once
    // the screen has rendered its data (the router's own restoration runs before the data arrives).
    provideRouter(appRoutes, withComponentInputBinding(), withInMemoryScrolling({ scrollPositionRestoration: 'disabled' })),
    // The offline layer sees the app's own `/api/...` paths, before the API's address is added.
    provideHttpClient(withFetch(), withInterceptors([offlineInterceptor, apiInterceptor])),
  ],
};
