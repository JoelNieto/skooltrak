import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Avatar } from './avatar';
import { AvatarStack } from './avatar-stack';

@Component({
  imports: [Avatar, AvatarStack],
  template: `
    <ui-avatar-stack>
      <ui-avatar name="Marta Herrera" [size]="40" />
      <ui-avatar corner name="Sofía Herrera" [size]="20" />
    </ui-avatar-stack>
  `,
})
class Host {}

describe('AvatarStack', () => {
  it('projects the main avatar and the corner one, both hidden from screen readers', () => {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const stack = (fixture.nativeElement as HTMLElement).querySelector('ui-avatar-stack') as HTMLElement;
    const avatars = Array.from(stack.querySelectorAll('ui-avatar'));
    expect(avatars.map((a) => a.textContent?.trim())).toEqual(['MH', 'SH']);
    expect(avatars[1].hasAttribute('corner')).toBe(true);
    expect(avatars.every((a) => a.getAttribute('aria-hidden') === 'true')).toBe(true);
    expect(avatars[1].style.getPropertyValue('--ui-avatar-px')).toBe('20px');
  });
});
