/**
 * Everything the demo school is made of: the 2026 calendar, the people you log in as, their
 * stories, and the text the simulator writes. Change names and amounts here; the simulator reads
 * nothing else. Content is in Spanish, like the product.
 */

// ── Organization and school ────────────────────────────────────────────────────────────────

/** The demo is found and reset by this slug. Never reuse it for a real organization. */
export const ORG_SLUG = 'demo-valle-alto';

export const ORGANIZATION = {
  name: 'Red Educativa Valle Alto',
  description: 'Organización de demostración de Skooltrak. Todos los datos son ficticios.',
};

export const SCHOOL = {
  name: 'Colegio Valle Alto',
  shortName: 'CVA',
  slug: 'demo-valle-alto',
  address: 'Calle 50 y Vía Porras, Edificio Ficticio',
  city: 'Panamá',
  state: 'Panamá',
  zip: '0801',
  country: 'PA',
  phone: '200-0000',
  website: 'https://valle-alto.example.com',
  primaryColor: '#1D4ED8',
  secondaryColor: '#F97316',
  tertiaryColor: '#0F172A',
  year: 2026,
};

// ── 2026 calendar (MEDUCA) ─────────────────────────────────────────────────────────────────

/** MEDUCA 2026: three trimesters, recesses 1–5 Jun and 7–11 Sep, balance week 14–18 Dec. */
export const TERMS = [
  { key: 'T1', name: 'Primer trimestre', shortName: 'I T', start: '2026-03-02', end: '2026-05-29' },
  { key: 'T2', name: 'Segundo trimestre', shortName: 'II T', start: '2026-06-08', end: '2026-09-04' },
  { key: 'T3', name: 'Tercer trimestre', shortName: 'III T', start: '2026-09-14', end: '2026-12-11' },
] as const;

export type TermKey = (typeof TERMS)[number]['key'];

/** School days off inside the trimesters. */
export const HOLIDAYS = [
  { day: '2026-04-03', name: 'Viernes Santo' },
  { day: '2026-05-01', name: 'Día del Trabajo' },
  { day: '2026-11-03', name: 'Separación de Panamá de Colombia' },
  { day: '2026-11-04', name: 'Día de los Símbolos Patrios' },
  { day: '2026-11-05', name: 'Día de Colón' },
  { day: '2026-11-10', name: 'Primer Grito de Independencia' },
  { day: '2026-12-08', name: 'Día de las Madres' },
];

/** The simulation never runs past the balance week. */
export const YEAR_END = '2026-12-18';

// ── Levels, subjects, schedule ─────────────────────────────────────────────────────────────

export const DEGREES = [
  { key: 'PRI', name: 'Primaria', shortName: 'PRI' },
  { key: 'PRE', name: 'Premedia', shortName: 'PRE' },
] as const;

/** One class group per level, about 150 students in all. */
export const LEVELS = [
  { level: 1, degree: 'PRI', name: 'Primer grado', shortName: '1°', group: '1° A', size: 17, logins: false },
  { level: 2, degree: 'PRI', name: 'Segundo grado', shortName: '2°', group: '2° A', size: 17, logins: false },
  { level: 3, degree: 'PRI', name: 'Tercer grado', shortName: '3°', group: '3° A', size: 17, logins: false },
  { level: 4, degree: 'PRI', name: 'Cuarto grado', shortName: '4°', group: '4° A', size: 17, logins: true },
  { level: 5, degree: 'PRI', name: 'Quinto grado', shortName: '5°', group: '5° A', size: 16, logins: true },
  { level: 6, degree: 'PRI', name: 'Sexto grado', shortName: '6°', group: '6° A', size: 16, logins: true },
  { level: 7, degree: 'PRE', name: 'Séptimo grado', shortName: '7°', group: '7° A', size: 17, logins: true },
  { level: 8, degree: 'PRE', name: 'Octavo grado', shortName: '8°', group: '8° A', size: 17, logins: true },
  { level: 9, degree: 'PRE', name: 'Noveno grado', shortName: '9°', group: '9° A', size: 16, logins: true },
] as const;

export type SubjectKey = 'ESP' | 'MAT' | 'CN' | 'CS' | 'ING' | 'EF' | 'ART' | 'CIE' | 'SOC' | 'TEC';

export const SUBJECTS: Record<SubjectKey, { name: string; icon: string; area: string; color: string; core: boolean }> = {
  ESP: { name: 'Español', icon: 'book-open', area: 'Lenguaje', color: 'ROSE', core: true },
  MAT: { name: 'Matemáticas', icon: 'calculator', area: 'Matemáticas', color: 'INDIGO', core: true },
  CN: { name: 'Ciencias Naturales', icon: 'leaf', area: 'Ciencias', color: 'GREEN', core: true },
  CS: { name: 'Ciencias Sociales', icon: 'globe', area: 'Sociales', color: 'AMBER', core: true },
  ING: { name: 'Inglés', icon: 'languages', area: 'Lenguaje', color: 'VIOLET', core: true },
  EF: { name: 'Educación Física', icon: 'dumbbell', area: 'Formación integral', color: 'TEAL', core: false },
  ART: { name: 'Expresiones Artísticas', icon: 'palette', area: 'Formación integral', color: 'FUCHSIA', core: false },
  CIE: { name: 'Ciencias', icon: 'flask-conical', area: 'Ciencias', color: 'GREEN', core: true },
  SOC: { name: 'Ciencias Sociales y Cívica', icon: 'globe', area: 'Sociales', color: 'AMBER', core: true },
  TEC: { name: 'Tecnología', icon: 'monitor', area: 'Formación integral', color: 'SLATE', core: false },
};

