import { ParentAlertItem } from '@/shared';
import { TestBed } from '@angular/core/testing';
import { AttentionItem, AttentionList } from './attention-list';

const alert: ParentAlertItem = {
  kind: 'OVERDUE_WORK',
  tone: 'danger',
  title: 'Tarea vencida',
  detail: 'Ensayo · venció ayer',
  action: { label: 'Ver tareas', link: '/tareas?child=ana' },
};

describe('AttentionList (FR-DSG-001.6)', () => {
  function render(items: AttentionItem[]) {
    const fixture = TestBed.createComponent(AttentionList);
    fixture.componentRef.setInput('items', items);
    const opened: string[] = [];
    fixture.componentInstance.open.subscribe((l) => opened.push(l));
    fixture.detectChanges();
    return { el: fixture.nativeElement as HTMLElement, opened };
  }

  it('makes the row the action, with no "Ver" line', () => {
    const { el, opened } = render([{ alert }]);
    const rows = el.querySelectorAll<HTMLButtonElement>('button.row');
    expect(rows).toHaveLength(1);
    expect(el.textContent).not.toContain('Ver ');
    rows[0].click();
    expect(opened).toEqual(['/tareas?child=ana']);
  });

  it('shows the kind icon on a tile for one child, with no avatar', () => {
    const { el } = render([{ alert }]);
    expect(el.querySelector('mob-child-avatar')).toBeNull();
    expect(el.querySelector('.ico')).not.toBeNull();
  });

  it('names the child by avatar and in the row’s text, and the school only when given', () => {
    const { el } = render([
      { alert, child: { name: 'Ana E2E', colorIndex: 0 } },
      { alert, child: { name: 'Nico P', colorIndex: 1, school: 'Colegio Norte' } },
    ]);
    const rows = [...el.querySelectorAll<HTMLElement>('button.row')];
    expect(rows[0].textContent).toContain('Ana E2E: Tarea vencida');
    expect(rows[0].textContent).not.toContain('Colegio');
    expect(rows[0].querySelector('mob-child-avatar')?.textContent?.trim()).toBe('AE');
    expect(rows[1].querySelector('.school')?.textContent).toBe('Colegio Norte');
    expect(rows[1].querySelector('mob-child-avatar')?.textContent?.trim()).toBe('NP');
  });
});
