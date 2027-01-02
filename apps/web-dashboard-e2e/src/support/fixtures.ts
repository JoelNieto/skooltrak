/**
 * Known e2e dataset. `scripts/prepare-db.ts` seeds exactly this into the isolated e2e database,
 * and specs reference it by name. Keep the seed and this file in sync.
 */

export const E2E_PASSWORD = 'E2e-Passw0rd!';

export const personas = {
  admin: { email: 'admin.e2e@skooltrak.test', firstName: 'Ada', lastName: 'Admin', role: 'ORG_ADMIN' },
  teacher: { email: 'teacher.e2e@skooltrak.test', firstName: 'Tomás', lastName: 'Docente', role: 'TEACHER' },
  otherTeacher: { email: 'teacher2.e2e@skooltrak.test', firstName: 'Olga', lastName: 'Docente', role: 'TEACHER' },
  /** Logs in as the first related student (HOM-001-S04 student home). */
  student: { email: 'student.e2e@skooltrak.test', firstName: 'Ana', lastName: 'E2E', role: 'STUDENT' },
  /**
   * ACA-003-S01: a student of the 8° group only, enrolled in no course of `teacher`'s: they may
   * not see its assignments, so opening one by key answers "Asignación no encontrada".
   */
  outsider: { email: 'outsider.e2e@skooltrak.test', firstName: 'Omar', lastName: 'Fuera', role: 'STUDENT' },
  /** Guardian of the first related student (HOM-001-S03 family thread; parent home later). */
  parent: { email: 'parent.e2e@skooltrak.test', firstName: 'Paula', lastName: 'Acudiente', role: 'PARENT' },
  /** COM-004-S02: school office staff (Personal administrativo); the admin makes her a handler of the school inbox. */
  staff: { email: 'staff.e2e@skooltrak.test', firstName: 'Sofía', lastName: 'Secretaría', role: 'STAFF' },
  /**
   * LOC-001-S01: only `profile/language.spec.ts` signs in as this teacher, since it changes the language saved
   * on the account. No teacher record, so no list or count of teachers includes them.
   */
  bilingual: { email: 'bilingual.e2e@skooltrak.test', firstName: 'Elena', lastName: 'Idiomas', role: 'TEACHER' },
} as const;

export type PersonaKey = keyof typeof personas;

export const storageStatePath = (persona: PersonaKey) => `apps/web-dashboard-e2e/.auth/${persona}.json`;

/**
 * Study plan "7°" holds `teacher`'s course; study plan "8°" holds `otherTeacher`'s course.
 * `teacher` is also the homeroom teacher of the 8° group (homeroom must NOT grant channel access, BR-COM-003.2).
 */
