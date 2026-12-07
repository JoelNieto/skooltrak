import {
  courseMeta,
  courseTitle,
  daysText,
  groupMeta,
  homeroomChip,
  listText,
  memberSinceText,
  personalNote,
  photoCaption,
  showsPersonalData,
  teacherSubline,
  TeacherCourseRow,
} from './teacher-layout';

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
    expect(courseMeta(row())).toBe('24 estudiantes · lun, mié, vie');
    expect(courseMeta(row({ studentCount: 1, days: [] }))).toBe('1 estudiante');
  });

  it('shows family the child and no count', () => {
    expect(courseMeta(row({ studentCount: null, childNames: ['Valeria'], days: ['MONDAY', 'WEDNESDAY'] }))).toBe('Curso de Valeria · lun, mié');
    expect(courseMeta(row({ studentCount: null, childNames: ['Ana', 'Bob'], days: [] }))).toBe('Curso de Ana y Bob');
  });

  it('titles a course without a group by its subject, and sizes a homeroom group', () => {
    expect(courseTitle(row({ groupName: null }))).toBe('Matemáticas');
    expect(groupMeta({ studentCount: 24 })).toBe('Grupo consejero · 24 estudiantes');
    expect(groupMeta({ studentCount: null })).toBe('Grupo consejero');
    expect(daysText(['SATURDAY'])).toBe('sáb');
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
    expect(memberSinceText('2021-02-07T12:00:00.000Z')).toBe('Desde 7 feb 2021');
    expect(memberSinceText(null)).toBe('—');
  });
});
