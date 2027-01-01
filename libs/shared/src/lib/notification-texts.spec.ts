import { notificationContent, NotificationParams, notificationText, NOTIFICATION_TEXTS, NotificationType } from './notification-texts';

/** LOC-001-S06: the texts of the in-app notifications, in both languages. */

type Case = {
  [T in NotificationType]: { type: T; variant: string; params: NotificationParams[T]; es: [string, string]; en: [string, string] };
}[NotificationType];

const DUE = '2027-01-27T15:00:00.000Z';
const SCHEDULED = {
  title: 'Fracciones',
  course: 'Matemáticas 7',
  opensAt: '2027-01-10T13:00:00.000Z',
  closesAt: '2027-01-11T20:30:00.000Z',
  timeZone: 'America/Panama',
};

const OWN_TIMES = {
  title: 'Fracciones',
  course: 'Matemáticas 7',
  closesAt: '2027-01-11T20:30:00.000Z',
  timeZone: 'America/Panama',
};

const CASES: Case[] = [
  {
    type: 'QUIZ_SCHEDULED',
    variant: '',
    params: SCHEDULED,
    es: ['Nuevo quiz: «Fracciones»', 'Matemáticas 7. Abre dom, 10 ene, 8:00\u00a0a.\u00a0m. y cierra lun, 11 ene, 3:30\u00a0p.\u00a0m.'],
    en: ['New quiz: “Fracciones”', 'Matemáticas 7. Opens Sun, Jan 10, 8:00\u00a0AM and closes Mon, Jan 11, 3:30\u00a0PM.'],
  },
  {
    type: 'QUIZ_RESULTS',
    variant: '',
    params: { title: 'Fracciones', course: 'Matemáticas 7' },
    es: ['Resultados de «Fracciones»', 'Matemáticas 7. Tu docente publicó los resultados: ya puedes ver tu puntaje.'],
    en: ['Results for “Fracciones”', 'Matemáticas 7. Your teacher published the results. You can see your score now.'],
  },
  {
    type: 'QUIZ_MORE_TIME',
    variant: 'with a time limit',
    params: { ...OWN_TIMES, minutes: 30 },
    es: [
      'Más tiempo para «Fracciones»',
      'Matemáticas 7. Puedes entregarlo hasta lun, 11 ene, 3:30\u00a0p.\u00a0m. Tienes 30 minutos desde que comienzas.',
    ],
    en: [
      'More time for “Fracciones”',
      'Matemáticas 7. You can hand it in until Mon, Jan 11, 3:30\u00a0PM. You have 30 minutes once you start.',
    ],
  },
  {
    type: 'QUIZ_MORE_TIME',
    variant: 'without one',
    params: { ...OWN_TIMES, minutes: null },
    es: ['Más tiempo para «Fracciones»', 'Matemáticas 7. Puedes entregarlo hasta lun, 11 ene, 3:30\u00a0p.\u00a0m.'],
    en: ['More time for “Fracciones”', 'Matemáticas 7. You can hand it in until Mon, Jan 11, 3:30\u00a0PM.'],
  },
  {
    type: 'QUIZ_NEW_CHANCE',
    variant: 'of one minute',
    params: { ...OWN_TIMES, minutes: 1 },
    es: [
      'Otra oportunidad: «Fracciones»',
      'Matemáticas 7. Puedes presentarlo de nuevo hasta lun, 11 ene, 3:30\u00a0p.\u00a0m. Tienes 1 minuto desde que comienzas.',
    ],
    en: [
      'Another chance: “Fracciones”',
      'Matemáticas 7. You can take it again until Mon, Jan 11, 3:30\u00a0PM. You have 1 minute once you start.',
    ],
  },
  {
    type: 'JOIN_REQUEST',
    variant: 'administrator',
    params: { name: 'Ana Paz', email: 'ana@x.test', school: 'Colegio Norte', role: 'ORG_ADMIN' },
    es: ['Nueva solicitud de ingreso', 'Ana Paz (ana@x.test) solicita unirse a Colegio Norte como Administrador.'],
    en: ['New request to join', 'Ana Paz (ana@x.test) asks to join Colegio Norte as an administrator.'],
  },
  {
    type: 'JOIN_REQUEST',
    variant: 'teacher',
    params: { name: 'Ana Paz', email: 'ana@x.test', school: 'Colegio Norte', role: 'TEACHER' },
    es: ['Nueva solicitud de ingreso', 'Ana Paz (ana@x.test) solicita unirse a Colegio Norte como Docente.'],
    en: ['New request to join', 'Ana Paz (ana@x.test) asks to join Colegio Norte as a teacher.'],
  },
  {
    type: 'JOIN_REQUEST',
    variant: 'guardian without a name',
    params: { name: null, email: 'ana@x.test', school: 'Colegio Norte', role: 'PARENT' },
    es: ['Nueva solicitud de ingreso', 'Un usuario (ana@x.test) solicita unirse a Colegio Norte como Padre/Tutor.'],
    en: ['New request to join', 'A user (ana@x.test) asks to join Colegio Norte as a parent or guardian.'],
  },
  {
    type: 'JOIN_REQUEST',
    variant: 'custom role',
    params: { name: 'Ana Paz', email: 'ana@x.test', school: 'Colegio Norte', role: 'Enfermería' },
    es: ['Nueva solicitud de ingreso', 'Ana Paz (ana@x.test) solicita unirse a Colegio Norte como Enfermería.'],
    en: ['New request to join', 'Ana Paz (ana@x.test) asks to join Colegio Norte as Enfermería.'],
  },
  {
    type: 'REQUEST_REJECTED',
    variant: '',
    params: { school: 'Colegio Norte' },
    es: ['Solicitud rechazada', 'Tu solicitud para unirte a Colegio Norte ha sido rechazada.'],
    en: ['Request declined', 'Your request to join Colegio Norte was declined.'],
  },
  {
    type: 'REQUEST_APPROVED',
    variant: '',
    params: { school: 'Colegio Norte' },
    es: ['Solicitud aprobada', 'Tu solicitud para unirte a Colegio Norte ha sido aprobada. ¡Bienvenido!'],
    en: ['Request approved', 'Your request to join Colegio Norte was approved. Welcome!'],
  },
  {
    type: 'ACCOUNT_DELETION_REQUEST',
    variant: '',
    params: { name: 'Paula Ruiz', email: 'paula@x.test', dueAt: DUE },
    es: ['Solicitud de eliminación de cuenta', 'Paula Ruiz (paula@x.test) pidió eliminar su cuenta. Se eliminará el 27 de enero de 2027.'],
    en: ['Account deletion request', 'Paula Ruiz (paula@x.test) asked to delete their account. It will be deleted on January 27, 2027.'],
  },
  {
    type: 'UNPUBLISHED_GRADES_REMINDER',
    variant: 'several',
    params: { courses: [{ name: 'Math 7°A', count: 2 }, { name: 'Ciencias', count: 1 }] },
    es: [
      'Calificaciones sin publicar',
      'Tienes 3 calificación(es) sin publicar: Math 7°A (2), Ciencias (1). Publica para que los estudiantes las vean.',
    ],
    en: ['Unpublished grades', 'You have 3 unpublished grades: Math 7°A (2), Ciencias (1). Publish them so students can see them.'],
  },
  {
    type: 'UNPUBLISHED_GRADES_REMINDER',
    variant: 'one',
    params: { courses: [{ name: 'Ciencias', count: 1 }] },
    es: ['Calificaciones sin publicar', 'Tienes 1 calificación(es) sin publicar: Ciencias (1). Publica para que los estudiantes las vean.'],
    en: ['Unpublished grades', 'You have 1 unpublished grade: Ciencias (1). Publish it so students can see it.'],
  },
  {
    type: 'LOW_GRADE_HOMEROOM',
    variant: 'with a group',
    params: { student: 'Ana Paz', group: '7°A', score: 2, title: 'Prueba 1', course: 'Matemáticas', passMark: 3 },
    es: ['Nota bajo la nota mínima', 'Ana Paz (7°A) obtuvo 2.0 en «Prueba 1» de Matemáticas. Nota mínima: 3.0.'],
    en: ['Grade below the passing grade', 'Ana Paz (7°A) got 2.0 on “Prueba 1” in Matemáticas. Passing grade: 3.0.'],
  },
  {
    type: 'LOW_GRADE_HOMEROOM',
    variant: 'without a group',
    params: { student: 'Ana Paz', group: null, score: 2.46, title: 'Prueba 1', course: 'Matemáticas', passMark: 3 },
    es: ['Nota bajo la nota mínima', 'Ana Paz obtuvo 2.5 en «Prueba 1» de Matemáticas. Nota mínima: 3.0.'],
    en: ['Grade below the passing grade', 'Ana Paz got 2.5 on “Prueba 1” in Matemáticas. Passing grade: 3.0.'],
  },
  ...(
    [
      ['PERSONAL', 'los datos personales', 'personal details'],
      ['HOUSEHOLD', 'la dirección y el teléfono del hogar', 'home address and phone'],
      ['EMERGENCY_CONTACTS', 'los contactos de emergencia', 'emergency contacts'],
      ['HEALTH', 'la salud', 'health information'],
    ] as const
  ).map(
    ([section, es, en]): Case => ({
      type: 'CHANGE_REQUEST_RECEIVED',
      variant: section,
      params: { guardian: 'Paula Ruiz', child: 'Ana Paz', section },
      es: ['Nueva solicitud de cambio', `Paula Ruiz solicita cambiar ${es} de Ana Paz.`],
      en: ['New change request', `Paula Ruiz asks to change Ana Paz’s ${en}.`],
    }),
  ),
  {
    type: 'DIRECT_MESSAGE',
    variant: 'teacher about a child',
    params: { from: 'Tomás Docente', child: 'Ana Paz', snippet: '¿Hablamos?' },
    es: ['Mensaje de Tomás Docente', 'Sobre Ana Paz: ¿Hablamos?'],
    en: ['Message from Tomás Docente', 'About Ana Paz: ¿Hablamos?'],
  },
  {
    type: 'DIRECT_MESSAGE',
    variant: 'the school',
    params: { from: null, child: null, snippet: '¿Hablamos?' },
    es: ['Mensaje de la escuela', '¿Hablamos?'],
    en: ['Message from the school', '¿Hablamos?'],
  },
  {
    type: 'CHANNEL_CONFIRMATION',
    variant: '',
    params: { channel: 'Familias 7°A', snippet: 'Firmen el permiso.' },
    es: ['Confirma la lectura en «Familias 7°A»', 'Firmen el permiso.'],
    en: ['Confirm that you read “Familias 7°A”', 'Firmen el permiso.'],
  },
  {
    type: 'ATTENDANCE_RECORDED',
    variant: 'absent',
    params: { child: 'Ana Paz', status: 'ABSENT', subject: 'Matemáticas', date: '2026-12-03' },
    es: ['Ausencia registrada', 'Ana Paz ausente en Matemáticas el 3 de diciembre.'],
    en: ['Absence recorded', 'Ana Paz was absent from Matemáticas on December 3.'],
  },
  {
    type: 'ATTENDANCE_RECORDED',
    variant: 'late',
    params: { child: 'Ana Paz', status: 'LATE', subject: 'Matemáticas', date: '2026-12-03' },
    es: ['Tardanza registrada', 'Ana Paz llegó tarde en Matemáticas el 3 de diciembre.'],
    en: ['Late arrival recorded', 'Ana Paz arrived late to Matemáticas on December 3.'],
  },
  {
    type: 'GRADE_PUBLISHED',
    variant: '',
    params: { child: 'Ana Paz', score: 4, title: 'Ensayo', subject: 'Español' },
    es: ['Nueva calificación', 'Ana Paz obtuvo 4.0 en «Ensayo» de Español.'],
    en: ['New grade', 'Ana Paz got 4.0 on “Ensayo” in Español.'],
  },
  {
    type: 'PHOTO_PROPOSAL_REVIEWED',
    variant: 'approved',
    params: { name: 'Ana Paz', approved: true, reason: null },
    es: ['Foto aprobada', 'Aprobamos la foto de Ana Paz.'],
    en: ['Photo approved', 'We approved Ana Paz’s photo.'],
  },
  {
    type: 'PHOTO_PROPOSAL_REVIEWED',
    variant: 'rejected with a reason',
    params: { name: 'Ana Paz', approved: false, reason: 'Muy oscura' },
    es: ['Foto no aprobada', 'No pudimos usar la foto de Ana Paz. Motivo: Muy oscura'],
    en: ['Photo not approved', 'We couldn’t use Ana Paz’s photo. Reason: Muy oscura'],
  },
  {
    type: 'PHOTO_PROPOSAL_REVIEWED',
    variant: 'rejected without one',
    params: { name: 'Ana Paz', approved: false, reason: null },
    es: ['Foto no aprobada', 'No pudimos usar la foto de Ana Paz.'],
    en: ['Photo not approved', 'We couldn’t use Ana Paz’s photo.'],
  },
  {
    type: 'CHANGE_REQUEST_REVIEWED',
    variant: 'applied',
    params: { name: 'Ana Paz', approved: true, reason: null },
    es: ['Solicitud de cambio aplicada', 'Aplicamos tu solicitud de cambio para Ana Paz.'],
    en: ['Change request applied', 'We applied your change request for Ana Paz.'],
  },
  {
    type: 'CHANGE_REQUEST_REVIEWED',
    variant: 'declined with a reason',
    params: { name: 'Ana Paz', approved: false, reason: 'Falta un comprobante' },
    es: ['Solicitud de cambio rechazada', 'Rechazamos tu solicitud de cambio para Ana Paz: Falta un comprobante'],
    en: ['Change request declined', 'We declined your change request for Ana Paz: Falta un comprobante'],
  },
  {
    type: 'CHANGE_REQUEST_REVIEWED',
    variant: 'declined without one',
    params: { name: 'Ana Paz', approved: false, reason: null },
    es: ['Solicitud de cambio rechazada', 'Rechazamos tu solicitud de cambio para Ana Paz.'],
    en: ['Change request declined', 'We declined your change request for Ana Paz.'],
  },
  {
    type: 'STORE_ORDER_NEW',
    variant: 'several items',
    params: { store: 'Kiosco', order: 'T-0007', items: 3, total: { amount: 1250, currencyCode: 'USD' } },
    es: ['Pedido nuevo en Kiosco', 'T-0007 · 3 artículos · $1,250.00'],
    en: ['New order at Kiosco', 'T-0007 · 3 items · $1,250.00'],
  },
  {
    type: 'STORE_ORDER_NEW',
    variant: 'one item, unnamed store',
    params: { store: null, order: 'T-0007', items: 1, total: { amount: 12.5, currencyCode: null } },
    es: ['Pedido nuevo en la tienda', 'T-0007 · 1 artículo · $12.50'],
    en: ['New order at the store', 'T-0007 · 1 item · $12.50'],
  },
  {
    type: 'STORE_ORDER_CANCELLED_BY_BUYER',
    variant: '',
    params: { store: 'Kiosco', order: 'T-0007' },
    es: ['Pedido cancelado en Kiosco', 'La familia canceló el pedido T-0007.'],
    en: ['Order canceled at Kiosco', 'The family canceled order T-0007.'],
  },
  {
    type: 'STORE_ORDER_CANCELLED_BY_BUYER',
    variant: 'unnamed store',
    params: { store: null, order: 'T-0007' },
    es: ['Pedido cancelado en la tienda', 'La familia canceló el pedido T-0007.'],
    en: ['Order canceled at the store', 'The family canceled order T-0007.'],
  },
  {
    type: 'STORE_ORDER_READY',
    variant: 'classroom',
    params: { delivery: 'CLASSROOM', order: 'T-0007', child: 'Ana', group: '7°A' },
    es: ['Tu pedido T-0007 está listo', 'El pedido T-0007 de Ana va a su salón (7°A).'],
    en: ['Your order T-0007 is ready', 'Order T-0007 for Ana is going to their classroom (7°A).'],
  },
  {
    type: 'STORE_ORDER_READY',
    variant: 'classroom, no child or group',
    params: { delivery: 'CLASSROOM', order: 'T-0007', child: null, group: null },
    es: ['Tu pedido T-0007 está listo', 'El pedido T-0007 de tu hijo va a su salón.'],
    en: ['Your order T-0007 is ready', 'Order T-0007 for your child is going to their classroom.'],
  },
  {
    type: 'STORE_ORDER_READY',
    variant: 'pickup at a place',
    params: { delivery: 'PICKUP', order: 'T-0007', place: 'Caja 2 · 7 a 8', code: '4821' },
    es: ['Tu pedido T-0007 está listo', 'Retíralo en Caja 2 · 7 a 8. Código de retiro: 4821'],
    en: ['Your order T-0007 is ready', 'Pick it up at Caja 2 · 7 a 8. Pickup code: 4821'],
  },
  {
    type: 'STORE_ORDER_READY',
    variant: 'pickup at the store',
    params: { delivery: 'PICKUP', order: 'T-0007', place: null, code: '4821' },
    es: ['Tu pedido T-0007 está listo', 'Retíralo en la tienda. Código de retiro: 4821'],
    en: ['Your order T-0007 is ready', 'Pick it up at the store. Pickup code: 4821'],
  },
  {
    type: 'STORE_TICKETS_READY',
    variant: '',
    params: { products: ['Feria', 'Rifa'] },
    es: ['Tus entradas están listas', 'Tus entradas de Feria, Rifa están listas.'],
    en: ['Your tickets are ready', 'Your tickets for Feria, Rifa are ready.'],
  },
  ...(
    [
      [
        'credit',
        { kind: 'CREDIT', amount: 7.5, currencyCode: 'USD' },
        '$7.50 quedan como saldo a favor en la cuenta familiar.',
        '$7.50 stays as credit in the family account.',
      ],
      ['charge removed', { kind: 'CHARGE_REMOVED' }, 'Quitamos el cargo de la cuenta familiar.', 'We removed the charge from the family account.'],
      ['card', { kind: 'CARD', amount: 10, currencyCode: 'USD' }, 'Devolvemos $10.00 a la tarjeta.', 'We’re refunding $10.00 to the card.'],
      ['no charge', { kind: 'NONE' }, 'No se hizo ningún cobro.', 'No charge was made.'],
    ] as const
  ).map(
    ([variant, refund, es, en]): Case => ({
      type: 'STORE_TICKETS_VOIDED',
      variant,
      params: { order: 'T-0007', products: ['Feria'], reason: 'Se suspendió', refund },
      es: ['Entradas anuladas · Pedido T-0007', `Feria. Motivo: Se suspendió. Estos códigos ya no son válidos. ${es}`],
      en: ['Tickets voided · Order T-0007', `Feria. Reason: Se suspendió. These codes are no longer valid. ${en}`],
    }),
  ),
  {
    type: 'STORE_ORDER_CANCELLED',
    variant: '',
    params: { order: 'T-0007', reason: 'Sin inventario' },
    es: ['Pedido T-0007 cancelado', 'Motivo: Sin inventario. El inventario volvió a la tienda.'],
    en: ['Order T-0007 canceled', 'Reason: Sin inventario. The items went back to the store.'],
  },
  {
    type: 'STORE_REOPENED',
    variant: '',
    params: { store: 'Kiosco' },
    es: ['La tienda Kiosco ya abrió', 'Ya puedes hacer tu pedido.'],
    en: ['Kiosco is open again', 'You can place your order now.'],
  },
];

