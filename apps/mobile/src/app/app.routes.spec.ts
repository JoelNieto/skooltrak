import { inject } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Route, Router } from '@angular/router';
import { appRoutes } from './app.routes';

function find(routes: Route[], path: string): Route | undefined {
  for (const route of routes) {
    if (route.path === path) return route;
    const nested = route.children ? find(route.children, path) : undefined;
    if (nested) return nested;
  }
  return undefined;
}

describe('the retired /messages/new composer (COM-006 BR .7)', () => {
  function redirect(queryParams: Record<string, string>): string {
    const route = find(appRoutes, 'messages/new');
    expect(typeof route?.redirectTo).toBe('function');
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    return TestBed.runInInjectionContext(() => {
      const tree = (
        route?.redirectTo as (c: { queryParams: Record<string, string> }) => ReturnType<Router['parseUrl']>
      )({ queryParams });
      return inject(Router).serializeUrl(tree);
    });
  }

  it('@BR-COM-006.7 redirects to Mensajes with the sheet to open', () => {
    expect(redirect({})).toBe('/messages?escribir=1');
  });

  it('@BR-COM-006.7 carries the child, the teacher and the note, and drops anything else', () => {
    const url = redirect({
      forChild: 'ana',
      toTeacher: 'tomas',
      about: 'Taller de fracciones',
      toSchool: 'sch-1',
      x: 'y',
    });
    const query = new URL(url, 'http://app').searchParams;
    expect(url.startsWith('/messages?')).toBe(true);
    expect(Object.fromEntries(query)).toEqual({
      escribir: '1',
      forChild: 'ana',
      toTeacher: 'tomas',
      about: 'Taller de fracciones',
    });
  });
});