/** Weekly class slots per subject: Primaria fills 5 slots a day, Premedia 6. */
export const WEEKLY_LOAD: Record<'PRI' | 'PRE', Partial<Record<SubjectKey, number>>> = {
  PRI: { ESP: 5, MAT: 5, CN: 4, CS: 3, ING: 4, EF: 2, ART: 2 },
  PRE: { ESP: 5, MAT: 5, CIE: 5, SOC: 4, ING: 5, EF: 2, TEC: 4 },
};

/** Shared slot grid (recess 09:15–09:35). Primaria uses the first 5. */
export const SLOTS = [
  { start: '07:00', end: '07:45' },
  { start: '07:45', end: '08:30' },
  { start: '08:30', end: '09:15' },
  { start: '09:35', end: '10:20' },
  { start: '10:20', end: '11:05' },
  { start: '11:05', end: '11:50' },
];

export const GRADE_METRIC = { name: 'Escala 1.0 – 5.0', minimum: 1, maximum: 5, minimumApproval: 3, minimumExcellence: 4.5 };

/** Same names and weights as `seed-default-course-buckets.ts`. */
export const BUCKETS = [
  { key: 'DIARIO', name: 'Notas diarias', weight: 33.34 },
  { key: 'APRECIACION', name: 'Apreciacion', weight: 33.33 },
  { key: 'EXAMEN', name: 'Examen final', weight: 33.33 },
] as const;

export const HABIT_METRICS = [
  { name: 'Puntualidad', description: 'Llega a tiempo y cumple los horarios.' },
  { name: 'Responsabilidad', description: 'Entrega sus tareas y trae sus materiales.' },
  { name: 'Respeto', description: 'Trata con respeto a compañeros y docentes.' },
  { name: 'Orden y aseo', description: 'Cuida su presentación personal y su espacio.' },
  { name: 'Trabajo en equipo', description: 'Colabora y participa en actividades grupales.' },
];

// ── People you log in as ───────────────────────────────────────────────────────────────────
// Emails are `<local>@<DEMO_EMAIL_DOMAIN>`. Every demo user shares DEMO_PASSWORD.

export const STAFF = {
  admin: { local: 'directora', firstName: 'Mariela', lastName: 'Castillo', role: 'ORG_ADMIN', title: 'Directora' },
  secretary: { local: 'secretaria', firstName: 'Yaritza', lastName: 'Pérez', role: 'STAFF', title: 'Secretaría académica' },
} as const;

/**
 * Teachers. `homeroom` is the level they lead; `teaches` lists [subject, levels]. Persona teachers
 * carry a `local` (login) and a `story`.
 */
