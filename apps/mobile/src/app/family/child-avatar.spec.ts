import { Avatar } from '@/ui';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ChildAvatar, childColor, childInitials } from './child-avatar';

describe('ChildAvatar (FR-DSG-001.6)', () => {
  it('takes the first letter of the first name and of the last word', () => {
    expect(childInitials('Ana E2E')).toBe('AE');
    expect(childInitials('maría de los Ángeles Pérez')).toBe('MP');
    expect(childInitials('Beto')).toBe('B');
    expect(childInitials('  ')).toBe('');
  });

  it('picks the colour by order, in the fixed sequence, and wraps', () => {
    expect(childColor(0)).toBe('indigo');
    expect(childColor(1)).toBe('teal');
    expect(childColor(7)).toBe('slate');
    expect(childColor(8)).toBe('indigo');
  });

  it('is decorative and drawn in the child’s course colour', () => {
    const fixture = TestBed.createComponent(ChildAvatar);
    fixture.componentRef.setInput('name', 'Beto E2E');
    fixture.componentRef.setInput('colorIndex', 1);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent?.trim()).toBe('BE');
    expect(el.getAttribute('aria-hidden')).toBe('true');
    expect(el.style.getPropertyValue('--avatar-size')).toBe('1.75');
    const inner = fixture.debugElement.query(By.directive(Avatar)).componentInstance as Avatar;
    expect(inner.color()).toBe('teal');
    expect(inner['background']()).toBe('var(--color-course-teal)');
    expect(inner['foreground']()).toBe('var(--color-course-teal-content)');
  });
});
