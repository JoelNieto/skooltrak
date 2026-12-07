import {
  choiceChanges,
  choiceIsComplete,
  createHouseholdRequest,
  guardiansAfter,
  HouseholdChoice,
  HouseholdOption,
  householdChanges,
  householdDraft,
  householdRequest,
  linkableGuardians,
  newHouseholdIssues,
  optionGuardians,
  optionSummary,
  siblingSubtitle,
  suggestHouseholdName,
} from './student-household';

/** PPL-002-S06: the household parts of the student form and the profile (FR .9, BR .4). */

const OPTION: HouseholdOption = {
  id: 'H1',
  name: 'Familia Castillo Pérez',
  address: 'Calle 2',
  phone: '6000-0000',
  addressNeedsReview: true,
  students: [
    { id: 'ana', name: 'Ana Castillo' },
    { id: 'luis', name: 'Luis Castillo' },
  ],
  guardians: [{ id: 'p1', name: 'Paco Castillo', relationship: 'Padre' }],
};

describe('editing the household address and phone', () => {
  const saved = householdDraft({ address: 'Calle 2', phone: '6000-0000' });

  it('starts from the saved household, and from nothing when the profile has none', () => {
    expect(saved).toEqual({ address: 'Calle 2', phone: '6000-0000' });
    expect(householdDraft(null)).toEqual({ address: '', phone: '' });
  });

  it('counts each changed field once, ignoring surrounding spaces', () => {
    expect(householdChanges(saved, saved)).toBe(0);
    expect(householdChanges(saved, { ...saved, address: ' Calle 2 ' })).toBe(0);
    expect(householdChanges(saved, { ...saved, address: 'Calle 9' })).toBe(1);
    expect(householdChanges(saved, { address: 'Calle 9', phone: '' })).toBe(2);
  });

  it('sends only what changed', () => {
    expect(householdRequest(saved, { ...saved, phone: ' 6111-1111 ' })).toEqual({ phone: '6111-1111' });
    expect(householdRequest(saved, { address: 'Calle 9', phone: '6000-0000' })).toEqual({ address: 'Calle 9' });
    expect(householdRequest(saved, saved)).toEqual({});
  });

  it('can send the same address once more, to confirm it and clear Revisar dirección', () => {
    expect(householdRequest(saved, saved, true)).toEqual({ address: 'Calle 2' });
  });
});

describe('a new household', () => {
  it('is named after the surnames of the student', () => {
    expect(suggestHouseholdName('Castillo', 'Pérez')).toBe('Familia Castillo Pérez');
    expect(suggestHouseholdName(' Castillo ', '')).toBe('Familia Castillo');
    expect(suggestHouseholdName('', '')).toBe('');
  });

  it('needs a name and an address; the phone is optional', () => {
    expect(newHouseholdIssues({ name: '', address: '', phone: '' })).toEqual({ name: 'Escribe el nombre del hogar', address: 'Escribe la dirección' });
    expect(newHouseholdIssues({ name: ' Familia X ', address: '  ', phone: '' })).toEqual({ address: 'Escribe la dirección' });
    expect(newHouseholdIssues({ name: 'Familia X', address: 'Calle 1', phone: '' })).toEqual({});
  });
});

describe('the household chosen for a new student', () => {
  const existing: HouseholdChoice = { kind: 'existing', household: OPTION };
  const drafted: HouseholdChoice = { kind: 'new', draft: { name: ' Familia Nueva ', address: ' Calle 5 ', phone: ' 6333-3333 ' } };

  it('sends the id of an existing household', () => {
    expect(createHouseholdRequest(existing)).toEqual({ householdId: 'H1' });
  });

  it('sends a new household inline, trimmed', () => {
    expect(createHouseholdRequest(drafted)).toEqual({ household: { name: 'Familia Nueva', address: 'Calle 5', phone: '6333-3333' } });
  });

  it('sends nothing for no choice or an incomplete new household, so the API answers "Asigna un hogar al estudiante."', () => {
    expect(createHouseholdRequest(null)).toEqual({});
    expect(createHouseholdRequest({ kind: 'new', draft: { name: 'Familia', address: '', phone: '' } })).toEqual({});
  });

  it('is complete once an existing household is chosen or a new one has its name and address', () => {
    expect(choiceIsComplete(null)).toBe(false);
    expect(choiceIsComplete(existing)).toBe(true);
    expect(choiceIsComplete(drafted)).toBe(true);
    expect(choiceIsComplete({ kind: 'new', draft: { name: '', address: 'Calle 5', phone: '' } })).toBe(false);
  });

  it('counts a new household as one unsaved change; an existing one is counted by the form field', () => {
    expect(choiceChanges(null)).toBe(0);
    expect(choiceChanges(existing)).toBe(0);
    expect(choiceChanges(drafted)).toBe(1);
  });
});

describe('what the lists show', () => {
  it('puts school and group under a sibling', () => {
    expect(siblingSubtitle({ school: { id: 'SB', name: 'Colegio B' }, group: { id: 'G', name: '2B' } })).toBe('Colegio B · 2B');
    expect(siblingSubtitle({ school: { id: 'SB', name: 'Colegio B' }, group: null })).toBe('Colegio B · Sin grupo');
  });

  it('tells two families apart by their address, students and guardians', () => {
    expect(optionSummary(OPTION)).toBe('Calle 2 · Ana Castillo, Luis Castillo');
    expect(optionGuardians(OPTION)).toBe('Paco Castillo');
    expect(optionSummary({ ...OPTION, address: '', students: [] })).toBe('');
  });

  it('offers only the guardians not yet linked', () => {
    expect(linkableGuardians([{ id: 'p1' }, { id: 'p2' }, { id: 'p3' }], [{ id: 'p1' }])).toEqual([{ id: 'p2' }, { id: 'p3' }]);
  });

  it('takes the guardian list from the answer of a link or unlink', () => {
    const list = [{ id: 'p1', name: 'Paco', relationship: 'Padre', hasAccount: true }];
    expect(guardiansAfter(list)).toEqual(list);
    expect(guardiansAfter(undefined)).toEqual([]);
  });
});