export const TEACHERS: Array<{
  key: string;
  firstName: string;
  fatherName: string;
  motherName: string;
  gender: 'FEMALE' | 'MALE';
  homeroom?: number;
  teaches: Array<[SubjectKey, number[]]>;
  local?: string;
  story?: string;
}> = [
  { key: 't1', firstName: 'Gisela', fatherName: 'Arosemena', motherName: 'Vega', gender: 'FEMALE', homeroom: 1, teaches: [['ESP', [1]], ['MAT', [1]], ['CN', [1]], ['CS', [1]]] },
  { key: 't2', firstName: 'Rosa', fatherName: 'Delgado', motherName: 'Pinto', gender: 'FEMALE', homeroom: 2, teaches: [['ESP', [2]], ['MAT', [2]], ['CN', [2]], ['CS', [2]]] },
  { key: 't3', firstName: 'Anabel', fatherName: 'Quintero', motherName: 'Ríos', gender: 'FEMALE', homeroom: 3, teaches: [['ESP', [3]], ['MAT', [3]], ['CN', [3]], ['CS', [3]]] },
  {
    key: 'itzel',
    firstName: 'Itzel',
    fatherName: 'Rodríguez',
    motherName: 'Barría',
    gender: 'FEMALE',
    homeroom: 4,
    teaches: [['ESP', [4]], ['MAT', [4]], ['CN', [4]], ['CS', [4]]],
    local: 'itzel.rodriguez',
    story: 'Maestra consejera de 4° A en Primaria: asistencia diaria, canal con acudientes y mensajes con familias.',
  },
  { key: 't5', firstName: 'Omar', fatherName: 'Saldaña', motherName: 'Cedeño', gender: 'MALE', homeroom: 5, teaches: [['ESP', [5]], ['MAT', [5]], ['CN', [5]], ['CS', [5]]] },
  { key: 't6', firstName: 'Yamileth', fatherName: 'Caballero', motherName: 'Moreno', gender: 'FEMALE', homeroom: 6, teaches: [['ESP', [6]], ['MAT', [6]], ['CN', [6]], ['CS', [6]]] },
  { key: 'ing-pri', firstName: 'Katherine', fatherName: 'Brown', motherName: 'Lee', gender: 'FEMALE', teaches: [['ING', [1, 2, 3, 4, 5, 6]]] },
  { key: 'ef', firstName: 'Abdiel', fatherName: 'Montenegro', motherName: 'Ruiz', gender: 'MALE', teaches: [['EF', [1, 2, 3, 4, 5, 6, 7, 8, 9]]] },
  { key: 'art', firstName: 'Lourdes', fatherName: 'Espino', motherName: 'Tejada', gender: 'FEMALE', teaches: [['ART', [1, 2, 3, 4, 5, 6]]] },
  { key: 'esp-pre', firstName: 'Fernando', fatherName: 'Núñez', motherName: 'Araúz', gender: 'MALE', teaches: [['ESP', [7, 8, 9]]] },
  {
    key: 'ricardo',
    firstName: 'Ricardo',
    fatherName: 'Sánchez',
    motherName: 'Guerra',
    gender: 'MALE',
    homeroom: 9,
    teaches: [['MAT', [7, 8, 9]]],
    local: 'ricardo.sanchez',
    story: 'Profesor de Matemáticas de Premedia y consejero de 9° A: libro de calificaciones, entregas por revisar, canal del curso.',
  },
  { key: 'cie-pre', firstName: 'Daniela', fatherName: 'Pitti', motherName: 'Camargo', gender: 'FEMALE', homeroom: 8, teaches: [['CIE', [7, 8, 9]]] },
  { key: 'soc-pre', firstName: 'Héctor', fatherName: 'Villarreal', motherName: 'Samudio', gender: 'MALE', homeroom: 7, teaches: [['SOC', [7, 8, 9]]] },
  { key: 'ing-pre', firstName: 'Michelle', fatherName: 'Grant', motherName: 'Ortiz', gender: 'FEMALE', teaches: [['ING', [7, 8, 9]]] },
  { key: 'tec', firstName: 'Iván', fatherName: 'Lasso', motherName: 'Lam', gender: 'MALE', teaches: [['TEC', [7, 8, 9]]] },
];

/**
 * Families with a story. Every other family is generated. A child's `profile` shapes their grades
 * and attendance; the family's `payer` shapes the account statement.
 */
export type PayerProfile = 'punctual' | 'late' | 'stopsPaying' | 'prepays' | 'partial';
export type StudentProfile = 'honor' | 'mathRecovery' | 'absent' | 'average' | 'transfer';

