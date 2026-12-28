import {
  addHealthItem,
  blankHealthItem,
  canAddHealthItem,
  fileSizeLabel,
  HealthDraft,
  healthBlocksSubmit,
  healthChanges,
  healthDraft,
  healthFailedMessage,
  healthItemIssues,
  healthRequest,
  KEEP_PLAN,
  MAX_HEALTH_ITEMS,
  PLAN_FILE_INVALID,
  planFileProblem,
  removeHealthItem,
  SavedHealth,
} from './student-health-editor';
import { formatsFor } from '@/shared';

const es = formatsFor('es');

const saved: SavedHealth = {
  bloodType: 'O+',
  medications: 'Ibuprofeno',
  items: [
    { id: 'i1', kind: 'ALLERGY', name: 'Maní', severity: 'SEVERA', showInClassroom: true },
    { id: 'i2', kind: 'CONDITION', name: 'Asma', severity: 'LEVE', showInClassroom: false },
  ],
  emergencyPlan: { name: 'plan.pdf', mimeType: 'application/pdf' },
};

const names = (draft: HealthDraft) => draft.items.map((i) => i.name);

describe('the editor state', () => {
  it('starts from the saved record, or empty when there is none', () => {
    const draft = healthDraft(saved);
    expect(draft).toMatchObject({ bloodType: 'O+', medications: 'Ibuprofeno' });
    expect(names(draft)).toEqual(['Maní', 'Asma']);
    expect(healthDraft(null)).toEqual({ bloodType: '', medications: '', items: [] });
  });

  it('adds a moderate allergy that is not shown in the classroom, up to the limit', () => {
    let items = addHealthItem([]);
    expect(items[0]).toMatchObject({ kind: 'ALLERGY', name: '', severity: 'MODERADA', showInClassroom: false });
    for (let i = 0; i < MAX_HEALTH_ITEMS + 2; i++) items = addHealthItem(items);
    expect(items).toHaveLength(MAX_HEALTH_ITEMS);
    expect(canAddHealthItem(items)).toBe(false);
  });

  it('removes a row by position and ignores a bad index', () => {
    const items = [blankHealthItem({ name: 'A' }), blankHealthItem({ name: 'B' })];
    expect(removeHealthItem(items, 0).map((i) => i.name)).toEqual(['B']);
    expect(removeHealthItem(items, 5)).toHaveLength(2);
    expect(removeHealthItem(items, -1)).toHaveLength(2);
  });
});

describe('validation', () => {
  it('asks for the name of a row', () => {
    expect(healthItemIssues(blankHealthItem({ name: '  ' }))).toEqual({ name: 'Escribe el nombre' });
    expect(healthItemIssues(blankHealthItem({ name: 'Maní' }))).toEqual({});
    expect(healthItemIssues(blankHealthItem({ name: 'x'.repeat(121) }))).toEqual({ name: 'El nombre es demasiado largo' });
  });

  it('blocks the submit while a row has no name', () => {
    const draft = healthDraft(saved);
    expect(healthBlocksSubmit(draft)).toBe(false);
    expect(healthBlocksSubmit({ ...draft, items: [...draft.items, blankHealthItem()] })).toBe(true);
    expect(healthBlocksSubmit({ ...draft, medications: 'x'.repeat(2001) })).toBe(true);
  });

  it('accepts PDF, JPG and PNG up to 10 MB and nothing else', () => {
    expect(planFileProblem({ type: 'application/pdf', size: 10 * 1024 * 1024 })).toBeNull();
    expect(planFileProblem({ type: 'image/jpeg', size: 1 })).toBeNull();
    expect(planFileProblem({ type: 'image/png', size: 500 })).toBeNull();
    expect(planFileProblem({ type: 'image/webp', size: 500 })).toBe(PLAN_FILE_INVALID);
    expect(planFileProblem({ type: 'application/pdf', size: 10 * 1024 * 1024 + 1 })).toBe(PLAN_FILE_INVALID);
    expect(planFileProblem({ type: 'application/pdf', size: 0 })).toBe(PLAN_FILE_INVALID);
  });
});

describe('unsaved changes', () => {
  it('is zero for an untouched record, and for the empty record of a new student', () => {
    expect(healthChanges(saved, healthDraft(saved))).toBe(0);
    expect(healthChanges(null, healthDraft(null))).toBe(0);
  });

  it('counts blood type, medications and the plan once each, and rows by position', () => {
    const draft = healthDraft(saved);
    expect(healthChanges(saved, { ...draft, bloodType: 'A+' })).toBe(1);
    expect(healthChanges(saved, { ...draft, medications: 'Otro' })).toBe(1);
    expect(healthChanges(saved, draft, { kind: 'remove' })).toBe(1);
    expect(healthChanges(saved, draft, { kind: 'replace', file: { name: 'a.pdf', type: 'application/pdf', size: 3 } })).toBe(1);
    const edited = { ...draft, items: draft.items.map((i, n) => (n === 0 ? { ...i, severity: 'LEVE' as const } : i)) };
    expect(healthChanges(saved, edited)).toBe(1);
    expect(healthChanges(saved, { ...draft, items: [...draft.items, blankHealthItem({ name: 'Polen' })] })).toBe(1);
    expect(healthChanges(saved, { ...draft, items: [] })).toBe(2);
    expect(healthChanges(saved, { ...draft, items: [...draft.items].reverse() })).toBe(2);
  });

  it('ignores spaces around the text', () => {
    const draft = healthDraft(saved);
    const spaced = { ...draft, medications: ' Ibuprofeno ', items: draft.items.map((i) => ({ ...i, name: ` ${i.name} ` })) };
    expect(healthChanges(saved, spaced)).toBe(0);
  });
});

describe('the request', () => {
  const draft = healthDraft(saved);

  it('trims the text and keeps the list order, and leaves the plan alone by default', () => {
    const request = healthRequest({ ...draft, medications: ' Ibuprofeno ' }, KEEP_PLAN);
    expect(request).toEqual({
      bloodType: 'O+',
      medications: 'Ibuprofeno',
      items: [
        { kind: 'ALLERGY', name: 'Maní', severity: 'SEVERA', showInClassroom: true },
        { kind: 'CONDITION', name: 'Asma', severity: 'LEVE', showInClassroom: false },
      ],
    });
    expect(request).not.toHaveProperty('emergencyPlan');
  });

  it('sends null to remove the plan and the uploaded key to replace it', () => {
    expect(healthRequest(draft, { kind: 'remove' })['emergencyPlan']).toBeNull();
    const file = { name: 'nuevo.png', type: 'image/png', size: 9 };
    const uploaded = { storageKey: 'student-health/o/s/x.png', name: 'nuevo.png' };
    expect(healthRequest(draft, { kind: 'replace', file }, uploaded)['emergencyPlan']).toEqual(uploaded);
    // Without an upload there is nothing to reference: the plan is left as it is.
    expect(healthRequest(draft, { kind: 'replace', file })).not.toHaveProperty('emergencyPlan');
  });
});

describe('wording', () => {
  it('says which half did not save', () => {
    expect(healthFailedMessage('Elemento 1: escribe el nombre.')).toBe('Los datos del estudiante se guardaron, pero no la salud: Elemento 1: escribe el nombre.');
    expect(healthFailedMessage(null)).toBe('Los datos del estudiante se guardaron, pero no la salud.');
  });

  it('writes file sizes', () => {
    expect(fileSizeLabel(340 * 1024, es)).toBe('340 KB');
    expect(fileSizeLabel(2.4 * 1024 * 1024, es)).toBe('2.4 MB');
    expect(fileSizeLabel(10, es)).toBe('1 KB');
  });
});