const stored = { title: 'Guardado', message: 'Texto guardado' };

describe('notification texts (LOC-001-S06)', () => {
  it('@BR-LOC-001.9 covers every type, each with both languages', () => {
    const types = Object.keys(NOTIFICATION_TEXTS);
    expect(types).toHaveLength(24);
    expect([...new Set(CASES.map((c) => c.type))].sort()).toEqual([...types].sort());
    for (const type of types as NotificationType[]) {
      expect([type, typeof NOTIFICATION_TEXTS[type].es, typeof NOTIFICATION_TEXTS[type].en]).toEqual([type, 'function', 'function']);
    }
  });

  it.each(CASES)('$type $variant', ({ type, params, es, en }) => {
    const content = notificationContent(type, params as never);
    expect(content).toEqual({ type, title: es[0], message: es[1], params });
    // As the database gives the values back.
    const row = { ...content, params: JSON.parse(JSON.stringify(content.params)) };
    expect(notificationText(row, 'es')).toEqual({ title: es[0], message: es[1] });
    expect(notificationText(row, 'en')).toEqual({ title: en[0], message: en[1] });
  });

  it('@BR-LOC-001.7 writes money with the school’s currency, grouped', () => {
    const { message } = notificationContent('STORE_ORDER_NEW', {
      store: 'Kiosco',
      order: 'T-0001',
      items: 1,
      total: { amount: 1250, currencyCode: 'PAB' },
    });
    expect(message.replace(/\s/g, ' ')).toBe('T-0001 · 1 artículo · B/. 1,250.00');
  });

  it('@BR-LOC-001.8 copies what people typed, whatever it looks like', () => {
    const typed = '<b>{{ name }}</b> ${x} «la escuela» $& %s';
    const row = notificationContent('DIRECT_MESSAGE', { from: typed, child: typed, snippet: typed });
    expect(notificationText(row, 'en')).toEqual({ title: `Message from ${typed}`, message: `About ${typed}: ${typed}` });
  });

  describe('the saved text stands', () => {
    const grade = { child: 'Ana', score: 4, title: 'Ensayo', subject: 'Español' };
    const read = (type: string, params: unknown) => notificationText({ type, ...stored, params }, 'en');

    it('@BR-LOC-001.9 for a row made before, without values', () => {
      expect(read('GRADE_PUBLISHED', null)).toEqual(stored);
      expect(read('GRADE_PUBLISHED', undefined)).toEqual(stored);
    });

    it('for an unknown type', () => {
      expect(read('SOMETHING_ELSE', grade)).toEqual(stored);
      expect(read('toString', grade)).toEqual(stored);
    });

    it.each([
      ['a text', 'GRADE_PUBLISHED', 'Ana'],
      ['a list', 'GRADE_PUBLISHED', [grade]],
      ['a missing value', 'GRADE_PUBLISHED', { ...grade, title: undefined }],
      ['a number as text', 'GRADE_PUBLISHED', { ...grade, score: '4' }],
      ['no number', 'GRADE_PUBLISHED', { ...grade, score: null }],
      ['no date', 'ATTENDANCE_RECORDED', { child: 'Ana', status: 'ABSENT', subject: 'x', date: 'ayer' }],
      ['an unknown status', 'ATTENDANCE_RECORDED', { child: 'Ana', status: 'EXCUSED', subject: 'x', date: '2026-12-03' }],
      ['a bad instant', 'ACCOUNT_DELETION_REQUEST', { name: 'a', email: 'b', dueAt: 5 }],
      ['an unknown section', 'CHANGE_REQUEST_RECEIVED', { guardian: 'a', child: 'b', section: 'constructor' }],
      ['a damaged course list', 'UNPUBLISHED_GRADES_REMINDER', { courses: [{ name: 'x' }] }],
      ['a damaged product list', 'STORE_TICKETS_READY', { products: 'Feria' }],
      ['an amount without money', 'STORE_ORDER_NEW', { store: null, order: 'T-1', items: 1, total: 10 }],
      ['a currency that doesn’t exist', 'STORE_ORDER_NEW', { store: null, order: 'T-1', items: 1, total: { amount: 1, currencyCode: 'no' } }],
      ['an unknown refund', 'STORE_TICKETS_VOIDED', { order: 'T-1', products: [], reason: '', refund: { kind: 'CASH' } }],
      ['a refund without its amount', 'STORE_TICKETS_VOIDED', { order: 'T-1', products: [], reason: '', refund: { kind: 'CARD' } }],
      ['a bad opening', 'QUIZ_SCHEDULED', { ...SCHEDULED, opensAt: 'mañana' }],
      ['no closing', 'QUIZ_SCHEDULED', { ...SCHEDULED, closesAt: undefined }],
      ['a time zone that doesn’t exist', 'QUIZ_SCHEDULED', { ...SCHEDULED, timeZone: 'Mars/Base' }],
      ['an empty time zone', 'QUIZ_SCHEDULED', { ...SCHEDULED, timeZone: '' }],
      ['no course', 'QUIZ_RESULTS', { title: 'Fracciones' }],
      ['minutes that aren’t a number', 'QUIZ_MORE_TIME', { ...OWN_TIMES, minutes: '10' }],
      ['no closing of their own', 'QUIZ_NEW_CHANCE', { ...OWN_TIMES, closesAt: undefined, minutes: null }],
      ['an unknown delivery', 'STORE_ORDER_READY', { order: 'T-1', delivery: 'DRONE' }],
    ])('for %s', (_, type, params) => {
      expect(read(type, params)).toEqual(stored);
    });
  });
});