export const STORY_FAMILIES: Array<{
  key: string;
  fatherName: string;
  motherName: string;
  payer: PayerProfile;
  siblingDiscount?: boolean;
  guardians: Array<{ firstName: string; fatherName: string; motherName: string; relationship: string; gender: 'FEMALE' | 'MALE'; local?: string; login: boolean }>;
  children: Array<{ firstName: string; middleName: string; gender: 'FEMALE' | 'MALE'; level: number; profile: StudentProfile; local?: string; joins?: string; story?: string }>;
  story: string;
}> = [
  {
    key: 'batista',
    fatherName: 'Batista',
    motherName: 'Herrera',
    payer: 'punctual',
    siblingDiscount: true,
    guardians: [
      { firstName: 'Carmen', fatherName: 'Herrera', motherName: 'Solís', relationship: 'Madre', gender: 'FEMALE', local: 'carmen.herrera', login: true },
      { firstName: 'Jorge', fatherName: 'Batista', motherName: 'Lam', relationship: 'Padre', gender: 'MALE', login: false },
    ],
    children: [
      { firstName: 'Valeria', middleName: 'Sofía', gender: 'FEMALE', level: 8, profile: 'honor', local: 'valeria.batista', story: 'Cuadro de honor en 8° A: tareas al día, quizzes y canales de sus cursos.' },
      { firstName: 'Mateo', middleName: 'Andrés', gender: 'MALE', level: 3, profile: 'average' },
    ],
    story: 'Madre de dos (3° y 8°): paga ambos en un solo pago con descuento de hermanos; Valeria es cuadro de honor.',
  },
  {
    key: 'ortega',
    fatherName: 'Ortega',
    motherName: 'Jaén',
    payer: 'stopsPaying',
    guardians: [
      { firstName: 'Luis', fatherName: 'Ortega', motherName: 'Pineda', relationship: 'Padre', gender: 'MALE', local: 'luis.ortega', login: true },
      { firstName: 'Ileana', fatherName: 'Jaén', motherName: 'Cortés', relationship: 'Madre', gender: 'FEMALE', login: true },
    ],
    children: [{ firstName: 'Diego', middleName: 'Alejandro', gender: 'MALE', level: 8, profile: 'mathRecovery', local: 'diego.ortega', story: 'Reprobó Matemáticas el I trimestre y fue subiendo: su progreso se ve en las notas por trimestre.' }],
    story: 'Padre de Diego (8°): reprobó Matemáticas el I trimestre y la recupera; la cuenta tiene mensualidades vencidas desde septiembre.',
  },
  {
    key: 'mora',
    fatherName: 'Mora',
    motherName: 'Castrellón',
    payer: 'late',
    guardians: [{ firstName: 'Yessica', fatherName: 'Castrellón', motherName: 'Díaz', relationship: 'Madre', gender: 'FEMALE', local: 'yessica.castrellon', login: true }],
    children: [{ firstName: 'Sebastián', middleName: 'José', gender: 'MALE', level: 4, profile: 'absent' }],
    story: 'Madre de Sebastián (4°): muchas ausencias; conversaciones con la maestra Itzel y pagos casi siempre tardíos.',
  },
  {
    key: 'diaz',
    fatherName: 'Díaz',
    motherName: 'Lezcano',
    payer: 'partial',
    guardians: [{ firstName: 'Roberto', fatherName: 'Díaz', motherName: 'Arias', relationship: 'Padre', gender: 'MALE', login: true }],
    children: [{ firstName: 'Camila', middleName: 'Isabel', gender: 'FEMALE', level: 5, profile: 'transfer', joins: '2026-08-03' }],
    story: 'Camila entró a 5° el 3 de agosto (traslado): sin notas del I trimestre; abonos parciales.',
  },
  {
    key: 'samaniego',
    fatherName: 'Samaniego',
    motherName: 'Wong',
    payer: 'prepays',
    guardians: [
      { firstName: 'Patricia', fatherName: 'Wong', motherName: 'Chen', relationship: 'Madre', gender: 'FEMALE', login: true },
      { firstName: 'Eduardo', fatherName: 'Samaniego', motherName: 'Ríos', relationship: 'Padre', gender: 'MALE', login: true },
    ],
    children: [
      { firstName: 'Lucía', middleName: 'Fernanda', gender: 'FEMALE', level: 1, profile: 'average' },
      { firstName: 'Tomás', middleName: 'Eduardo', gender: 'MALE', level: 6, profile: 'honor' },
    ],
    story: 'Pagaron el año completo en marzo y les quedó saldo a favor.',
  },
];

// ── Finance and store ──────────────────────────────────────────────────────────────────────

export const FEES = [
  { key: 'matricula', name: 'Matrícula 2026', kind: 'ENROLLMENT', amount: 250, schedule: 'ONE_TIME', dueMonth: 3, dueDay: 1, byDegree: { PRI: 250, PRE: 275 } },
  { key: 'seguro', name: 'Seguro escolar', kind: 'OTHER', amount: 25, schedule: 'ONE_TIME', dueMonth: 3, dueDay: 15 },
  { key: 'materiales', name: 'Cuota de materiales', kind: 'OTHER', amount: 120, schedule: 'ONE_TIME', dueMonth: 4, dueDay: 15 },
  { key: 'mensualidad', name: 'Mensualidad', kind: 'TUITION', amount: 185, schedule: 'MONTHLY', startMonth: 3, endMonth: 12, dueDay: 5, byDegree: { PRI: 185, PRE: 225 } },
] as const;

/** Second and later children get this off their tuition. */
export const SIBLING_DISCOUNT = 0.1;

export const STORE = [
  {
    category: 'Uniformes',
    products: [
      { name: 'Camisa de diario', price: 18, variants: ['6', '8', '10', '12', '14', 'S', 'M', 'L'] },
      { name: 'Falda / pantalón de diario', price: 22, variants: ['6', '8', '10', '12', '14', 'S', 'M', 'L'] },
      { name: 'Suéter con escudo', price: 28, variants: ['8', '10', '12', 'S', 'M', 'L'] },
      { name: 'Uniforme de educación física', price: 30, variants: ['6', '8', '10', '12', '14', 'S', 'M', 'L'] },
    ],
  },
  {
    category: 'Libros',
    products: [
      { name: 'Paquete de libros Primaria', price: 95, variants: [] },
      { name: 'Paquete de libros Premedia', price: 120, variants: [] },
      { name: 'Diccionario escolar', price: 15, variants: [] },
    ],
  },
  {
    category: 'Útiles y otros',
    products: [
      { name: 'Agenda escolar 2026', price: 8, variants: [] },
      { name: 'Botella con logo', price: 12, variants: [] },
      { name: 'Kit de laboratorio', price: 25, variants: [] },
    ],
  },
];

// ── Text the simulator writes ──────────────────────────────────────────────────────────────

