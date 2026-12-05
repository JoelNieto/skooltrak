import { schoolRamp } from '@/shared';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { SchoolThemeService } from './school-theme.service';
import Store from './store';

/** DSG-001-S02: the school's ramp becomes CSS variables; the stored colours are not changed. */
describe('SchoolThemeService (DSG-001-S02)', () => {
  const currentSchool = signal<Record<string, string | null> | null>(null);
  const root = document.documentElement;

  beforeEach(() => {
    currentSchool.set(null);
    TestBed.configureTestingModule({ providers: [{ provide: Store, useValue: { currentSchool } }] });
    TestBed.inject(SchoolThemeService);
  });

  afterEach(() => {
    currentSchool.set(null);
    TestBed.tick();
  });

  it('sets the ramp roles and the school brand attribute, then clears them', () => {
    const ramp = schoolRamp('#fde047');
    currentSchool.set({ primaryColor: '#fde047', secondaryColor: null, tertiaryColor: null });
    TestBed.tick();
    expect(root.hasAttribute('data-school-brand')).toBe(true);
    expect(root.style.getPropertyValue('--app-school-primary')).toBe(ramp.action);
    expect(root.style.getPropertyValue('--app-school-primary')).not.toBe('#fde047');
    expect(root.style.getPropertyValue('--app-school-primary-content')).toBe(ramp.actionContent);
    expect(root.style.getPropertyValue('--app-school-primary-dark')).toBe(ramp.actionDark);
    expect(root.style.getPropertyValue('--app-school-deep')).toBe(ramp.deep);
    expect(root.style.getPropertyValue('--app-school-deep-content')).toBe(ramp.deepContent);

    currentSchool.set(null);
    TestBed.tick();
    expect(root.hasAttribute('data-school-brand')).toBe(false);
    expect(root.style.getPropertyValue('--app-school-deep')).toBe('');
  });

  it('keeps a colour that already reads and gives secondary a contrast-checked content colour', () => {
    currentSchool.set({ primaryColor: '#0a7d4f', secondaryColor: '#fde047', tertiaryColor: '#1e3a8a' });
    TestBed.tick();
    expect(root.style.getPropertyValue('--app-school-primary')).toBe('#0a7d4f');
    expect(root.style.getPropertyValue('--color-secondary')).toBe('#fde047');
    expect(root.style.getPropertyValue('--color-secondary-content')).toBe('#0b1530');
    expect(root.style.getPropertyValue('--color-accent-content')).toBe('#ffffff');
  });
});
