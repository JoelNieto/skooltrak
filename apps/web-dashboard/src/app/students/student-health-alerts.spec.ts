import { allergenArticle, alertPhrase, alertStripText, canOpenPlan, itemLine, severityTone } from './student-health-alerts';

const allergy = (name: string, severity: 'LEVE' | 'MODERADA' | 'SEVERA' = 'SEVERA') => ({ kind: 'ALLERGY' as const, name, severity });
const condition = (name: string, severity: 'LEVE' | 'MODERADA' | 'SEVERA' = 'LEVE') => ({ kind: 'CONDITION' as const, name, severity });

describe('the alert strip text (FR .2)', () => {
  it('reads like the acceptance example', () => {
    expect(alertStripText([allergy('Maní'), condition('Asma')])).toBe('Alergia severa al maní · Asma leve');
    expect(alertStripText([allergy('Maní')])).toBe('Alergia severa al maní');
  });

  it('is empty without alerts, so the strip is absent', () => {
    expect(alertStripText([])).toBe('');
    expect(alertStripText(undefined)).toBe('');
    expect(alertStripText(null)).toBe('');
  });

  it('words the severity of each alert', () => {
    expect(alertPhrase(allergy('Polen', 'LEVE'))).toBe('Alergia leve al polen');
    expect(alertPhrase(allergy('Penicilina', 'MODERADA'))).toBe('Alergia moderada a la penicilina');
    expect(alertPhrase(condition('diabetes tipo 1', 'SEVERA'))).toBe('Diabetes tipo 1 severa');
  });

  it('picks the article from the allergen', () => {
    expect(allergenArticle('Maní')).toBe('al');
    expect(allergenArticle('Lactosa')).toBe('a la');
    expect(allergenArticle('Leche')).toBe('a la');
    expect(allergenArticle('Frutos secos')).toBe('a los');
    expect(allergenArticle('Nueces')).toBe('a las');
    expect(allergenArticle('Picaduras de abeja')).toBe('a las');
    expect(allergenArticle('Mariscos')).toBe('a los');
  });

  it('keeps an acronym in capitals', () => {
    expect(alertPhrase(allergy('AINES'))).toBe('Alergia severa a los AINES');
  });
});

describe('the Salud card line and tones', () => {
  it('lists name, kind and severity', () => {
    expect(itemLine({ kind: 'ALLERGY', name: 'Maní', severity: 'SEVERA' })).toBe('Maní · Alergia · Severa');
  });

  it('maps severity to a tone', () => {
    expect(severityTone('SEVERA')).toBe('danger');
    expect(severityTone('MODERADA')).toBe('warning');
    expect(severityTone('LEVE')).toBe('neutral');
  });
});

describe('who opens the plan (decided 2026-12-07)', () => {
  it.each(['admin', 'staff', 'teacher', 'guardian'])('offers it to %s when a plan exists', (viewer) => {
    expect(canOpenPlan({ hasEmergencyPlan: true }, viewer)).toBe(true);
    expect(canOpenPlan({ hasEmergencyPlan: false }, viewer)).toBe(false);
  });

  it('never offers it to the student, even if the flag is present', () => {
    expect(canOpenPlan({ hasEmergencyPlan: true }, 'self')).toBe(false);
  });

  it('offers nothing without the flag or without health', () => {
    expect(canOpenPlan({}, 'teacher')).toBe(false);
    expect(canOpenPlan(undefined, 'teacher')).toBe(false);
  });
});