/** Homework topics per subject, cycled through the year. */
export const TOPICS: Record<SubjectKey, string[]> = {
  ESP: ['Comprensión lectora', 'El sustantivo y el adjetivo', 'Uso de la tilde', 'El cuento panameño', 'Redacción de párrafos', 'Signos de puntuación', 'Sinónimos y antónimos', 'La carta formal', 'Análisis de un poema', 'Ortografía: b y v', 'El verbo y sus tiempos', 'Resumen de lectura', 'Leyendas de Panamá', 'Textos expositivos'],
  MAT: ['Fracciones equivalentes', 'Operaciones con decimales', 'Problemas de proporcionalidad', 'Ecuaciones de primer grado', 'Perímetro y área', 'Números enteros', 'Porcentajes', 'Ángulos y triángulos', 'Estadística: media y moda', 'Potencias y raíces', 'Expresiones algebraicas', 'Plano cartesiano', 'Volumen de prismas', 'Razones y proporciones'],
  CN: ['Los seres vivos', 'El cuerpo humano', 'Las plantas', 'El ciclo del agua', 'Los ecosistemas de Panamá', 'La materia y sus estados', 'El sistema solar', 'Cadenas alimenticias', 'Los animales vertebrados', 'Energía y sus formas', 'El suelo', 'Higiene y salud'],
  CS: ['Mi comunidad', 'Las provincias de Panamá', 'Símbolos patrios', 'El Canal de Panamá', 'Mapas y puntos cardinales', 'Pueblos originarios', 'Derechos y deberes del niño', 'Historia de mi ciudad', 'Relieve de Panamá', 'Fiestas patrias'],
  ING: ['Vocabulary: family', 'Present simple', 'Reading comprehension', 'Daily routines', 'Past simple', 'Describing places', 'Short story', 'Food and drinks', 'Writing an email', 'Comparatives', 'Listening practice', 'Future with going to'],
  EF: ['Circuito de coordinación', 'Fundamentos de fútbol', 'Atletismo: velocidad', 'Juegos predeportivos', 'Baloncesto: pase y drible', 'Voleibol básico', 'Danza folclórica'],
  ART: ['Dibujo con perspectiva', 'Mola panameña', 'Collage de reciclaje', 'Pintura con témperas', 'Máscaras de diablicos', 'Música: ritmos panameños', 'Modelado en plastilina'],
  CIE: ['La célula', 'Método científico', 'Reacciones químicas', 'Fuerza y movimiento', 'Sistema nervioso', 'Genética básica', 'Biodiversidad de Panamá', 'Tabla periódica', 'Energía y trabajo', 'Ecología y cambio climático', 'Sistema digestivo', 'Electricidad'],
  SOC: ['Geografía de Panamá', 'La Colonia', 'Separación de Colombia', 'Constitución y ciudadanía', 'Economía panameña', 'El Canal y su historia', 'Derechos humanos', 'Cultura y tradiciones', 'Organización del Estado', 'Población y migración'],
  TEC: ['Hojas de cálculo', 'Ciudadanía digital', 'Pensamiento computacional', 'Presentaciones efectivas', 'Seguridad en internet', 'Programación por bloques', 'Diseño de un producto', 'Robótica básica'],
};

export const ASSIGNMENT_KINDS = [
  { type: 'HOMEWORK', title: (topic: string, n: number) => `Tarea ${n}: ${topic}`, details: (topic: string) => `Resolver la guía de ${topic.toLowerCase()} y entregarla en la fecha indicada.` },
  { type: 'PAPER', title: (topic: string) => `Investigación: ${topic}`, details: (topic: string) => `Investigar sobre ${topic.toLowerCase()} y presentar un informe de 2 páginas con fuentes.` },
  { type: 'PROJECT', title: (topic: string) => `Proyecto: ${topic}`, details: (topic: string) => `Proyecto en grupo sobre ${topic.toLowerCase()}. Se evalúa contenido, presentación y trabajo en equipo.` },
] as const;

export const APRECIACION_TITLES = ['Participación en clase', 'Revisión de cuaderno', 'Trabajo en clase', 'Exposición oral'];

