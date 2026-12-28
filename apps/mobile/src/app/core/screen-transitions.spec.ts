import { navKind } from './screen-transitions';

/** MOB-001-S08: how each screen change moves. */
describe('navKind (FR-MOB-001.17)', () => {
  it('@FR-MOB-001.17 slides deeper screens in, and back out', () => {
    expect(navKind('/courses', '/courses/ana/c-math?periodId=p1', 'imperative')).toBe('forward');
    expect(navKind('/courses/ana/c-math', '/courses/ana/c-math/assignments/a-1', 'imperative')).toBe('forward');
    expect(navKind('/messages', '/messages/direct/d-1', 'imperative')).toBe('forward');
    expect(navKind('/home', '/schedule?child=ana', 'imperative')).toBe('forward');
    expect(navKind('/account', '/tareas?child=beto', 'imperative')).toBe('forward');
    expect(navKind('/notifications', '/courses/ana/c-math', 'imperative')).toBe('forward');
    // A history back, whatever the screens.
    expect(navKind('/courses/ana/c-math/assignments/a-1', '/tareas', 'popstate')).toBe('back');
    // An in-app link to a shallower screen of the same tab.
    expect(navKind('/courses/ana/c-math/assignments/a-1', '/courses/ana/c-math', 'imperative')).toBe('back');
    expect(navKind('/courses/ana/c-math', '/courses', 'imperative')).toBe('back');
    // STO-001-S11: the store belongs to Más, where it is opened from.
    expect(navKind('/store/colegio-e2e', '/account', 'imperative')).toBe('back');
    expect(navKind('/notifications', '/home', 'imperative')).toBe('back');
  });

  it('@FR-MOB-001.17 cross-fades between tabs', () => {
    expect(navKind('/home', '/messages', 'imperative')).toBe('tab');
    expect(navKind('/courses/ana/c-math', '/messages', 'imperative')).toBe('tab');
    expect(navKind('/tareas', '/account', 'imperative')).toBe('tab');
  });

  it('doesn’t move on the first screen, outside the frame, or on the same screen', () => {
    expect(navKind(null, '/home', 'imperative')).toBe('none');
    expect(navKind('/sign-in', '/home', 'imperative')).toBe('none');
    expect(navKind('/schools', '/home', 'imperative')).toBe('none');
    expect(navKind('/home', '/sign-in', 'imperative')).toBe('none');
    expect(navKind('/tareas?child=ana', '/tareas?child=beto', 'imperative')).toBe('none');
    expect(navKind('/schedule?child=ana', '/schedule?child=ana&day=MONDAY', 'imperative')).toBe('none');
  });
});
