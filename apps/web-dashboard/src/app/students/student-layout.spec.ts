import {
  ageInYears,
  ageLabel,
  dueDay,
  identityLine,
  photoActionLabel,
  photoCaption,
  resolveTab,
  statCards,
  StudentSummary,
  viewerCrumb,
} from './student-layout';
import { healthNote, healthTitle } from './student-health';
import { personalDataNote } from './student-resumen';
import { StudentSections } from './student-sections';
import { formatsFor } from '@/shared';

const es = formatsFor('es');

const TABS = [
  { id: 'summary', label: 'Resumen' },
  { id: 'grades', label: 'Académico' },
  { id: 'attendance', label: 'Asistencia' },
];

describe('resolveTab', () => {
  it('opens the requested tab when the server sent it', () => {
    expect(resolveTab('grades', TABS)).toBe('grades');
  });

  it.each([undefined, null, '', 'activity', 'nope'])('falls back to Resumen for %s', (requested) => {
    expect(resolveTab(requested, TABS)).toBe('summary');
  });

  it('has Resumen before the profile loads', () => {
    expect(resolveTab('grades', [])).toBe('summary');
  });
});

describe('ageInYears', () => {
  const today = new Date('2026-12-07T15:00:00Z');

  it('counts whole years and not the birthday that has not come yet', () => {
    expect(ageInYears('2014-12-07T12:00:00.000Z', today)).toBe(12);
    expect(ageInYears('2014-12-08T12:00:00.000Z', today)).toBe(11);
    expect(ageInYears('2014-01-02T12:00:00.000Z', today)).toBe(12);
  });

  it('has no age without a birth date (a teacher only gets day and month) or for the future', () => {
    expect(ageInYears(undefined, today)).toBeNull();
    expect(ageInYears('not a date', today)).toBeNull();
    expect(ageInYears('2030-01-01T12:00:00.000Z', today)).toBeNull();
  });

  it('writes the age in Spanish', () => {
    expect(ageLabel(1)).toBe('1 año');
    expect(ageLabel(12)).toBe('12 años');
    expect(ageLabel(null)).toBe('');
  });
});

describe('viewerCrumb', () => {
  it.each([
    ['admin', undefined, 'Alumnos', '/students'],
    ['staff', undefined, 'Alumnos', '/students'],
    ['teacher', '5A', 'Mis grupos · 5A', '/groups'],
    ['teacher', null, 'Mis grupos', '/groups'],
    ['guardian', '5A', 'Mis hijos', '/parent/portal'],
    ['self', '5A', 'Mi perfil', '/profile'],
  ] as const)('%s → %s', (viewer, group, label, link) => {
    expect(viewerCrumb(viewer, group)).toEqual({ label, link });
  });
});

describe('photo caption and action', () => {
  it('says what each viewer may do with the photo', () => {
    expect(photoCaption('admin', 'Imagen autorizada')).toBe('Imagen autorizada');
    expect(photoCaption('admin', null)).toBe('Foto oficial');
    expect(photoCaption('teacher', null)).toBe('Foto oficial');
    expect(photoCaption('guardian', null)).toBe('Puedes proponer otra');
    expect(photoCaption('self', null)).toBe('Foto oficial de la escuela');
  });

  it('labels the camera button by what it does, or has none', () => {
    expect(photoActionLabel({ photo: 'edit', photoProposal: 'none' })).toBe('Cambiar foto');
    expect(photoActionLabel({ photo: 'view', photoProposal: 'propose' })).toBe('Proponer otra foto');
    expect(photoActionLabel({ photo: 'view', photoProposal: 'none' })).toBeNull();
  });
});