/** A small question bank for online quizzes (single choice or true/false). */
export const QUIZ_BANK: Partial<Record<SubjectKey, Array<{ q: string; options: string[]; correct: number }>>> = {
  MAT: [
    { q: '¿Cuánto es 3/4 + 1/8?', options: ['7/8', '4/12', '1', '5/8'], correct: 0 },
    { q: 'Si 2x + 5 = 17, ¿cuánto vale x?', options: ['5', '6', '7', '11'], correct: 1 },
    { q: '¿Cuál es el 25 % de 80?', options: ['15', '20', '25', '40'], correct: 1 },
    { q: 'El área de un rectángulo de 6 × 4 es…', options: ['10', '20', '24', '48'], correct: 2 },
    { q: '(−3) × (−4) =', options: ['−12', '12', '−7', '7'], correct: 1 },
    { q: 'La suma de los ángulos internos de un triángulo es 180°.', options: ['Verdadero', 'Falso'], correct: 0 },
    { q: '√81 =', options: ['8', '9', '18', '27'], correct: 1 },
    { q: 'La moda de 2, 3, 3, 5, 7 es…', options: ['3', '4', '5', '2'], correct: 0 },
  ],
  CIE: [
    { q: '¿Cuál es la unidad básica de la vida?', options: ['El átomo', 'La célula', 'El tejido', 'El órgano'], correct: 1 },
    { q: 'El agua hierve a 100 °C a nivel del mar.', options: ['Verdadero', 'Falso'], correct: 0 },
    { q: '¿Qué organelo produce energía?', options: ['Núcleo', 'Mitocondria', 'Ribosoma', 'Vacuola'], correct: 1 },
    { q: 'El símbolo químico del oxígeno es…', options: ['Ox', 'O', 'Og', 'Oi'], correct: 1 },
    { q: 'La fotosíntesis ocurre en los cloroplastos.', options: ['Verdadero', 'Falso'], correct: 0 },
    { q: '¿Qué fuerza nos mantiene sobre la Tierra?', options: ['Magnetismo', 'Fricción', 'Gravedad', 'Inercia'], correct: 2 },
  ],
  ESP: [
    { q: '¿Cuál palabra es aguda?', options: ['Árbol', 'Canción', 'Lápiz', 'Música'], correct: 1 },
    { q: 'El sujeto es quien realiza la acción.', options: ['Verdadero', 'Falso'], correct: 0 },
    { q: 'Un sinónimo de "veloz" es…', options: ['Lento', 'Rápido', 'Pesado', 'Tranquilo'], correct: 1 },
    { q: '¿Qué signo abre una pregunta en español?', options: ['?', '¿', '¡', ';'], correct: 1 },
    { q: '"Corría" está en tiempo…', options: ['Presente', 'Futuro', 'Pretérito imperfecto', 'Condicional'], correct: 2 },
  ],
  ING: [
    { q: 'She ___ to school every day.', options: ['go', 'goes', 'going', 'gone'], correct: 1 },
    { q: 'The past of "eat" is…', options: ['eated', 'ate', 'eaten', 'eats'], correct: 1 },
    { q: '"Bigger" is a comparative adjective.', options: ['True', 'False'], correct: 0 },
    { q: 'I ___ going to travel tomorrow.', options: ['is', 'are', 'am', 'be'], correct: 2 },
    { q: 'Which one is a fruit?', options: ['Carrot', 'Apple', 'Bread', 'Rice'], correct: 1 },
  ],
};

/** School board announcements: [day, body, requiresConfirmation]. */
export const ANNOUNCEMENTS: Array<[string, string, boolean]> = [
  ['2026-02-25', '¡Bienvenidos al año escolar 2026! Las clases inician el lunes 2 de marzo a las 7:00 a. m. Les esperamos con uniforme completo.', true],
  ['2026-03-06', 'Recordamos que la matrícula y el seguro escolar vencen este mes. Pueden pagar por transferencia o Yappy y registrar el comprobante en Skooltrak.', false],
  ['2026-03-20', 'Reunión de padres de familia: jueves 26 de marzo, 5:30 p. m., en el gimnasio. Por favor confirmen asistencia.', true],
  ['2026-03-30', 'Semana Santa: no hay clases el viernes 3 de abril. Retomamos el lunes 6.', false],
  ['2026-04-27', 'El viernes 1 de mayo, Día del Trabajo, no hay clases.', false],
  ['2026-05-18', 'Semana de exámenes trimestrales del 18 al 29 de mayo. Revisen el calendario de cada grado.', true],
  ['2026-05-29', 'Receso escolar del 1 al 5 de junio. El II trimestre inicia el lunes 8 de junio.', false],
  ['2026-06-12', 'Los boletines del I trimestre ya están disponibles en Skooltrak. La entrega presencial será el viernes 19 de junio.', true],
  ['2026-07-10', 'Feria científica 2026: 14 de agosto. Los proyectos se coordinan con los docentes de Ciencias.', false],
  ['2026-08-03', 'Damos la bienvenida a las familias que se integran este trimestre. La secretaría está a su orden.', false],
  ['2026-08-14', '¡Gracias por acompañarnos en la feria científica! Felicitamos a todos los participantes.', false],
  ['2026-08-24', 'Exámenes del II trimestre del 24 de agosto al 4 de septiembre.', true],
  ['2026-09-04', 'Receso del 7 al 11 de septiembre. El III trimestre inicia el lunes 14.', false],
  ['2026-09-25', 'Los boletines del II trimestre están disponibles en Skooltrak.', true],
  ['2026-10-09', 'Inician los ensayos de la banda de música para los desfiles patrios. Horario: martes y jueves de 12:00 a 1:30 p. m.', false],
  ['2026-10-26', 'Fiestas patrias: no hay clases el 3, 4, 5 y 10 de noviembre. Los estudiantes de la banda reciben su horario de desfiles por el canal del grupo.', true],
  ['2026-11-16', 'Exámenes finales del III trimestre del 23 de noviembre al 4 de diciembre.', true],
  ['2026-11-27', 'Matrícula 2027 abierta: las familias que paguen antes del 15 de diciembre reciben 10 % de descuento.', false],
  ['2026-12-04', 'El martes 8 de diciembre, Día de las Madres, no hay clases. ¡Feliz día a todas las mamás!', false],
  ['2026-12-11', 'Último día de clases regulares. La semana del 14 al 18 es de balance y graduación de 9°.', false],
];

