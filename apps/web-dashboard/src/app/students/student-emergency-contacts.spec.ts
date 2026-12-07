import {
  addContact,
  blankContact,
  canAddContact,
  canRemoveContact,
  contactChanges,
  contactDrafts,
  contactIssues,
  contactsBlockSubmit,
  contactsFailedMessage,
  contactsMissing,
  contactsRequest,
  copyGuardian,
  MAX_CONTACTS,
  moveContact,
  removeContact,
  SavedContact,
} from './student-emergency-contacts';

const row = (name: string, phone = '6000-0000', relationship = '') => blankContact({ name, phone, relationship });
const names = (list: { name: string }[]) => list.map((c) => c.name);

describe('list limits (BR .5)', () => {
  it('adds up to 5 rows and then stops', () => {
    let list = [row('A')];
    for (let i = 0; i < 6; i++) list = addContact(list);
    expect(list).toHaveLength(MAX_CONTACTS);
    expect(canAddContact(list)).toBe(false);
    expect(canAddContact(list.slice(0, 4))).toBe(true);
  });

  it('removes rows but never the last one', () => {
    const list = [row('A'), row('B')];
    expect(names(removeContact(list, 0))).toEqual(['B']);
    expect(canRemoveContact(list)).toBe(true);
    expect(canRemoveContact([row('A')])).toBe(false);
    expect(names(removeContact([row('A')], 0))).toEqual(['A']);
  });

  it('starts with one empty row when the student has no contact', () => {
    expect(contactDrafts([])).toHaveLength(1);
    expect(contactDrafts(null)[0]).toMatchObject({ name: '', phone: '' });
  });

  it('lists saved contacts in priority order', () => {
    const saved: SavedContact[] = [
      { name: 'B', relationship: '', phone: '2', priority: 2 },
      { name: 'A', relationship: 'Tía', phone: '1', priority: 1 },
    ];
    expect(names(contactDrafts(saved))).toEqual(['A', 'B']);
  });
});

describe('reordering by keyboard buttons', () => {
  it('moves a row up and down by one', () => {
    const list = [row('A'), row('B'), row('C')];
    expect(names(moveContact(list, 2, -1))).toEqual(['A', 'C', 'B']);
    expect(names(moveContact(list, 0, 1))).toEqual(['B', 'A', 'C']);
  });

  it('keeps the first row from going up and the last from going down', () => {
    const list = [row('A'), row('B')];
    expect(names(moveContact(list, 0, -1))).toEqual(['A', 'B']);
    expect(names(moveContact(list, 1, 1))).toEqual(['A', 'B']);
  });

  it('keeps each row with its key', () => {
    const list = [row('A'), row('B')];
    const moved = moveContact(list, 0, 1);
    expect(moved[1].key).toBe(list[0].key);
  });
});

describe('copy from a guardian', () => {
  it('appends the guardian with name, relationship and phone', () => {
    const list = copyGuardian([row('A')], { id: 'p1', name: 'Paco Pérez', relationship: 'Padre', phone: '555-0103' });
    expect(list).toHaveLength(2);
    expect(list[1]).toMatchObject({ name: 'Paco Pérez', relationship: 'Padre', phone: '555-0103' });
  });

  it('leaves the phone empty when the caller cannot read guardian contacts', () => {
    const list = copyGuardian([row('A')], { id: 'p1', name: 'Paco Pérez', relationship: 'Padre' });
    expect(list[1].phone).toBe('');
    expect(contactsMissing(list)).toBe(true);
  });

  it('does nothing at 5 contacts', () => {
    const full = Array.from({ length: 5 }, (_, i) => row(`C${i}`));
    expect(copyGuardian(full, { id: 'p', name: 'X', relationship: '' })).toHaveLength(5);
  });
});

describe('section state and row issues', () => {
  it('is Falta when a row lacks a name or a phone, or the phone has other characters', () => {
    expect(contactIssues(row('', '6000'))).toEqual({ name: 'Escribe el nombre' });
    expect(contactIssues(row('Ana', ' '))).toEqual({ phone: 'Escribe el teléfono' });
    expect(contactIssues(row('Ana', 'abc'))).toEqual({ phone: 'Solo números, espacios, + y -' });
    expect(contactIssues(row('Ana', '+507 6000-0000'))).toEqual({});
    expect(contactsMissing([row('Ana')])).toBe(false);
    expect(contactsMissing([row('Ana'), row('', '')])).toBe(true);
    expect(contactsMissing([])).toBe(true);
  });
});

describe('request and unsaved count', () => {
  const saved: SavedContact[] = [
    { name: 'Ana', relationship: 'Tía', phone: '1', priority: 1 },
    { name: 'Luis', relationship: '', phone: '2', priority: 2 },
  ];

  it('sends trimmed rows in order and drops empty ones', () => {
    expect(contactsRequest([row(' Ana ', ' 1 ', ' Tía '), blankContact(), row('Luis', '2')])).toEqual([
      { name: 'Ana', relationship: 'Tía', phone: '1' },
      { name: 'Luis', relationship: '', phone: '2' },
    ]);
  });

  it('counts nothing for the saved list, and nothing for the placeholder row of a student without contacts', () => {
    expect(contactChanges(saved, contactDrafts(saved))).toBe(0);
    expect(contactChanges([], contactDrafts([]))).toBe(0);
  });

  it('counts an edit, an added row, a removed row and a swap by position', () => {
    const drafts = contactDrafts(saved);
    expect(contactChanges(saved, [{ ...drafts[0], phone: '9' }, drafts[1]])).toBe(1);
    expect(contactChanges(saved, [...drafts, row('Nuevo')])).toBe(1);
    expect(contactChanges(saved, [drafts[0]])).toBe(1);
    expect(contactChanges(saved, moveContact(drafts, 0, 1))).toBe(2);
  });

  it('stops counting a row that goes back to its saved value', () => {
    const drafts = contactDrafts(saved);
    expect(contactChanges(saved, [{ ...drafts[0], name: 'X' }, drafts[1]])).toBe(1);
    expect(contactChanges(saved, [{ ...drafts[0], name: 'Ana' }, drafts[1]])).toBe(0);
  });
});

describe('contactsBlockSubmit', () => {
  const saved: SavedContact[] = [{ name: 'Ana', relationship: '', phone: '', priority: 1 }];

  it('always blocks an incomplete list on create, never a complete one', () => {
    expect(contactsBlockSubmit(false, [], contactDrafts([]))).toBe(true);
    expect(contactsBlockSubmit(false, [], [row('Ana')])).toBe(false);
  });

  it('lets a legacy student with an empty or incomplete list save when the contacts are untouched', () => {
    expect(contactsBlockSubmit(true, [], contactDrafts([]))).toBe(false);
    expect(contactsBlockSubmit(true, saved, contactDrafts(saved))).toBe(false);
  });

  it('blocks on edit once the list changed and is still incomplete', () => {
    expect(contactsBlockSubmit(true, saved, [{ ...contactDrafts(saved)[0], name: 'Ana B' }])).toBe(true);
    expect(contactsBlockSubmit(true, saved, [])).toBe(true);
    expect(contactsBlockSubmit(true, [], [row('Nuevo')])).toBe(false);
  });
});

describe('partial failure wording', () => {
  it('says the record saved and the contacts did not', () => {
    expect(contactsFailedMessage('Contacto 1: escribe el teléfono.')).toBe(
      'Los datos del estudiante se guardaron, pero no los contactos de emergencia: Contacto 1: escribe el teléfono.',
    );
    expect(contactsFailedMessage(null)).toContain('no los contactos de emergencia.');
  });
});
