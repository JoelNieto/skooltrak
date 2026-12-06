import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Breadcrumbs } from './breadcrumbs';
import { PageHeader } from './page-header';

@Component({
  imports: [Breadcrumbs, PageHeader],
  template: `
    <ui-breadcrumbs
      class="trail"
      [items]="[{ label: 'Inicio', link: '/' }, { label: 'Administración' }, { label: 'Cursos', link: ['/courses'] }]"
    />
    <lib-page-header title="Cursos" [breadcrumbs]="[{ label: 'Inicio', link: '/' }, { label: 'Cursos' }]" />
    <lib-page-header title="Sin ruta" class="no-trail" />
    <ui-breadcrumbs class="current" [items]="[{ label: 'Inicio', link: '/' }, { label: 'Actual' }]" />
  `,
})
class Host {}

function setup() {
  TestBed.configureTestingModule({ imports: [Host], providers: [provideRouter([])] });
  const fixture = TestBed.createComponent(Host);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('ui-breadcrumbs', () => {
  it('renders links, plain sections and the current page', () => {
    const root = setup();
    const trail = root.querySelector('.trail') as HTMLElement;
    expect(trail.querySelector('nav')?.getAttribute('aria-label')).toBe('Ruta de navegación');
    const items = trail.querySelectorAll('li');
    expect(items.length).toBe(3);
    expect(items[0].querySelector('a')?.getAttribute('href')).toBe('/');
    expect(items[1].querySelector('a')).toBeNull(); // no link → text
    // a last item with a link is a link (a parent, when the title names the page)
    expect(items[2].querySelector('a')?.getAttribute('href')).toBe('/courses');
    expect(items[2].querySelector('[aria-current]')).toBeNull();
  });

  it('marks a last item without a link as the current page', () => {
    const root = setup();
    const last = root.querySelectorAll('.current li')[1];
    expect(last.querySelector('a')).toBeNull();
    expect(last.querySelector('[aria-current="page"]')?.textContent).toContain('Actual');
  });

  it('is rendered by the page header only when breadcrumbs are given', () => {
    const root = setup();
    const [withTrail, withoutTrail] = Array.from(root.querySelectorAll('lib-page-header'));
    // The last crumb repeats the title ("Cursos"), so the header drops it.
    expect(withTrail.querySelectorAll('ui-breadcrumbs li').length).toBe(1);
    expect(withTrail.querySelector('h1')?.textContent).toContain('Cursos');
    expect(withoutTrail.querySelector('ui-breadcrumbs')).toBeNull();
  });
});