/** Class-group channel posts by the homeroom teacher. `{group}` is replaced. */
export const GROUP_POSTS: Array<{ body: string; confirm?: boolean; month?: number }> = [
  { body: 'Bienvenidos a {group}. Por aquí compartiré avisos del grupo. Cualquier consulta, pueden responder a este mensaje.', month: 3 },
  { body: 'Lista de útiles pendientes: cuaderno de 100 hojas, regla, tijeras y pegamento. Por favor envíenlos esta semana.', month: 3 },
  { body: 'Recordatorio: los martes y jueves es educación física, deben venir con uniforme deportivo.' },
  { body: 'La próxima semana tenemos prueba parcial. Repasen los temas en el cuaderno.' },
  { body: 'Gira educativa al Biomuseo el viernes. Por favor firmen y envíen el permiso con $10.', confirm: true },
  { body: 'Felicitaciones al grupo por su excelente participación en el acto cívico.' },
  { body: 'Recuerden revisar las notas publicadas en Skooltrak. Si tienen dudas, escríbanme.' },
  { body: 'Mañana tenemos convivio del grupo. Cada estudiante puede traer un snack para compartir.' },
  { body: 'Esta semana trabajamos el proyecto de la feria científica. Necesitan cartulina y marcadores.', month: 7 },
  { body: 'Los ensayos para el desfile del 4 de noviembre son el lunes y miércoles a la salida.', month: 10 },
  { body: 'Semana de exámenes: les comparto el calendario. Descansen bien y desayunen antes de venir.', confirm: true },
  { body: 'Por favor actualicen el número de contacto de emergencia en la secretaría.', confirm: true },
];

export const PARENT_THREAD_REPLIES = [
  'Gracias, maestra. Lo enviamos mañana.',
  'Entendido. ¿Se puede pagar el día de la gira?',
  'Gracias por el aviso.',
  'Mi hijo estuvo enfermo, ¿me puede enviar lo que vieron?',
  'Perfecto, quedo atenta.',
  '¿A qué hora termina la actividad?',
];

export const TEACHER_THREAD_REPLIES = ['Con gusto.', 'Sí, no hay problema.', 'Termina a las 12:30.', 'Se lo envío por aquí mismo.', 'Gracias a usted.'];

export const STUDENT_QUESTIONS = [
  '¿Profe, se puede entregar a mano?',
  '¿Cuántas páginas debe tener?',
  '¿El ejercicio 4 también va?',
  '¿Se puede hacer en parejas?',
  '¿Hay que poner portada?',
  '¿Entra lo de la clase del lunes?',
];

export const TEACHER_ANSWERS = ['Sí, siempre que se entienda la letra.', 'Mínimo dos páginas.', 'Sí, del 1 al 6.', 'No, es individual.', 'Sí, con nombre y grupo.', 'Sí, entra todo el tema.'];

/** Direct conversations between a guardian and a teacher. `P` parent, `T` teacher. */
export const DM_THREADS: Array<{ topic: string; starter: 'P' | 'T'; messages: Array<['P' | 'T', string]> }> = [
  {
    topic: 'absence',
    starter: 'P',
    messages: [
      ['P', 'Buenos días, profesor(a). {student} no asistió ayer porque amaneció con fiebre. Mañana envío la excusa.'],
      ['T', 'Buenos días. Gracias por avisar, que se mejore. Le comparto lo que trabajamos en clase.'],
      ['P', 'Muchas gracias.'],
    ],
  },
  {
    topic: 'homework',
    starter: 'P',
    messages: [
      ['P', 'Buenas tardes. {student} no entiende bien la tarea de esta semana. ¿Me puede orientar?'],
      ['T', 'Claro. Lo revisamos mañana en clase y le dejo un ejercicio de práctica.'],
    ],
  },
  {
    topic: 'meeting',
    starter: 'T',
    messages: [
      ['T', 'Buenas tardes. Me gustaría conversar sobre el desempeño de {student}. ¿Podría venir el jueves a las 12:30?'],
      ['P', 'Sí, ahí estaré. ¿Pasó algo?'],
      ['T', 'Nada grave, quiero coordinar cómo apoyarle con las tareas en casa.'],
      ['P', 'De acuerdo, gracias por la atención.'],
    ],
  },
  {
    topic: 'thanks',
    starter: 'P',
    messages: [
      ['P', 'Profesor(a), solo quería agradecerle. {student} está muy motivado(a) con su clase.'],
      ['T', '¡Qué gusto leer esto! Gracias por el apoyo en casa.'],
    ],
  },
  {
    topic: 'material',
    starter: 'T',
    messages: [
      ['T', 'Buenos días. {student} lleva varios días sin traer el libro de la materia. ¿Me ayuda a recordárselo?'],
      ['P', 'Disculpe, ya lo revisamos. Mañana lo lleva.'],
    ],
  },
];