describe('statCards', () => {
  const summary = (over: Partial<StudentSummary> = {}): StudentSummary => ({
    scope: 'all',
    period: { id: 'p2', name: 'II Trimestre' },
    courses: [
      { id: 'c1', name: 'Mate', subjectName: 'Matemáticas', average: 4.6, band: 'EXCELLENT' },
      { id: 'c2', name: 'Cien', subjectName: 'Ciencias', average: 2, band: 'BELOW' },
    ],
    average: { value: 3.3, max: 5 },
    attendance: { rate: 0.75, absences: 5, late: 1 },
    pending: { total: 3, overdue: 1, nextDueAt: '2026-11-17T12:00:00.000Z' },
    habits: { level: 'REGULAR', total: 2, satisfactory: 1, own: false },
    ...over,
  });
  const by = (cards: ReturnType<typeof statCards>) => Object.fromEntries(cards.map((c) => [c.key, c]));

  it('formats the four stats for a guardian or the student', () => {
    const cards = by(statCards(summary(), es));
    expect(cards['average']).toMatchObject({ label: 'Promedio general', value: '3.3 / 5', note: 'II Trimestre · 2 cursos' });
    expect(cards['attendance']).toMatchObject({ label: 'Asistencia', value: '75%', note: '5 ausencias sin justificar' });
    expect(cards['pending']).toMatchObject({ label: 'Tareas pendientes', value: '3', note: 'La próxima vence mar 17 nov · 1 vencida' });
    expect(cards['habits']).toMatchObject({ label: 'Hábitos y actitudes', value: 'Regular', note: 'Promedio de docentes' });
  });

  it("labels a teacher's cards with their course", () => {
    const own = summary({
      scope: 'own',
      courses: [{ id: 'c1', name: 'Mate', subjectName: 'Matemáticas', average: 4.6, band: 'EXCELLENT' }],
      average: { value: 4.6, max: 5 },
      attendance: { rate: 1, absences: 0, late: 2 },
      pending: { total: 1, overdue: 0, nextDueAt: '2026-11-18T12:00:00.000Z' },
      habits: { level: 'SATISFACTORY', total: 1, satisfactory: 1, own: true },
    });
    const cards = by(statCards(own, es));
    expect(cards['average']).toMatchObject({ label: 'Promedio en Matemáticas', value: '4.6 / 5', note: 'Tu curso · II Trimestre' });
    expect(cards['attendance']).toMatchObject({ label: 'Asistencia en tus clases', value: '100%', note: '2 tardanzas' });
    expect(cards['pending']).toMatchObject({ value: '1', note: 'Vence mié 18 nov' });
    expect(cards['habits']).toMatchObject({ label: 'Hábitos (tu evaluación)', value: 'Satisfactorio', note: 'Último corte · II Trimestre' });
  });

  it('names no course when a teacher has several', () => {
    const two = summary({ scope: 'own' });
    expect(by(statCards(two, es))['average']?.label).toBe('Promedio en tus cursos');
  });

  it('shows "—" with a reason when a stat has no data yet', () => {
    const cards = by(
      statCards(
        summary({
          average: { value: null, max: 5 },
          attendance: { rate: null, absences: 0, late: 0 },
          pending: { total: 0, overdue: 0, nextDueAt: null },
          habits: null,
        }),
        es,
      ),
    );
    expect(cards['average']).toMatchObject({ value: '—', note: 'Sin notas publicadas' });
    expect(cards['attendance']).toMatchObject({ value: '—', note: 'Sin registros todavía' });
    expect(cards['pending']).toMatchObject({ value: '0', note: 'Nada por entregar' });
    expect(cards['habits']).toMatchObject({ value: '—', note: 'Sin evaluación publicada' });
  });

  it('shows "—" with a short note for a row that reads none of them', () => {
    const none = summary({ scope: 'none', average: null, attendance: null, pending: null, habits: null, courses: [] });
    for (const card of statCards(none, es)) {
      expect(card.value).toBe('—');
      expect(card.note).toBe('No disponible para tu rol');
    }
  });

  it('keeps the four cards, empty, while the summary loads', () => {
    const cards = statCards(undefined, es);
    expect(cards.map((c) => c.value)).toEqual(['—', '—', '—', '—']);
    expect(cards.map((c) => c.note)).toEqual(['', '', '', '']);
  });

  it('writes the due day in Spanish', () => {
    expect(dueDay('2026-11-17T12:00:00.000Z', es)).toBe('mar 17 nov');
  });
});

describe('Resumen notes', () => {
  const sections = (over: Partial<StudentSections>): { sections: StudentSections } => ({
    sections: {
      photo: 'view',
      photoConsent: 'none',
      photoProposal: 'none',
      documentId: 'full',
      birthDate: 'full',
      contact: 'full',
      guardianContact: 'full',
      emergencyContacts: 'full',
      health: 'full',
      grades: 'all',
      supports: 'none',
      enrollmentCode: false,
      activity: false,
      ...over,
    },
  });

  it('counts what is hidden and says which values are partial', () => {
    expect(personalDataNote(sections({}))).toBe('');
    expect(personalDataNote(sections({ health: 'alerts' }))).toBe('1 dato no se muestra a tu rol.');
    expect(personalDataNote(sections({ documentId: 'masked', guardianContact: 'names' }))).toBe(
      '2 datos no se muestran a tu rol. Los datos con candado se ven parcialmente.',
    );
  });

  it('titles and annotates health per viewer', () => {
    expect(healthTitle('admin', 'full')).toBe('Salud');
    expect(healthTitle('teacher', 'alerts')).toBe('Salud: lo que necesitas en el aula');
    expect(healthTitle('self', 'alerts')).toBe('Tus alertas de salud');
    expect(healthNote('admin', 'full')).toBe('Cada lectura del expediente queda registrada.');
    expect(healthNote('guardian', 'full')).toBe('Solo tú, enfermería y administración ven este expediente.');
    expect(healthNote('teacher', 'alerts')).toBe('El expediente completo lo ven enfermería y administración.');
    expect(healthNote('self', 'alerts')).toBe('Si algo cambia, avisa a tu acudiente o a enfermería.');
  });
});

describe('identityLine (FR .1)', () => {
  const today = new Date('2026-12-07T12:00:00Z');
  const full = { birthDate: '2017-05-01T12:00:00Z', sections: { birthDate: 'full' } as StudentSections };

  it('says the preferred name and the age', () => {
    expect(identityLine({ ...full, preferredName: 'Anita' }, today)).toBe('Le dicen “Anita” · 9 años');
  });

  it('keeps only the parts the viewer has', () => {
    expect(identityLine({ ...full, preferredName: null }, today)).toBe('9 años');
    expect(identityLine({ sections: { birthDate: 'dayMonth' } as StudentSections, preferredName: 'Anita' }, today)).toBe('Le dicen “Anita”');
    expect(identityLine({ sections: { birthDate: 'dayMonth' } as StudentSections }, today)).toBe('');
  });
});
