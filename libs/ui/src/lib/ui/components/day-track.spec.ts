import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { DayTrack, DayTrackBlock } from './day-track';

const BLOCKS: DayTrackBlock[] = [
  { start: '08:00', end: '08:45', kind: 'class', status: 'done', label: 'Bloque 1' },
  { start: '08:45', end: '09:45', kind: 'class', status: 'missed', label: 'Bloque 2', missedCount: 2 },
  { start: '09:45', end: '10:00', kind: 'break', status: 'future', label: 'Recreo' },
  { start: '10:30', end: '11:15', kind: 'class', status: 'future', label: 'Bloque 3' },
];

@Component({
  imports: [DayTrack],
  template: `<ui-day-track [blocks]="blocks()" [now]="now()" [compact]="compact()" />`,
})
class Host {
  blocks = signal<DayTrackBlock[]>(BLOCKS);
  now = signal<string | number | null>('09:00');
  compact = signal(false);
}

function setup() {
  TestBed.configureTestingModule({ imports: [Host] });
  const fixture = TestBed.createComponent(Host);
  fixture.detectChanges();
  const root = fixture.nativeElement as HTMLElement;
  return {
    fixture,
    host: fixture.componentInstance,
    all: (s: string) => Array.from(root.querySelectorAll<HTMLElement>(s)),
    q: (s: string) => root.querySelector<HTMLElement>(s),
    update: () => fixture.detectChanges(),
  };
}