/** Story conversations, keyed by family. */
export const STORY_THREADS = {
  ortegaMathT1: [
    ['T', 'Buenas tardes, Sr. Ortega. Diego va por debajo de 3.0 en Matemáticas este trimestre. Me gustaría proponerle un plan de refuerzo.'],
    ['P', 'Buenas tardes, profesor. Gracias por avisar. ¿Qué podemos hacer en casa?'],
    ['T', 'Le dejaré una guía semanal y puede quedarse los miércoles a reforzamiento de 12:30 a 1:15.'],
    ['P', 'Perfecto, desde esta semana se queda. Muchas gracias.'],
  ],
  ortegaMathT2: [
    ['T', 'Sr. Ortega, quería contarle que Diego ya está aprobando Matemáticas este trimestre. Se nota el esfuerzo en los reforzamientos.'],
    ['P', '¡Qué buena noticia! Gracias por la paciencia con él.'],
  ],
  ortegaMathT3: [
    ['P', 'Profesor, Diego dice que le fue bien en la prueba parcial. ¿Cómo lo ve para el cierre del año?'],
    ['T', 'Muy bien. Es su mejor trimestre del año. Si mantiene el ritmo en el examen final, cierra el año aprobado sin problema.'],
    ['P', 'Excelente, gracias.'],
  ],
  moraAbsencesT1: [
    ['T', 'Buenos días, Sra. Castrellón. Sebastián ha faltado varias veces este mes. ¿Está todo bien en casa?'],
    ['P', 'Buenos días, maestra. Ha estado con problemas de asma. Llevo las excusas médicas esta semana.'],
    ['T', 'Entiendo, gracias. Cuando falte, por favor avíseme y le envío lo que trabajamos.'],
  ],
  moraAbsencesT3: [
    ['T', 'Sra. Castrellón, Sebastián volvió a acumular ausencias en noviembre y tiene pendientes dos tareas. ¿Podemos reunirnos?'],
    ['P', 'Sí, maestra. ¿Le parece el lunes a la salida?'],
  ],
  /** Unanswered on purpose: shows up as "por responder" for the teacher. */
  batistaRecent: [['P', 'Buenas tardes, profesor. Valeria quiere saber si puede presentar el proyecto de la feria de matemáticas en enero. ¡Gracias!']],
} as const;

export const INBOX_CATEGORIES = ['Pagos y facturación', 'Secretaría académica', 'Certificados y documentos', 'Otros'];

/** School inbox (Personal de la escuela) cases. `P` parent, `S` staff. */
export const INBOX_THREADS: Array<{ category: string; subject: string; messages: Array<['P' | 'S', string]> }> = [
  { category: 'Pagos y facturación', subject: 'Comprobante de transferencia', messages: [['P', 'Buenos días, hice la transferencia de la mensualidad pero no la veo reflejada.'], ['S', 'Buenos días. Ya la registramos, ya debe aparecer en su estado de cuenta.'], ['P', 'Ya la veo, gracias.']] },
  { category: 'Pagos y facturación', subject: 'Factura fiscal', messages: [['P', '¿Me pueden emitir factura a nombre de mi empresa?'], ['S', 'Sí, envíenos el RUC y el nombre de la empresa por aquí.'], ['P', 'RUC 155-000-000 DV 00, Servicios Ficticios S.A.'], ['S', 'Listo, la factura se envió a su correo.']] },
  { category: 'Secretaría académica', subject: 'Cambio de número de contacto', messages: [['P', 'Necesito actualizar mi número de teléfono.'], ['S', 'Con gusto, ya quedó actualizado.']] },
  { category: 'Certificados y documentos', subject: 'Certificado de estudios', messages: [['P', 'Necesito un certificado de estudios para un trámite migratorio.'], ['S', 'Lo puede retirar en secretaría en 3 días hábiles. Tiene un costo de $5.'], ['P', 'Perfecto, gracias.']] },
  { category: 'Otros', subject: 'Objeto perdido', messages: [['P', 'Mi hija dejó su lonchera en el gimnasio el viernes.'], ['S', 'La tenemos en portería, puede retirarla a la salida.']] },
  { category: 'Secretaría académica', subject: 'Horario de exámenes', messages: [['P', '¿Dónde puedo ver el horario de exámenes?'], ['S', 'Está publicado en el canal de avisos del colegio y en el calendario de Skooltrak.']] },
  { category: 'Pagos y facturación', subject: 'Arreglo de pago', messages: [['P', 'Quisiera hacer un arreglo de pago por las mensualidades atrasadas.'], ['S', 'Claro, puede pasar por administración o le proponemos un plan por aquí.']] },
  { category: 'Certificados y documentos', subject: 'Paz y salvo', messages: [['P', '¿Cómo solicito el paz y salvo para la matrícula 2027?'], ['S', 'Se emite al estar al día con las mensualidades de 2026. Se lo enviamos por correo.']] },
  { category: 'Otros', subject: 'Transporte escolar', messages: [['P', '¿El colegio recomienda algún transporte para la zona de Condado del Rey?'], ['S', 'Le compartimos la lista de transportistas registrados en la secretaría.']] },
];
