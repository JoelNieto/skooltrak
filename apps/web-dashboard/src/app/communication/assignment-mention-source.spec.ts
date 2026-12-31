import type { MentionableAssignment } from '@/shared';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import Auth from '../auth/auth';
import { provideI18n } from '../core/i18n/i18n';
import { injectAssignmentMentions, MENTION_DEBOUNCE_MS } from './assignment-mention-source';

const ROWS: MentionableAssignment[] = [
  { id: 'a1', key: 'MAT7-12', title: 'Guía 4: fracciones', courseId: 'c1', courseName: 'Matemáticas 7°', dueDate: '2026-03-10T00:00:00.000Z' },
];

/** ACA-003-S03: the data access behind the `#` list. */
describe('AssignmentMentionSource', () => {
  const canView = signal(true);
  const context = signal<{ courseId?: string; studentId?: string; schoolId?: string }>({ courseId: 'c1', schoolId: 's1' });

  beforeEach(() => {
    vi.useFakeTimers();
    canView.set(true);
    TestBed.configureTestingModule({
      providers: [
        provideI18n(),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: Auth, useValue: { hasPermission: (p: string) => p === 'VIEW_ASSIGNMENTS' && canView() } },
      ],
    });
  });
  afterEach(() => vi.useRealTimers());

  const build = () => TestBed.runInInjectionContext(() => injectAssignmentMentions(() => context()));

  it('has no source (no list, no hint) without VIEW_ASSIGNMENTS', () => {
    const mentions = build();
    expect(mentions()?.hint).toBe('Escribe # para mencionar una asignación');
    canView.set(false);
    expect(mentions()).toBeNull();
  });

  it('waits 200 ms, sends the query with the context, and maps rows to options', () => {
    const http = TestBed.inject(HttpTestingController);
    const source = build()()!;
    expect(source.emptyText).toBe('Sin asignaciones que coincidan');
    source.search('gu');
    expect(source.loading()).toBe(true);
    vi.advanceTimersByTime(MENTION_DEBOUNCE_MS - 1);
    http.expectNone('/api/v1/assignments/mentionable');
    vi.advanceTimersByTime(1);
    const req = http.expectOne((r) => r.url === '/api/v1/assignments/mentionable');
    expect(req.request.params.get('search')).toBe('gu');
    expect(req.request.params.get('courseId')).toBe('c1');
    expect(req.request.params.get('schoolId')).toBe('s1');
    expect(req.request.params.has('studentId')).toBe(false);
    req.flush(ROWS);
    expect(source.loading()).toBe(false);
    expect(source.options()).toEqual([
      { id: 'a1', insertText: 'MAT7-12', label: 'MAT7-12', description: 'Guía 4: fracciones', meta: 'Matemáticas 7°' },
    ]);
  });

  it('only the last query of a burst is sent', () => {
    const http = TestBed.inject(HttpTestingController);
    const source = build()()!;
    source.search('g');
    vi.advanceTimersByTime(100);
    source.search('gu');
    vi.advanceTimersByTime(100);
    source.search('gui');
    vi.advanceTimersByTime(MENTION_DEBOUNCE_MS);
    const req = http.expectOne((r) => r.url === '/api/v1/assignments/mentionable');
    expect(req.request.params.get('search')).toBe('gui');
    req.flush(ROWS);
  });

  it('cancels the request in flight when the list closes, and clears the options', () => {
    const http = TestBed.inject(HttpTestingController);
    const source = build()()!;
    source.search('');
    vi.advanceTimersByTime(MENTION_DEBOUNCE_MS);
    const req = http.expectOne((r) => r.url === '/api/v1/assignments/mentionable');
    source.search(null);
    expect(req.cancelled).toBe(true);
    expect(source.loading()).toBe(false);
    expect(source.options()).toEqual([]);
  });

  it('reads a failed request as nothing matching', () => {
    const http = TestBed.inject(HttpTestingController);
    const source = build()()!;
    source.search('x');
    vi.advanceTimersByTime(MENTION_DEBOUNCE_MS);
    http.expectOne((r) => r.url === '/api/v1/assignments/mentionable').flush('no', { status: 403, statusText: 'Forbidden' });
    expect(source.options()).toEqual([]);
    expect(source.loading()).toBe(false);
  });

  it('follows the context at each query', () => {
    const http = TestBed.inject(HttpTestingController);
    const source = build()()!;
    context.set({ studentId: 'st1', schoolId: 's2' });
    source.search('');
    vi.advanceTimersByTime(MENTION_DEBOUNCE_MS);
    const req = http.expectOne((r) => r.url === '/api/v1/assignments/mentionable');
    expect(req.request.params.get('studentId')).toBe('st1');
    expect(req.request.params.has('courseId')).toBe(false);
    req.flush([]);
  });
});
