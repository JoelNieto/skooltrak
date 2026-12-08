import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ChannelTile, channelInitials } from './channel-tile';

@Component({
  imports: [ChannelTile],
  template: `
    <ui-channel-tile class="group" scope="CLASS_GROUP" targetName="6.° A" />
    <ui-channel-tile class="plan" scope="STUDY_PLAN" targetName="Primaria" />
    <ui-channel-tile class="school" scope="SCHOOL" targetName="Colegio Central" [compact]="compact()" />
    <ui-channel-tile class="course" scope="COURSE" courseColor="INDIGO" courseIcon="sigma" targetName="Matemáticas 7" />
    <ui-channel-tile class="assignment" scope="ASSIGNMENT" courseColor="AMBER" courseIcon="not-an-icon" />
  `,
})
class Host {
  compact = signal(false);
}

function setup() {
  TestBed.configureTestingModule({ imports: [Host] });
  const fixture = TestBed.createComponent(Host);
  fixture.detectChanges();
  const root = fixture.nativeElement as HTMLElement;
  const q = (s: string) => root.querySelector(s) as HTMLElement;
  // jsdom drops var() from inline styles, so read what the host binds.
  const paint = (s: string) => {
    const tile = fixture.debugElement.query(By.css(s)).componentInstance as unknown as Record<string, () => string>;
    return { background: tile['background'](), foreground: tile['foreground']() };
  };
  return { fixture, host: fixture.componentInstance, q, paint };
}

describe('channelInitials @BR-COM-005.7', () => {
  it('takes the first letter of the first two words', () => {
    expect(channelInitials('6.° A')).toBe('6A');
    expect(channelInitials('Matemáticas 7')).toBe('M7');
    expect(channelInitials('Escuela Primaria Norte')).toBe('EP');
    expect(channelInitials('  ')).toBe('');
  });

  it('takes two letters of a single word', () => {
    expect(channelInitials('Jardín')).toBe('JA');
    expect(channelInitials('7')).toBe('7');
    expect(channelInitials(null)).toBe('');
  });
});

describe('ui-channel-tile @BR-COM-005.7', () => {
  it('shows the target initials on a teal tile for a group, violet for a plan, brand for a school', () => {
    const { q, paint } = setup();
    expect(q('.group').textContent?.trim()).toBe('6A');
    expect(paint('.group')).toEqual({ background: 'var(--color-course-teal)', foreground: 'var(--color-course-teal-content)' });
    expect(q('.plan').textContent?.trim()).toBe('PR');
    expect(paint('.plan').background).toBe('var(--color-course-violet)');
    expect(q('.school').textContent?.trim()).toBe('CC');
    expect(paint('.school')).toEqual({ background: 'var(--color-primary)', foreground: 'var(--color-primary-content)' });
  });

  it("uses the course's colour and icon for course and assignment channels, not initials", () => {
    const { q, paint } = setup();
    expect(paint('.course').background).toBe('var(--color-course-indigo)');
    expect(q('.course ui-icon')).not.toBeNull();
    expect(q('.course').textContent?.trim()).toBe('');
    // an unknown icon falls back to "book-open", still with the course's colour
    expect(paint('.assignment').background).toBe('var(--color-course-amber)');
    expect(q('.assignment ui-icon')).not.toBeNull();
  });

  it('is 44 px, or 36 px when compact, and decorative', () => {
    const { fixture, host, q } = setup();
    expect(q('.school').classList).toContain('size-11');
    host.compact.set(true);
    fixture.detectChanges();
    expect(q('.school').classList).toContain('size-9');
    expect(q('.school').classList).not.toContain('size-11');
    expect(q('.school').getAttribute('aria-hidden')).toBe('true');
  });
});
