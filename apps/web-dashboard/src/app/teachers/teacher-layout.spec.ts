import {
  courseMeta,
  displayName,
  educationTitle,
  courseTitle,
  daysText,
  groupMeta,
  homeroomChip,
  listText,
  hiredAtText,
  personalNote,
  photoCaption,
  showsPersonalData,
  teacherStatCards,
  teacherSubline,
  TeacherCourseRow,
} from './teacher-layout';
import { formatsFor } from '@/shared';

const es = formatsFor('es');

const row = (over: Partial<TeacherCourseRow> = {}): TeacherCourseRow => ({
  courseId: 'K1',
  subject: 'Matemáticas',
  groupId: 'G1',
  groupName: '7° A',
  studentCount: 24,
  days: ['MONDAY', 'WEDNESDAY', 'FRIDAY'],
  childNames: [],
  ...over,
});

describe('teacher header text', () => {
  it('joins the subjects with "y" and leaves out each empty part', () => {
    expect(teacherSubline({ subjects: [{ id: 'a', name: 'Matemáticas' }, { id: 'b', name: 'Física' }], teacherSince: 2010 })).toBe(
      'Docente de Matemáticas y Física · Enseña desde 2010',
    );
    expect(teacherSubline({ subjects: [], teacherSince: 2010 })).toBe('Enseña desde 2010');
    expect(teacherSubline({ subjects: [{ id: 'a', name: 'Arte' }], teacherSince: null })).toBe('Docente de Arte');
    expect(teacherSubline({})).toBe('');
    expect(listText(['A', 'B', 'C'])).toBe('A, B y C');
  });

  it('names the homeroom chip by gender', () => {
    expect(homeroomChip('FEMALE', '7° A')).toBe('Consejera de 7° A');
    expect(homeroomChip('MALE', '7° A')).toBe('Consejero de 7° A');
  });

  it('captions the photo by viewer', () => {
    expect(photoCaption('admin')).toBe('La gestiona la docente · Puedes retirarla');
    expect(photoCaption('self')).toBe('Visible para toda la escuela');
    expect(photoCaption('family')).toBe('Foto de perfil');
  });
});

describe('course rows', () => {
  it('shows staff the student count and the class days', () => {
    expect(courseTitle(row())).toBe('Matemáticas · 7° A');
    expect(courseMeta(row(), es)).toBe('24 estudiantes · lun, mié, vie');
    expect(courseMeta(row({ studentCount: 1, days: [] }), es)).toBe('1 estudiante');
  });

  it('shows family the child and no count', () => {
    expect(courseMeta(row({ studentCount: null, childNames: ['Valeria'], days: ['MONDAY', 'WEDNESDAY'] }), es)).toBe('Curso de Valeria · lun, mié');
    expect(courseMeta(row({ studentCount: null, childNames: ['Ana', 'Bob'], days: [] }), es)).toBe('Curso de Ana y Bob');
  });

  it('titles a course without a group by its subject, and sizes a homeroom group', () => {
    expect(courseTitle(row({ groupName: null }))).toBe('Matemáticas');
    expect(groupMeta({ studentCount: 24 })).toBe('Grupo consejero · 24 estudiantes');
    expect(groupMeta({ studentCount: null })).toBe('Grupo consejero');
    expect(daysText(['SATURDAY'], es)).toBe('sáb');
  });
});

describe('personal data and hire date', () => {
  it('notes each row', () => {
    expect(personalNote('self', { private: 'full', birthday: 'full' })).toBe('Solo tú y RR. HH. ven estos datos.');
    expect(personalNote('admin', { private: 'full', birthday: 'full' })).toContain('VIEW_STAFF_PRIVATE');
    expect(personalNote('colleague', { private: 'none', birthday: 'dayMonth' })).toBe('Los colegas solo ven el cumpleaños.');
    expect(personalNote('family', { private: 'none', birthday: 'none' })).toBe('');
  });

  it('hides the card from family and from a colleague with no shared birthday', () => {
    const sections = { photo: 'view', workEmail: false, courses: 'family', edit: 'none' } as const;
    expect(showsPersonalData({ sections: { ...sections, private: 'none', birthday: 'none' } })).toBe(false);
    expect(showsPersonalData({ sections: { ...sections, private: 'none', birthday: 'dayMonth' } })).toBe(false);
    expect(showsPersonalData({ sections: { ...sections, private: 'none', birthday: 'dayMonth' }, birthday: { day: 1, month: 2 } })).toBe(true);
    expect(showsPersonalData({ sections: { ...sections, private: 'full', birthday: 'full' } })).toBe(true);
  });

  it('writes the hire date short', () => {
    expect(hiredAtText('2021-02-07T12:00:00.000Z', es)).toBe('Desde 7 feb 2021');
    expect(hiredAtText(null, es)).toBe('—');
  });
});

describe('title and Formación (PPL-003-S03)', () => {
  it('puts the title before the full name, collapsing the gaps of an empty middle name', () => {
    expect(displayName({ title: 'Dra.', fullName: 'Ana  Pérez', name: 'Ana Pérez' })).toBe('Dra. Ana Pérez');
    expect(displayName({ title: null, fullName: 'Ana  Pérez', name: 'Ana Pérez' })).toBe('Ana Pérez');
    expect(displayName({ title: '  ', fullName: '', name: 'Ana Pérez' })).toBe('Ana Pérez');
  });

  it('writes an education row as "degree, year", and only the degree without a year', () => {
    expect(educationTitle({ degree: 'Licenciatura en Matemáticas', year: 2015 })).toBe('Licenciatura en Matemáticas, 2015');
    expect(educationTitle({ degree: 'Maestría', year: null })).toBe('Maestría');
  });
});

describe('teacher load stat cards (PPL-003-S05)', () => {
  const read = (summary: Parameters<typeof teacherStatCards>[0]) => teacherStatCards(summary).map((c) => [c.label, c.value, c.note]);

  it('reads the four stats with the spec labels and notes', () => {
    expect(read({ weeklyHours: 22, courses: 3, homeroom: false, students: 90, toGrade: 9 })).toEqual([
      ['Horas semanales', '22', ''],
      ['Cursos', '3', ''],
      ['Estudiantes', '90', 'En todos sus cursos'],
      ['Por calificar', '9', 'Entregas pendientes'],
    ]);
  });

  it('adds "Más un grupo consejero" to the courses of a homeroom teacher', () => {
    expect(read({ weeklyHours: 22, courses: 3, homeroom: true, students: 90, toGrade: 9 })[1]).toEqual(['Cursos', '3', 'Más un grupo consejero']);
  });

  it('shows "—" for a null stat, a real zero as 0, and keeps the four cards while loading', () => {
    expect(read({ weeklyHours: null, courses: 0, homeroom: false, students: null, toGrade: 0 }).map((c) => c[1])).toEqual(['—', '0', '—', '0']);
    expect(read(undefined).map((c) => c[1])).toEqual(['—', '—', '—', '—']);
  });
});