export const data = {
  organization: 'Organización E2E',
  school: 'Colegio E2E',
  studyPlans: { seventh: '7° E2E', eighth: '8° E2E' },
  /** The subject of each course: the family app titles a course by it. */
  subjects: { teacherOwn: 'Matemáticas', otherTeachers: 'Ciencias' },
  /**
   * An account that has not set its password yet (`src/auth/signed-out-pages.spec.ts`). It belongs to no
   * organization, so it appears in no list or count.
   */
  pendingInvitee: { email: 'invitada.pendiente.e2e@skooltrak.test', firstName: 'Irene', lastName: 'Pendiente' },
  /**
   * LOC-001-S05: what only `src/auth/signed-out-language.spec.ts` uses. An account that sets its first password
   * there, and an organization whose default is English with one valid invitation (the token), never accepted.
   */
  signedOutLanguage: {
    pendingInvitee: { email: 'language.pending.e2e@skooltrak.test', firstName: 'Lina', lastName: 'Pending' },
    organization: 'English Academy E2E',
    invitee: { email: 'english.invitee.e2e@skooltrak.test', firstName: 'Emma', lastName: 'Invited' },
    token: 'e2e-org-invitation-english-token-0001',
  },
  /**
   * LOC-001-S07: what only `src/auth/email-language.spec.ts` uses, in organizations of its own. Someone who chose
   * English in a school whose default is Spanish, and an account yet to set its password in one whose default is English.
   */
  accountEmails: {
    spanishOrganization: 'Colegio Correos E2E',
    englishReader: { email: 'english.reader.e2e@skooltrak.test', firstName: 'Erin', lastName: 'Reader' },
    englishOrganization: 'Night School E2E',
    pendingInvitee: { email: 'welcome.english.e2e@skooltrak.test', firstName: 'Wendy', lastName: 'Welcome' },
  },
  /**
   * LOC-001-S08: what only `src/grades/grade-email-language.spec.ts` uses, in an organization of its own whose default
   * is English: a teacher, a course with one student, and two guardians. One has an account and chose Spanish; the
   * other has no account.
   */
  gradeEmails: {
    organization: 'Grade Mail Academy E2E',
    school: 'Grade Mail School E2E',
    /** Only to unpublish and delete the spec's column. */
    admin: { email: 'grade.mail.admin.e2e@skooltrak.test', firstName: 'Greta', lastName: 'Registrar' },
    teacher: { email: 'grade.mail.teacher.e2e@skooltrak.test', firstName: 'Gary', lastName: 'Grader' },
    course: { name: 'Historia Correos E2E', code: 'GMAIL1' },
    student: { firstName: 'Mila', lastName: 'Correo' },
    spanishGuardian: { email: 'grade.mail.es.e2e@skooltrak.test', firstName: 'Elsa', lastName: 'Correo' },
    englishGuardian: { email: 'grade.mail.en.e2e@skooltrak.test', firstName: 'Edgar', lastName: 'Correo' },
  },
  /**
   * The new-school setup wizard: what only `src/onboarding/setup-wizard.spec.ts` uses. An account as sign-up leaves it
   * (no organization, no role). The spec creates its school, in an organization of its own, so no list or count of
   * the seeded organization includes it.
   */
  setupWizard: {
    founder: { email: 'founder.e2e@skooltrak.test', firstName: 'Fabio', lastName: 'Fundador' },
    school: { name: 'Instituto Asistente Inicial', shortName: 'IAI' },
    degree: { name: 'Primaria', shortName: 'PRI' },
    subject: 'Historia',
    group: 'Grupo Inicial',
  },
  courses: {
    teacherOwn: { name: 'Matemáticas 7° E2E', code: 'MATE2E7' },
    otherTeachers: { name: 'Ciencias 8° E2E', code: 'CIEE2E8' },
  },
  /**
   * ACA-004-S01: drafts with one single choice question, the first option correct. `teacherOwn` is in
   * `teacher`'s course; `otherTeachers` in `otherTeacher`'s, which `teacher` must not reach.
   */
  quizzes: {
    teacherOwn: {
      id: 'cme2equizown000000000001',
      title: 'Fracciones E2E',
      details: 'Responde con calma.',
      question: '¿Cuánto es 1/2 + 1/4?',
      options: ['3/4', '2/6', '1/8'],
      points: 2,
    },
    otherTeachers: {
      id: 'cme2equizother0000000001',
      title: 'Células E2E',
      details: 'Repaso de la célula.',
      question: '¿Cuál es la unidad básica de la vida?',
      options: ['La célula', 'El átomo'],
      points: 1,
    },
  },
  /**
   * ACA-002 course filters: a second grade (`degree`, beside `finance.degree`) holding one study plan
   * and one course with no teacher. The 7° and 8° courses belong to `finance.degree` and have teachers.
   */
  courseFilters: {
    degree: 'Secundaria E2E',
    studyPlan: '10° E2E',
    subject: 'Historia',
    course: { name: 'Historia 10° E2E', code: 'HIS2E10' },
    /**
     * ACA-002-S02: subject areas of Matemáticas and Ciencias; Historia has none ("Otras"). Besides,
     * only the 7° course has students, and only the 7° and 8° courses have a timetable, so Historia
     * has neither, and Ciencias has no students.
     */
    areas: { math: 'Exactas', science: 'Naturales' },
  },
  classGroups: {
    /** Related to `teacher` (same study plan as their course). */
    related: '7°A E2E',
    /** `teacher` is homeroom only; no course of theirs in this study plan. */
    homeroomOnly: '8°A E2E',
  },
  /** Enrolled in `related` and in `teacher`'s course (HOM-001-S01 attendance). */
  relatedStudents: ['Ana', 'Beto', 'Carla'],
  /**
   * Weekly slots seeded on **every** weekday, so the teacher home has classes whatever day the
   * suite runs (HOM-001-S01). `early` has always ended (missed until attendance is taken), `late`
   * is always still ahead, except when the suite runs within those half hours.
   * `otherTeachers` course is scheduled in `homeroomOnly` and must never show on `teacher`'s home.
   */
  schedule: {
    early: { startTime: '00:00', endTime: '00:30' },
    late: { startTime: '23:30', endTime: '23:59' },
  },
  /**
   * HOM-001-S02. The school year is the current one; its period started 30 days ago and closes
   * 10 days after the seed runs (inside the 14-day banner window). In `teacher`'s course, `grade` is
   * unpublished and has a score for the first related student only (2 empty cells), and
   * `assignment` is due today for `related`, handed in by the first student and not yet reviewed.
   */
  period: { name: 'Periodo E2E', closesInDays: 10 },
  /**
   * ASM-002-S01. A second period of the same year that ended 30 days ago: with the default 5 grace
   * days its deadline is past, so it is "En revisión" whatever day the suite runs. It holds no grades.
   */
  reviewPeriod: { name: 'Periodo E2E vencido', endedDaysAgo: 30 },
  /**
   * ASM-002-S02. A third period of the year that ended 10 days ago: with the default 5 grace days it is
   * "En revisión" and can be closed. Only `period-closure.after.spec.ts` closes and reopens it (and
   * changes the school's grace days, putting them back to 5), so the other specs never see it closed.
   */
  closablePeriod: { name: 'Periodo E2E cierre', endedDaysAgo: 10 },
  grade: { title: 'Prueba corta E2E', bucket: 'Pruebas' },
  assignment: { title: 'Proyecto E2E' },
  /**
   * ACA-003-S01: the keys the seed gives the assignments above, in the order prepare-db creates them
   * (the key is the course code + a number counted per school and prefix). prepare-db checks them.
   */
  assignmentKeys: {
    project: 'MATE2E7-1',
    overdue: 'MATE2E7-2',
    inClass: 'MATE2E7-3',
    pending: 'MATE2E7-4',
    otherGroup: 'CIEE2E8-1',
  },
  /**
   * HOM-001-S03. The 7° study plan uses `metric` (pass mark 3.0 of 5.0). `publishedGrade` is
   * published and fully scored with `publishedScores` (one per related student, in order), so the
   * second student is below the pass mark and the tile average is 3.5. `familyThread`'s last message
   * is from `parent`, waiting for `teacher`'s answer.
   */
  metric: { name: 'Escala 1–5 E2E', minimum: 1, maximum: 5, minimumApproval: 3, minimumExcellence: 4.5 },
  publishedGrade: { title: 'Taller E2E' },
  publishedScores: [4, 2, 4.5],
  familyThread: { parentMessage: '¿Podemos hablar sobre las notas de Ana?' },
  /**
   * HOM-001-S04 work of `related` in `teacher`'s course, relative to the seed time, plus one
   * assignment of the other teacher for `homeroomOnly` that the student must never see.
   * With `assignment` (due now, handed in by the first student) the student home lists, in order:
   * overdue, handed in, in class, pending.
   */
  studentWork: {
    overdue: { title: 'Ensayo vencido E2E', type: 'PAPER', inDays: -2, requireSubmission: true },
    inClass: { title: 'Examen E2E', type: 'EXAM', inDays: 1, requireSubmission: false },
    pending: { title: 'Tarea pendiente E2E', type: 'HOMEWORK', inDays: 3, requireSubmission: true },
    otherGroup: { title: 'Tarea 8° E2E', type: 'HOMEWORK', inDays: 1, requireSubmission: true },
  },
  /**
   * HOM-001-S06. `parent` is linked to the first two related students. The first has a charge due
   * in 3 days and overdue work (2 alerts); the second has overdue work and an average below the pass
   * mark (2 alerts), so the tie goes to the first alphabetically.
   */
  charge: { description: 'Mensualidad E2E', amount: 285, inDays: 3 },
  /**
   * HOM-001-S08 admin attention: a pending teacher join request, an overdue charge of the third related student (not linked to `parent`) and a failed
   * import. The 8° study plan has no grade metric, and the 00:00 slots give classes without attendance.
   */
  admin: {
    applicant: { email: 'applicant.e2e@skooltrak.test', firstName: 'Pedro', lastName: 'Postulante' },
    overdueCharge: { description: 'Matrícula E2E', amount: 150, inDays: -10 },
  },
  /**
   * FIN-001-S01. Ana and Beto share `parent`, so one family account ("Familia E2E", C-0001) holding
   * `charge`; Carla's own account holds `admin.overdueCharge`. The admin adds `manualCharge` to Beto.
   */
  finance: {
    familyName: 'Familia E2E',
    manualCharge: { description: 'Excursión E2E', amount: 25, inDays: 40 },
    /** The degree of both study plans (prepare-db). */
    degree: 'Premedia E2E',
    /**
     * FIN-001-S02: created by the admin, assigned for next year to `degree` at `amount` and to the
     * 7° plan at `planAmount`, then generated for Carla only (3 installments).
     */
    fee: { name: 'Transporte E2E', amount: 30, planAmount: 20, dueDay: 5 },
    /**
     * FIN-001-S03, run after S01/S02: a transfer paying Carla's `admin.overdueCharge` in full, then
     * a Yappy on "Familia E2E" paying `manualCharge` with 5.00 left as saldo a favor.
     */
    transfer: { reference: 'TRX-E2E-001', amount: 150 },
    yappy: { reference: 'YAP-E2E-001', amount: 30, credit: 5 },
  },
  /**
   * IAM-001-S01. `invited` is an organization created by a platform admin with no school yet and
   * one pending admin invitation per link below (prepare-db stores only the tokens' hashes).
   * `validToken` is accepted by the spec, which then creates the first school; `expiredToken`
   * expired yesterday. `sysadmin` is a platform admin used by the API-level console tests; it is
   * not a browser persona (web-dashboard is not its app).
   */
  orgInvitation: {
    organization: 'Instituto Invitado E2E',
    invitee: { email: 'invitada.e2e@skooltrak.test', firstName: 'Inés', lastName: 'Invitada' },
    expiredInvitee: { email: 'vencida.e2e@skooltrak.test', firstName: 'Vera', lastName: 'Vencida' },
    validToken: 'e2e-org-invitation-valid-token-0001',
    expiredToken: 'e2e-org-invitation-expired-token-0001',
    school: { name: 'Sede Central E2E', shortName: 'SCE2E' },
    sysadmin: { email: 'sysadmin.e2e@skooltrak.test', firstName: 'Sara', lastName: 'Plataforma' },
  },
  /**
   * STO-001-S01. "Colegio E2E" has an OPEN store at `slug`. Products: `product` (Polo E2E, size M with 3 units: low
   * stock, STO-001-S13 BR .18), `gorra` (Gorra E2E, size Única, 0 units: Agotado) and `hidden` (inactive, 0 units:
   * never listed). Orders placed by `parent`, each with Polo E2E and a pickup code (the school's `orderSequence`
   * is at 6): since STO-001-S04 T-0001 (`openOrder`) and T-0002 (`secondOrder`), both Nuevo; since STO-001-S13
   * T-0003 Preparando (`preparingOrder`), T-0004 Listo (`readyOrder`), T-0005 Entregado at seed time
   * (`deliveredOrder`, paid) and T-0006 Cancelado (`cancelledOrder`), all created this month in that order, so
   * T-0001 is the oldest. That is 4 open orders. `annex` is a second school of the same organization with no store
   * (Apagada); it has no students, so no other spec's counts move. The specs switch these stores
   * (one only at a time, `store-switch.spec.ts` runs serially and puts them back).
   *
   * STO-001-S05: two categories, `categories.uniformes` (sort order 0: Polo E2E and Gorra E2E) and
   * `categories.utiles` (sort order 1: Medias E2E), both visible. `hidden` (Bufanda E2E) has no category.
   * `unpriced` (Medias E2E) is hidden, has no price (0) and 20 units, so it is never low on stock or sold out.
   */
  store: {
    slug: 'colegio-e2e',
    categories: { uniformes: 'Uniformes', utiles: 'Útiles' },
    product: { name: 'Polo E2E', price: 12.5, size: 'M', stock: 3 },
    gorra: { name: 'Gorra E2E', price: 8, size: 'Única', stock: 0 },
    hidden: { name: 'Bufanda E2E', price: 6, size: 'Única', stock: 0 },
    unpriced: { name: 'Medias E2E', price: 0, size: 'Única', stock: 20 },
    openOrder: { quantity: 1, number: 1, pickupCode: '4821' },
    secondOrder: { quantity: 2, number: 2, pickupCode: '7306' },
    preparingOrder: { quantity: 1, number: 3, pickupCode: '1157' },
    readyOrder: { quantity: 1, number: 4, pickupCode: '2290' },
    deliveredOrder: { quantity: 1, number: 5, pickupCode: '3348' },
    cancelledOrder: { quantity: 1, number: 6, pickupCode: '9061', reason: 'Talla equivocada' },
    orderSequence: 6,
    annex: { name: 'Colegio E2E Anexo', shortName: 'E2EA', slug: 'colegio-e2e-anexo' },
  },
  /**
   * LOC-001-S02: an organization of its own, whose default language `admin/organization-language.spec.ts`
   * changes (and puts back to Spanish). "Organización E2E" stays in Spanish for every other spec.
   * `admin` and `teacher` have no language of their own (2 followers); `spanishTeacher` chose Spanish.
   * Neither teacher has a teacher record.
   */
  languageOrganization: {
    organization: 'Organización Idioma E2E',
    school: 'Colegio Idioma E2E',
    admin: { email: 'idioma.admin.e2e@skooltrak.test', firstName: 'Irene', lastName: 'Idioma', role: 'ORG_ADMIN', language: null },
    teacher: { email: 'idioma.docente.e2e@skooltrak.test', firstName: 'Ivo', lastName: 'Sinelección', role: 'TEACHER', language: null },
    spanishTeacher: { email: 'idioma.espanol.e2e@skooltrak.test', firstName: 'Eva', lastName: 'Española', role: 'TEACHER', language: 'es' },
  },
  /**
   * MOB-001-S02: a guardian with one child in each of two other organizations, so the mobile school
   * picker has two schools. Kept apart from the main organization so no other spec's counts change.
   * `parent` (Paula) has both children in one school, so she never sees the picker.
   */
  multiSchoolGuardian: {
    email: 'multisede.e2e@skooltrak.test',
    firstName: 'Marta',
    lastName: 'Multisede',
    schools: [
      { organization: 'Organización Norte E2E', school: 'Colegio Norte E2E', shortName: 'CNE', primaryColor: '#0a7d4f', child: 'Nico' },
      { organization: 'Organización Sur E2E', school: 'Academia Sur E2E', shortName: 'ASE', primaryColor: '#7a1fa2', child: 'Sofi' },
    ],
  },
  /**
   * MOB-001-S04: a guardian who asks to delete the account and keeps it. Asking signs her out
   * everywhere, so she is nobody else's persona; her school is apart from the main organization.
   */
  leavingGuardian: {
    email: 'despedida.e2e@skooltrak.test',
    firstName: 'Diana',
    lastName: 'Despedida',
    schools: [
      { organization: 'Organización Oeste E2E', school: 'Colegio Oeste E2E', shortName: 'COE', primaryColor: '#1f5fa2', child: 'Leo' },
    ],
  },
  /**
   * LOC-001-S06: only `profile/notification-language.spec.ts` signs in as this guardian, who changes her saved
   * language and owns the notifications it reads; her school is apart from the main organization.
   */
  notificationReader: {
    email: 'avisos.idioma.e2e@skooltrak.test',
    firstName: 'Nadia',
    lastName: 'Lectora',
    schools: [
      { organization: 'Organización Este E2E', school: 'Colegio Este E2E', shortName: 'CEE', primaryColor: '#8a4b12', child: 'Nico' },
    ],
  },
  /**
   * LOC-001-S09: only `home/family-english.spec.ts` signs in as this guardian, who reads English. Her child, with
   * a group, a course, a weekly schedule and an overdue charge, is in a school apart from the main organization.
   */
  englishFamily: {
    email: 'family.english.e2e@skooltrak.test',
    firstName: 'Ellen',
    lastName: 'Reader',
    schools: [
      { organization: 'Organización Lectura E2E', school: 'Colegio Lectura E2E', shortName: 'CLE', primaryColor: '#2f6f4f', child: 'Emil' },
    ],
    group: '7°L',
    course: { name: 'Ciencias Lectura E2E', code: 'CLE7', subject: 'Ciencias Naturales' },
    charge: { description: 'Matrícula', amount: 75 },
  },
  /**
   * LOC-001-S10: only `home/student-english.spec.ts` signs in as this student, who reads English, in an
   * organization of their own. `hidden` is an assignment of a course they are not enrolled in.
   */
  englishStudent: {
    email: 'student.english.e2e@skooltrak.test',
    firstName: 'Eddie',
    lastName: 'Scholar',
    organization: 'Organización Estudio E2E',
    school: 'Colegio Estudio E2E',
    /** ACA-004-S01: teaches `course` and `hidden`, and reads English; only `quizzes/quizzes.spec.ts` signs in as her. */
    teacher: { email: 'teacher.english.e2e@skooltrak.test', firstName: 'Tina', lastName: 'Cronos' },
    group: '7°S',
    /** ACA-004-S03: a second group of the same study plan, with no students, to schedule quizzes for. */
    otherGroup: '7°T',
    course: { name: 'Historia Estudio E2E', code: 'HES7', subject: 'Historia' },
    assignment: { title: 'Línea del tiempo', details: 'Dibujen la línea del tiempo.', key: 'HES7-1' },
    hidden: { id: 'cmenglishhidden000000001', course: 'Música Estudio E2E', code: 'MES7', subject: 'Música' },
    quiz: {
      id: 'cmenglishquiz00000000001',
      title: 'Repaso de fechas',
      question: '¿En qué año ocurrió?',
      option: 'En 1903',
    },
    attendanceNote: 'Llegó a tiempo',
  },
  /**
   * LOC-001-S11: onboarding, in an organization of its own. These accounts have no school, and each test that
   * changes one has its own: `reader` changes nothing, `waiting` has a request pending, `switcher` (no choice
   * of language) picks English, and `guardian` links `child`, once per seeded database.
   */
  englishOnboarding: {
    organization: 'Organización Ingreso E2E',
    school: { name: 'Colegio Ingreso E2E', city: 'Penonomé' },
    reader: { email: 'onboarding.reader.e2e@skooltrak.test', firstName: 'Rita', lastName: 'Reader' },
    waiting: { email: 'onboarding.waiting.e2e@skooltrak.test', firstName: 'Walt', lastName: 'Waiting' },
    switcher: { email: 'onboarding.switcher.e2e@skooltrak.test', firstName: 'Susana', lastName: 'Cambio' },
    guardian: { email: 'onboarding.guardian.e2e@skooltrak.test', firstName: 'Gina', lastName: 'Guardian' },
    child: { firstName: 'Nico', lastName: 'Guardian', enrollmentCode: 'E2EINGRESO' },
  },
  /**
   * LOC-001-S12: only `communication/messages-english.after.spec.ts` uses these, in an organization of their own
   * whose default language is English and which is seeded with no channels, messages or inbox categories. All read
   * English except `spanishAdmin`.
   */
  englishMessages: {
    organization: 'Organización Mensajes E2E',
    school: 'Colegio Mensajes E2E',
    group: '8°M',
    course: { name: 'Biología Mensajes E2E', code: 'BME8', subject: 'Biología' },
    admin: { email: 'messages.admin.e2e@skooltrak.test', firstName: 'Alice', lastName: 'Principal', role: 'ORG_ADMIN' },
    spanishAdmin: { email: 'messages.admin.es.e2e@skooltrak.test', firstName: 'Elsa', lastName: 'Directora', role: 'ORG_ADMIN' },
    teacher: { email: 'messages.teacher.e2e@skooltrak.test', firstName: 'Terry', lastName: 'Biologist', role: 'TEACHER' },
    staff: { email: 'messages.staff.e2e@skooltrak.test', firstName: 'Stella', lastName: 'Office', role: 'STAFF' },
    guardian: { email: 'messages.guardian.e2e@skooltrak.test', firstName: 'Grace', lastName: 'Parent', role: 'PARENT' },
    student: { email: 'messages.student.e2e@skooltrak.test', firstName: 'Sam', lastName: 'Parent', role: 'STUDENT' },
  },
  /**
   * LOC-001-S13: only `finance/finances-english.after.spec.ts` uses these, in an organization of their own whose
   * default language is English. The guardian and the finance administrator both read English. Charge descriptions,
   * the note, the void reason and the reference are what people wrote, so they stay as written.
   */
  englishFinances: {
    organization: 'Organización Finanzas E2E',
    school: 'Colegio Finanzas E2E',
    admin: { email: 'finance.admin.english.e2e@skooltrak.test', firstName: 'Adele', lastName: 'Treasurer', role: 'ORG_ADMIN' },
    guardian: { email: 'finance.guardian.english.e2e@skooltrak.test', firstName: 'Grace', lastName: 'Payer', role: 'PARENT' },
    student: { firstName: 'Nico', lastName: 'Payer' },
    charges: {
      pending: { description: 'Mensualidad — marzo E2E', amount: 100, inDays: 20 },
      overdue: { description: 'Matrícula atrasada E2E', amount: 150, inDays: -15 },
      partial: { description: 'Uniforme deportivo E2E', amount: 80, inDays: 25 },
      paid: { description: 'Laboratorio anual E2E', amount: 60, inDays: -40 },
    },
    /** R-000001, at the front desk: part of `partial`. */
    offline: { amount: 30, reference: 'ACH-E2E-0001', note: 'Entregado en ventanilla' },
    /** R-000003, by card against `pending`, then voided by the administrator. */
    voidReason: 'Cobro duplicado',
    refundRef: 'mock_refund_e2e_0001',
  },
  /**
   * LOC-001-S14: only `store/store-english.after.spec.ts` uses these, in an organization of their own whose default
   * language is English, with an open store. Everyone reads English. Names, the pickup place and hours, the note and
   * the cancellation reason are what people wrote, so they stay as written.
   */
  englishStore: {
    organization: 'Organización Tienda Azul E2E',
    school: 'Colegio Tienda Azul E2E',
    slug: 'colegio-tienda-azul-e2e',
    store: { name: 'Kiosco Azul E2E', pickupLocation: 'Biblioteca Azul', pickupHours: '7:30 – 9:00' },
    admin: { email: 'store.admin.english.e2e@skooltrak.test', firstName: 'Alma', lastName: 'Keeper', role: 'ORG_ADMIN' },
    guardian: { email: 'store.guardian.english.e2e@skooltrak.test', firstName: 'Gina', lastName: 'Shopper', role: 'PARENT' },
    staff: { email: 'store.staff.english.e2e@skooltrak.test', firstName: 'Stan', lastName: 'Desk', role: 'STAFF' },
    student: { email: 'store.student.english.e2e@skooltrak.test', firstName: 'Simon', lastName: 'Learner', role: 'STUDENT' },
    child: { firstName: 'Mateo', lastName: 'Shopper', group: '7°B Azul' },
    category: 'Uniformes Azules',
    shirt: { name: 'Camiseta Azul E2E', description: 'Algodón peinado', price: 12, sizes: { S: 20, M: 2, L: 0 } },
    cap: { name: 'Gorra Azul E2E', price: 8 },
    festival: { name: 'Festival Azul E2E', price: 5, size: 'Única', inDays: 30, stock: 50 },
    /** The guardian's orders T-0001 to T-0006, and the staff member's T-0007. */
    orders: {
      unpaid: 1,
      preparing: 2,
      ready: 3,
      delivered: 4,
      canceled: 5,
      tickets: 6,
      own: 7,
    },
    pickupCode: '4821',
    cancelReason: 'Sin tela azul',
    codes: ['AZUL7K2P', 'AZUL9M4Q'],
    note: 'Sin apuro, gracias',
  },
  /**
   * LOC-001-S15: only `grades/gradebook-english.after.spec.ts` uses these, in an organization of their own whose
   * default language is English. Names, periods, categories, titles and the comment are what people wrote, so they
   * stay as written. The school has its own two periods: one closed, one open.
   */
  englishGradebook: {
    organization: 'Organización Libro Verde E2E',
    school: 'Colegio Libro Verde E2E',
    admin: { email: 'gradebook.admin.english.e2e@skooltrak.test', firstName: 'Ada', lastName: 'Registrar', role: 'ORG_ADMIN' },
    teacher: { email: 'gradebook.teacher.english.e2e@skooltrak.test', firstName: 'Terry', lastName: 'Marker', role: 'TEACHER' },
    /** The teacher's home: classes at `data.schedule` every day, an assignment due today and a guardian's message. */
    guardian: { email: 'gradebook.guardian.english.e2e@skooltrak.test', firstName: 'Gina', lastName: 'Verde', role: 'PARENT' },
    room: 'Aula Verde',
    assignment: { title: 'Bitácora Verde', key: 'BOTV-1' },
    familyMessage: 'Buenas tardes, ¿puede revisar el herbario?',
    course: { name: 'Botánica Verde E2E', code: 'BOT-V' },
    group: '7°C Verde',
    /** LOC-001-S16: the school's own habit criterion; the teacher is the group's homeroom teacher. */
    habit: 'Puntualidad Verde',
    periods: { closed: 'Trimestre Verde 1', open: 'Trimestre Verde 2' },
    categories: { tests: 'Pruebas Verdes', homework: 'Tareas Verdes' },
    columns: { published: 'Examen Verde', draft: 'Cuaderno Verde', old: 'Herbario Verde' },
    comment: 'Muy ordenado',
    reason: 'Error al copiar la nota',
    /** LOC-001-S16: on the course page, a file shared with the course and a course channel with no posts. */
    file: 'Guía Verde.pdf',
    channel: 'Avisos Verdes',
    /** LOC-001-S16: Nora's hand-in of `assignment`, a file the admin shared with the teacher, and a closed quiz she answered. */
    submissionFile: 'Bitácora de Nora.pdf',
    sharedFile: 'Reglamento Verde.pdf',
    quiz: { title: 'Quiz Verde', question: '¿Qué hoja es compuesta?', options: ['La del rosal', 'La del mango'] },
    /** Scores in the published and the draft column; `EX` is excused. Scale 1 to 5, pass mark 3. */
    students: [
      { firstName: 'Nora', lastName: 'Verde', documentId: '8-100-001', scores: [4.8, 4.5] },
      { firstName: 'Omar', lastName: 'Verde', documentId: '8-100-002', scores: [3.2, 3.2] },
      { firstName: 'Pia', lastName: 'Verde', documentId: '8-100-003', scores: [2, 2.5] },
      { firstName: 'Quim', lastName: 'Verde', documentId: '8-100-004', scores: [4, 'EX'] },
    ],
  },
  /**
   * LOC-001-S16: only `courses/schedule-english.spec.ts` uses these, in an organization of their own whose default
   * language is English. The spec adds, edits and deletes classes of `group` and leaves `seeded` as it found it.
   */
  englishSchedule: {
    organization: 'Organización Reloj E2E',
    school: 'Colegio Reloj E2E',
    /** May edit schedules. */
    admin: { email: 'schedule.admin.english.e2e@skooltrak.test', firstName: 'Ida', lastName: 'Planner', role: 'ORG_ADMIN' },
    /** Teaches the group's courses and only reads the schedule. */
    teacher: { email: 'schedule.teacher.english.e2e@skooltrak.test', firstName: 'Tess', lastName: 'Bell', role: 'TEACHER' },
    group: '7°D Reloj',
    room: 'Aula Reloj',
    courses: { first: { name: 'Química Reloj E2E', code: 'QUI-R' }, second: { name: 'Arte Reloj E2E', code: 'ART-R' } },
    seeded: [
      { course: 'first', weekday: 'MONDAY', startTime: '07:00', endTime: '07:45' },
      { course: 'second', weekday: 'WEDNESDAY', startTime: '08:00', endTime: '08:45' },
    ],
  },
} as const;