describe('ui-day-track', () => {
  it('sizes segments by minutes and leaves a gap where no block runs', () => {
    const { q } = setup();
    const grows = Array.from(q('[data-rail]')?.children ?? []).map((c) => (c as HTMLElement).style.flex.replace('0px', '0')).filter(Boolean);

    // 45, 60, 15 minutes, a 30 minute gap, 45.
    expect(grows).toEqual(['45 1 0', '60 1 0', '15 1 0', '30 1 0', '45 1 0']);
  });

  it('draws one continuous rail under the blocks, and centres the runner on it', () => {
    const { q, host, update } = setup();
    const rail = q('[data-rail]') as HTMLElement;

    // The rail is a sunken pill of the same height as the segments; the runner is a child of it.
    expect(rail.classList).toContain('bg-surface-2');
    expect(rail.classList).toContain('rounded-full');
    expect(rail.classList).toContain('h-3.5');
    const runner = q('[data-runner]') as HTMLElement;
    expect(runner.parentElement).toBe(rail);
    expect(runner.classList).toContain('top-1/2');
    expect(runner.classList).toContain('-translate-y-1/2');

    host.compact.set(true);
    update();
    const compactRail = q('[data-rail]') as HTMLElement;
    expect(compactRail.classList).toContain('h-3');
    expect((q('[data-runner]') as HTMLElement).parentElement).toBe(compactRail);
    expect(q('[data-runner]')?.classList).toContain('-translate-y-1/2');
  });

  it('keeps the rail across a long gap with no block in it', () => {
    const { q, host, update } = setup();
    host.blocks.set([
      { start: '00:00', end: '00:30', kind: 'class', status: 'missed', label: 'Bloque 1', missedCount: 1 },
      { start: '23:30', end: '23:59', kind: 'class', status: 'future', label: 'Bloque 2' },
    ]);
    host.now.set('12:00');
    update();
    const children = Array.from(q('[data-rail]')?.children ?? []) as HTMLElement[];

    // Block, gap (the rail itself shows through), block, and the runner.
    expect(children.map((c) => c.style.flex.replace('0px', '0')).filter(Boolean)).toEqual(['30 1 0', '1380 1 0', '29 1 0']);
    expect(children[1].className).not.toContain('bg-');
    expect(q('[data-runner]')).not.toBeNull();
  });

  it('fills by status and kind', () => {
    const { q } = setup();
    const segments = Array.from(q('[data-rail]')?.children ?? []) as HTMLElement[];

    expect(segments[0].classList).toContain('bg-ink');
    expect(segments[1].classList).toContain('bg-warning');
    expect(segments[2].classList).toContain('bg-surface-1');
    expect(segments[4].classList).toContain('bg-surface-2');
    expect(segments[4].classList).toContain('border-line-strong');
  });

  it('puts the runner at the current time and hides it outside the day', () => {
    const { q, host, update } = setup();
    const runner = () => q('[data-runner]') ?? undefined;

    // 60 of 195 minutes.
    expect(runner()?.style.left).toMatch(/^30\.769/);
    expect(q('[aria-hidden=true]')?.textContent).toContain('Ahora 9:00\u00a0a.\u00a0m.');

    host.now.set(8 * 60);
    update();
    expect(runner()?.style.left).toBe('0%');

    host.now.set('07:59');
    update();
    expect(runner()).toBeUndefined();

    host.now.set('11:16');
    update();
    expect(runner()).toBeUndefined();

    host.now.set(null);
    update();
    expect(runner()).toBeUndefined();
  });

  it('names each block and says "N sin tomar" in words under it', () => {
    const { q } = setup();
    const labels = q('[data-labels]');

    expect(labels?.textContent).toContain('Bloque 1');
    expect(labels?.textContent).toContain('Recreo');
    expect(labels?.textContent?.match(/sin tomar/g)).toHaveLength(1);
    expect(labels?.textContent).toContain('2 sin tomar');
  });

  it('shows the number when the label may not fit, with the full name and times as a tooltip', () => {
    const { all } = setup();
    const cells = all('[data-label]');

    expect(cells.map((c) => c.querySelector('[data-short]')?.textContent?.trim() ?? null)).toEqual(['1', '2', '', null, '3']);
    expect(cells[0].querySelector('[data-full]')?.textContent?.trim()).toBe('Bloque 1');
    // Container queries pick which one shows; both are in the DOM, the full one only above 5rem.
    expect(cells[0].querySelector('[data-short]')?.className).toContain('@[5rem]:hidden');
    expect(cells[0].querySelector('[data-full]')?.className).toContain('@[5rem]:inline');
    expect(cells.map((c) => c.getAttribute('title'))).toEqual([
      'Bloque 1, 8:00\u00a0a.\u00a0m. a 8:45\u00a0a.\u00a0m.',
      'Bloque 2, 8:45\u00a0a.\u00a0m. a 9:45\u00a0a.\u00a0m.',
      'Recreo, 9:45\u00a0a.\u00a0m. a 10:00\u00a0a.\u00a0m.',
      null,
      'Bloque 3, 10:30\u00a0a.\u00a0m. a 11:15\u00a0a.\u00a0m.',
    ]);
  });

  it('gives a block with "sin tomar" room so its label never runs into the next', () => {
    const { all } = setup();
    const cells = all('[data-label]');

    expect(cells[1].classList).toContain('min-w-24');
    expect(cells[1].querySelector('span.rounded-full')?.classList).toContain('whitespace-nowrap');
    expect(cells[0].classList).not.toContain('min-w-24');
  });

  it('lists every block with its time and status for screen readers', () => {
    const { all, q, host, update } = setup();

    expect(q('ol')?.getAttribute('aria-label')).toBe('Bloques de la jornada');
    expect(all('ol li').map((li) => li.textContent?.trim())).toEqual([
      'Bloque 1, 8:00\u00a0a.\u00a0m. a 8:45\u00a0a.\u00a0m., con asistencia',
      'Bloque 2, 8:45\u00a0a.\u00a0m. a 9:45\u00a0a.\u00a0m., en curso, 2 clases sin asistencia',
      'Recreo, 9:45\u00a0a.\u00a0m. a 10:00\u00a0a.\u00a0m.',
      'Bloque 3, 10:30\u00a0a.\u00a0m. a 11:15\u00a0a.\u00a0m., por empezar',
    ]);
    // The drawing is hidden from assistive tech; the list is not.
    expect(q('ol')?.closest('[aria-hidden=true]')).toBeNull();

    host.blocks.set([{ ...BLOCKS[1], missedCount: 1 }]);
    update();
    expect(all('ol li')[0].textContent).toContain('1 clase sin asistencia');
  });

  it('shows only the first and last time when compact', () => {
    const { q, host, update } = setup();
    expect(Array.from(q('[data-edges]')?.children ?? []).map((c) => c.textContent)).toEqual(['8:00\u00a0a.\u00a0m.', '11:15\u00a0a.\u00a0m.']);
    expect(q('[data-labels]')).not.toBeNull();

    host.compact.set(true);
    update();
    expect(q('[data-labels]')).toBeNull();
    expect(q('[data-edges]')?.classList).not.toContain('@2xl:hidden');
    expect(q('[data-runner]')).not.toBeNull();
  });

  describe("blocks that are only some of the viewer's", () => {
    const MINE: DayTrackBlock[] = [
      { start: '08:00', end: '08:45', kind: 'class', status: 'done', label: 'Bloque 1', caption: '7.° A' },
      { start: '08:45', end: '09:30', kind: 'class', status: 'free', label: 'Bloque 2' },
      { start: '09:30', end: '09:45', kind: 'break', status: 'free', label: 'Recreo' },
      { start: '09:45', end: '10:30', kind: 'class', status: 'missed', label: 'Bloque 3', caption: '7.° B', missedCount: 1, missedText: 'Sin tomar' },
      { start: '10:30', end: '11:15', kind: 'class', status: 'upcoming', label: 'Bloque 4', caption: '9.° A' },
      { start: '11:15', end: '12:00', kind: 'class', status: 'now', label: 'Bloque 5', caption: '8.° A' },
    ];

    it('leaves a free block as bare rail, and outlines a later class instead of filling it', () => {
      const { q, host, update } = setup();
      host.blocks.set(MINE);
      update();
      const segments = Array.from(q('[data-rail]')?.children ?? []) as HTMLElement[];

      expect(segments[0].classList).toContain('bg-ink');
      // Free class and free break: no fill, no border, the rail shows through.
      expect(segments[1].className).not.toMatch(/bg-|border|ring/);
      expect(segments[2].className).not.toMatch(/bg-|border|ring/);
      expect(segments[3].classList).toContain('bg-warning');
      expect(segments[4].classList).toContain('bg-surface-1');
      expect(segments[4].classList).toContain('ring-inset');
      expect(segments[4].classList).toContain('ring-ink');
      expect(segments[4].classList).not.toContain('bg-surface-2');
      expect(segments[5].classList).toContain('bg-ink'); // in progress: filled
    });

    it('labels owned blocks with their caption, free ones with nothing, and says "Sin tomar" in words', () => {
      const { all, host, update } = setup();
      host.blocks.set(MINE);
      update();
      const cells = all('[data-label]');

      expect(cells.map((c) => c.querySelector('[data-full]')?.textContent?.trim() ?? '')).toEqual(['7.° A', '', '', '7.° B', '9.° A', '8.° A']);
      expect(cells[1].textContent?.trim()).toBe('');
      expect(cells[3].textContent).toContain('Sin tomar');
      expect(cells[3].textContent).not.toContain('1 sin tomar');
      expect(cells[1].getAttribute('title')).toBe('Bloque 2, 8:45\u00a0a.\u00a0m. a 9:30\u00a0a.\u00a0m., libre');
    });

    it('hides a caption that does not fit instead of cutting it', () => {
      const { all, host, update } = setup();
      host.blocks.set(MINE);
      update();
      expect(all('[data-caption]').every((c) => c.style.visibility === '')).toBe(true);

      // jsdom has no layout: say the label cells are too narrow for their text.
      const scroll = vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(80);
      const client = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(30);
      host.blocks.set([...MINE]);
      update();
      TestBed.tick();
      expect(all('[data-caption]').every((c) => c.style.visibility === 'hidden')).toBe(true);
      // The accessible list and the tooltip keep the name.
      expect(all('ol li')[0].textContent).toContain('7.° A');
      scroll.mockRestore();
      client.mockRestore();
    });

    it('lists a free block as "libre" for screen readers', () => {
      const { all, host, update } = setup();
      host.blocks.set(MINE);
      host.now.set('10:00');
      update();

      expect(all('ol li').map((li) => li.textContent?.trim())).toEqual([
        'Bloque 1, 7.° A, 8:00\u00a0a.\u00a0m. a 8:45\u00a0a.\u00a0m., con asistencia',
        'Bloque 2, 8:45\u00a0a.\u00a0m. a 9:30\u00a0a.\u00a0m., libre',
        'Recreo, 9:30\u00a0a.\u00a0m. a 9:45\u00a0a.\u00a0m.',
        'Bloque 3, 7.° B, 9:45\u00a0a.\u00a0m. a 10:30\u00a0a.\u00a0m., en curso, 1 clase sin asistencia',
        'Bloque 4, 9.° A, 10:30\u00a0a.\u00a0m. a 11:15\u00a0a.\u00a0m., por empezar',
        'Bloque 5, 8.° A, 11:15\u00a0a.\u00a0m. a 12:00\u00a0p.\u00a0m., en curso',
      ]);
    });
  });

  it('renders nothing for a day without blocks', () => {
    const { q, host, update } = setup();
    host.blocks.set([]);
    update();

    expect(q('[data-edges]')).toBeNull();
    expect(q('[data-runner]')).toBeNull();
    expect(q('ol li')).toBeNull();
  });
});
