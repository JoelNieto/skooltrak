/**
 * LOC-001-S06, BR-LOC-001.9: the texts of the in-app notifications. A notification saves its values
 * (`params`) next to the Spanish text built from them, and is read in the reader's language. Keys stand for
 * words, so each language says them; what a person or a school typed goes in as it is (BR .8).
 */
import { FormatLanguage, formatsFor, LanguageFormats } from './formats';

type Money = { amount: number; currencyCode: string | null };

/** How a cancelled ticket order's money comes back. */
export type NotificationRefund =
  | ({ kind: 'CREDIT' | 'CARD' } & Money)
  | { kind: 'CHARGE_REMOVED' | 'NONE' };

export type NotificationSection = 'PERSONAL' | 'HOUSEHOLD' | 'EMERGENCY_CONTACTS' | 'HEALTH';

/** The values of each type's text. `null` stands for a fallback word ("la escuela", "tu hijo"…). */
export type NotificationParams = {
  JOIN_REQUEST: { name: string | null; email: string | null; school: string; role: string };
  REQUEST_REJECTED: { school: string };
  REQUEST_APPROVED: { school: string };
  ACCOUNT_DELETION_REQUEST: { name: string; email: string; dueAt: string };
  UNPUBLISHED_GRADES_REMINDER: { courses: { name: string; count: number }[] };
  LOW_GRADE_HOMEROOM: { student: string; group: string | null; score: number; title: string; course: string; passMark: number };
  CHANGE_REQUEST_RECEIVED: { guardian: string; child: string; section: NotificationSection };
  DIRECT_MESSAGE: { from: string | null; child: string | null; snippet: string };
  CHANNEL_CONFIRMATION: { channel: string; snippet: string };
  /** `date` is the class's calendar day, `YYYY-MM-DD`. */
  ATTENDANCE_RECORDED: { child: string; status: 'ABSENT' | 'LATE'; subject: string; date: string };
  GRADE_PUBLISHED: { child: string; score: number; title: string; subject: string };
  PHOTO_PROPOSAL_REVIEWED: { name: string; approved: boolean; reason: string | null };
  CHANGE_REQUEST_REVIEWED: { name: string; approved: boolean; reason: string | null };
  STORE_ORDER_NEW: { store: string | null; order: string; items: number; total: Money };
  STORE_ORDER_CANCELLED_BY_BUYER: { store: string | null; order: string };
  STORE_ORDER_READY:
    | { delivery: 'CLASSROOM'; order: string; child: string | null; group: string | null }
    | { delivery: 'PICKUP'; order: string; place: string | null; code: string };
  STORE_TICKETS_READY: { products: string[] };
  STORE_TICKETS_VOIDED: { order: string; products: string[]; reason: string; refund: NotificationRefund };
  STORE_ORDER_CANCELLED: { order: string; reason: string };
  STORE_REOPENED: { store: string };
  /** `opensAt` and `closesAt` are instants, read on the school's clock (`timeZone`). */
  QUIZ_SCHEDULED: { title: string; course: string; opensAt: string; closesAt: string; timeZone: string };
  QUIZ_RESULTS: { title: string; course: string };
  /** A student's own closing and time limit (`minutes`, null without one). Never the reason. */
  QUIZ_MORE_TIME: QuizOwnTimes;
  QUIZ_NEW_CHANCE: QuizOwnTimes;
};

type QuizOwnTimes = { title: string; course: string; closesAt: string; minutes: number | null; timeZone: string };

export type NotificationType = keyof NotificationParams;

export type NotificationText = { title: string; message: string };

type Compose<P> = (params: P, formats: LanguageFormats) => NotificationText;

type Entry<P> = {
  /** Whether saved values can still be written; otherwise the saved text is shown. */
  valid: (saved: Record<string, unknown>) => boolean;
  es: Compose<P>;
  en: Compose<P>;
};

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const text = (v: unknown) => typeof v === 'string';
const textOrNull = (v: unknown) => v === null || typeof v === 'string';
const num = (v: unknown) => Number.isFinite(v);
const texts = (v: unknown) => Array.isArray(v) && v.every(text);
const oneOf = (v: unknown, keys: string[]) => keys.includes(v as string);
const instant = (v: unknown) => typeof v === 'string' && !Number.isNaN(Date.parse(v));
const zone = (v: unknown) => {
  if (typeof v !== 'string' || !v) return false;
  try {
    new Intl.DateTimeFormat('en', { timeZone: v });
    return true;
  } catch {
    return false;
  }
};
/** A time such as "8:00 a. m." already ends the sentence. */
const ended = (sentence: string) => (sentence.endsWith('.') ? sentence : `${sentence}.`);
const quizOwnTimes = (p: Record<string, unknown>) =>
  text(p['title']) &&
  text(p['course']) &&
  instant(p['closesAt']) &&
  (p['minutes'] === null || num(p['minutes'])) &&
  zone(p['timeZone']);

/** "{course}. {until} {when}." and, with a time limit, how long there is from the start. */
function quizUntilEs(p: QuizOwnTimes, verb: string, f: LanguageFormats): string {
  const until = ended(`${p.course}. Puedes ${verb} hasta ${f.weekdayDateTime(p.closesAt, { timeZone: p.timeZone })}`);
  if (p.minutes === null) return until;
  return `${until} Tienes ${p.minutes} ${plural(p.minutes, 'minuto', 'minutos')} desde que comienzas.`;
}

function quizUntilEn(p: QuizOwnTimes, verb: string, f: LanguageFormats): string {
  const until = ended(`${p.course}. You can ${verb} until ${f.weekdayDateTime(p.closesAt, { timeZone: p.timeZone })}`);
  if (p.minutes === null) return until;
  return `${until} You have ${p.minutes} ${plural(p.minutes, 'minute', 'minutes')} once you start.`;
}

const money = (v: Record<string, unknown>) => num(v['amount']) && textOrNull(v['currencyCode']);

/** Grades keep their point and one decimal in both languages. */
const grade = (n: number) => n.toFixed(1);
/** As the homeroom alert rounds. */
const rounded = (n: number) => grade(Math.round(n * 10) / 10);
const suffix = (value: string | null, wrap: (v: string) => string) => (value ? wrap(value) : '');
const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

const ROLE_ES: Record<string, string> = { ORG_ADMIN: 'Administrador', TEACHER: 'Docente', PARENT: 'Padre/Tutor' };
const ROLE_EN: Record<string, string> = { ORG_ADMIN: 'an administrator', TEACHER: 'a teacher', PARENT: 'a parent or guardian' };

const SECTION_ES: Record<NotificationSection, string> = {
  PERSONAL: 'los datos personales',
  HOUSEHOLD: 'la dirección y el teléfono del hogar',
  EMERGENCY_CONTACTS: 'los contactos de emergencia',
  HEALTH: 'la salud',
};
const SECTION_EN: Record<NotificationSection, string> = {
  PERSONAL: 'personal details',
  HOUSEHOLD: 'home address and phone',
  EMERGENCY_CONTACTS: 'emergency contacts',
  HEALTH: 'health information',
};

const courseList = (courses: { name: string; count: number }[]) => courses.map((c) => `${c.name} (${c.count})`).join(', ');
const courseTotal = (courses: { count: number }[]) => courses.reduce((sum, c) => sum + c.count, 0);

function refundEs(refund: NotificationRefund, f: LanguageFormats): string {
  switch (refund.kind) {
    case 'CREDIT':
      return `${f.money(refund.amount, refund.currencyCode)} quedan como saldo a favor en la cuenta familiar.`;
    case 'CARD':
      return `Devolvemos ${f.money(refund.amount, refund.currencyCode)} a la tarjeta.`;
    case 'CHARGE_REMOVED':
      return 'Quitamos el cargo de la cuenta familiar.';
    default:
      return 'No se hizo ningún cobro.';
  }
}

function refundEn(refund: NotificationRefund, f: LanguageFormats): string {
  switch (refund.kind) {
    case 'CREDIT':
      return `${f.money(refund.amount, refund.currencyCode)} stays as credit in the family account.`;
    case 'CARD':
      return `We’re refunding ${f.money(refund.amount, refund.currencyCode)} to the card.`;
    case 'CHARGE_REMOVED':
      return 'We removed the charge from the family account.';
    default:
      return 'No charge was made.';
  }
}

/** The refund sentence of a voided ticket order; the email says the same one. */
export function refundText(refund: NotificationRefund, language: FormatLanguage): string {
  return (language === 'en' ? refundEn : refundEs)(refund, formatsFor(language));
}

function validRefund(v: unknown): boolean {
  if (!isRecord(v)) return false;
  if (oneOf(v['kind'], ['CHARGE_REMOVED', 'NONE'])) return true;
  return oneOf(v['kind'], ['CREDIT', 'CARD']) && money(v);
}

/** Every type, each with both languages (a missing one doesn't compile). */
export const NOTIFICATION_TEXTS: { [T in NotificationType]: Entry<NotificationParams[T]> } = {
  JOIN_REQUEST: {
    valid: (p) => textOrNull(p['name']) && textOrNull(p['email']) && text(p['school']) && text(p['role']),
    es: (p) => ({
      title: 'Nueva solicitud de ingreso',
      message: `${p.name ?? 'Un usuario'}${suffix(p.email, (e) => ` (${e})`)} solicita unirse a ${p.school} como ${ROLE_ES[p.role] ?? p.role}.`,
    }),
    en: (p) => ({
      title: 'New request to join',
      message: `${p.name ?? 'A user'}${suffix(p.email, (e) => ` (${e})`)} asks to join ${p.school} as ${ROLE_EN[p.role] ?? p.role}.`,
    }),
  },
  REQUEST_REJECTED: {
    valid: (p) => text(p['school']),
    es: (p) => ({ title: 'Solicitud rechazada', message: `Tu solicitud para unirte a ${p.school} ha sido rechazada.` }),
    en: (p) => ({ title: 'Request declined', message: `Your request to join ${p.school} was declined.` }),
  },
  REQUEST_APPROVED: {
    valid: (p) => text(p['school']),
    es: (p) => ({ title: 'Solicitud aprobada', message: `Tu solicitud para unirte a ${p.school} ha sido aprobada. ¡Bienvenido!` }),
    en: (p) => ({ title: 'Request approved', message: `Your request to join ${p.school} was approved. Welcome!` }),
  },
  ACCOUNT_DELETION_REQUEST: {
    valid: (p) => text(p['name']) && text(p['email']) && instant(p['dueAt']),
    es: (p, f) => ({
      title: 'Solicitud de eliminación de cuenta',
      message: `${p.name} (${p.email}) pidió eliminar su cuenta. Se eliminará el ${f.longDate(p.dueAt, { timeZone: 'America/Panama' })}.`,
    }),
    en: (p, f) => ({
      title: 'Account deletion request',
      message: `${p.name} (${p.email}) asked to delete their account. It will be deleted on ${f.longDate(p.dueAt, { timeZone: 'America/Panama' })}.`,
    }),
  },
  UNPUBLISHED_GRADES_REMINDER: {
    valid: ({ courses }) => Array.isArray(courses) && courses.every((c) => isRecord(c) && text(c['name']) && num(c['count'])),
    es: (p) => ({
      title: 'Calificaciones sin publicar',
      message: `Tienes ${courseTotal(p.courses)} calificación(es) sin publicar: ${courseList(p.courses)}. Publica para que los estudiantes las vean.`,
    }),
    en: (p) => {
      const total = courseTotal(p.courses);
      return {
        title: 'Unpublished grades',
        message: `You have ${total} unpublished ${plural(total, 'grade', 'grades')}: ${courseList(p.courses)}. Publish ${plural(total, 'it', 'them')} so students can see ${plural(total, 'it', 'them')}.`,
      };
    },
  },
  LOW_GRADE_HOMEROOM: {
    valid: (p) =>
      text(p['student']) && textOrNull(p['group']) && num(p['score']) && text(p['title']) && text(p['course']) && num(p['passMark']),
    es: (p) => ({
      title: 'Nota bajo la nota mínima',
      message: `${p.student}${suffix(p.group, (g) => ` (${g})`)} obtuvo ${rounded(p.score)} en «${p.title}» de ${p.course}. Nota mínima: ${rounded(p.passMark)}.`,
    }),
    en: (p) => ({
      title: 'Grade below the passing grade',
      message: `${p.student}${suffix(p.group, (g) => ` (${g})`)} got ${rounded(p.score)} on “${p.title}” in ${p.course}. Passing grade: ${rounded(p.passMark)}.`,
    }),
  },
  CHANGE_REQUEST_RECEIVED: {
    valid: (p) => text(p['guardian']) && text(p['child']) && oneOf(p['section'], Object.keys(SECTION_ES)),
    es: (p) => ({ title: 'Nueva solicitud de cambio', message: `${p.guardian} solicita cambiar ${SECTION_ES[p.section]} de ${p.child}.` }),
    en: (p) => ({ title: 'New change request', message: `${p.guardian} asks to change ${p.child}’s ${SECTION_EN[p.section]}.` }),
  },
  DIRECT_MESSAGE: {
    valid: (p) => textOrNull(p['from']) && textOrNull(p['child']) && text(p['snippet']),
    es: (p) => ({ title: `Mensaje de ${p.from ?? 'la escuela'}`, message: `${suffix(p.child, (c) => `Sobre ${c}: `)}${p.snippet}` }),
    en: (p) => ({ title: `Message from ${p.from ?? 'the school'}`, message: `${suffix(p.child, (c) => `About ${c}: `)}${p.snippet}` }),
  },
  CHANNEL_CONFIRMATION: {
    valid: (p) => text(p['channel']) && text(p['snippet']),
    es: (p) => ({ title: `Confirma la lectura en «${p.channel}»`, message: p.snippet }),
    en: (p) => ({ title: `Confirm that you read “${p.channel}”`, message: p.snippet }),
  },
  ATTENDANCE_RECORDED: {
    valid: (p) => text(p['child']) && oneOf(p['status'], ['ABSENT', 'LATE']) && text(p['subject']) && instant(p['date']),
    es: (p, f) => ({
      title: p.status === 'ABSENT' ? 'Ausencia registrada' : 'Tardanza registrada',
      message: `${p.child} ${p.status === 'ABSENT' ? 'ausente' : 'llegó tarde'} en ${p.subject} el ${f.longDayMonth(p.date)}.`,
    }),
    en: (p, f) => ({
      title: p.status === 'ABSENT' ? 'Absence recorded' : 'Late arrival recorded',
      message: `${p.child} ${p.status === 'ABSENT' ? 'was absent from' : 'arrived late to'} ${p.subject} on ${f.longDayMonth(p.date)}.`,
    }),
  },
  GRADE_PUBLISHED: {
    valid: (p) => text(p['child']) && num(p['score']) && text(p['title']) && text(p['subject']),
    es: (p) => ({ title: 'Nueva calificación', message: `${p.child} obtuvo ${grade(p.score)} en «${p.title}» de ${p.subject}.` }),
    en: (p) => ({ title: 'New grade', message: `${p.child} got ${grade(p.score)} on “${p.title}” in ${p.subject}.` }),
  },
  PHOTO_PROPOSAL_REVIEWED: {
    valid: (p) => text(p['name']) && typeof p['approved'] === 'boolean' && textOrNull(p['reason']),
    es: (p) => ({
      title: p.approved ? 'Foto aprobada' : 'Foto no aprobada',
      message: p.approved
        ? `Aprobamos la foto de ${p.name}.`
        : `No pudimos usar la foto de ${p.name}.${suffix(p.reason, (r) => ` Motivo: ${r}`)}`,
    }),
    en: (p) => ({
      title: p.approved ? 'Photo approved' : 'Photo not approved',
      message: p.approved
        ? `We approved ${p.name}’s photo.`
        : `We couldn’t use ${p.name}’s photo.${suffix(p.reason, (r) => ` Reason: ${r}`)}`,
    }),
  },
  CHANGE_REQUEST_REVIEWED: {
    valid: (p) => text(p['name']) && typeof p['approved'] === 'boolean' && textOrNull(p['reason']),
    es: (p) => ({
      title: p.approved ? 'Solicitud de cambio aplicada' : 'Solicitud de cambio rechazada',
      message: p.approved
        ? `Aplicamos tu solicitud de cambio para ${p.name}.`
        : `Rechazamos tu solicitud de cambio para ${p.name}${p.reason ? `: ${p.reason}` : '.'}`,
    }),
    en: (p) => ({
      title: p.approved ? 'Change request applied' : 'Change request declined',
      message: p.approved
        ? `We applied your change request for ${p.name}.`
        : `We declined your change request for ${p.name}${p.reason ? `: ${p.reason}` : '.'}`,
    }),
  },
  STORE_ORDER_NEW: {
    valid: (p) => textOrNull(p['store']) && text(p['order']) && num(p['items']) && isRecord(p['total']) && money(p['total']),
    es: (p, f) => ({
      title: `Pedido nuevo en ${p.store ?? 'la tienda'}`,
      message: `${p.order} · ${p.items} ${plural(p.items, 'artículo', 'artículos')} · ${f.money(p.total.amount, p.total.currencyCode)}`,
    }),
    en: (p, f) => ({
      title: `New order at ${p.store ?? 'the store'}`,
      message: `${p.order} · ${p.items} ${plural(p.items, 'item', 'items')} · ${f.money(p.total.amount, p.total.currencyCode)}`,
    }),
  },
  STORE_ORDER_CANCELLED_BY_BUYER: {
    valid: (p) => textOrNull(p['store']) && text(p['order']),
    es: (p) => ({ title: `Pedido cancelado en ${p.store ?? 'la tienda'}`, message: `La familia canceló el pedido ${p.order}.` }),
    en: (p) => ({ title: `Order canceled at ${p.store ?? 'the store'}`, message: `The family canceled order ${p.order}.` }),
  },
  STORE_ORDER_READY: {
    valid: (p) => {
      if (!text(p['order'])) return false;
      if (p['delivery'] === 'CLASSROOM') return textOrNull(p['child']) && textOrNull(p['group']);
      return p['delivery'] === 'PICKUP' && textOrNull(p['place']) && text(p['code']);
    },
    es: (p) => ({
      title: `Tu pedido ${p.order} está listo`,
      message:
        p.delivery === 'CLASSROOM'
          ? `El pedido ${p.order} de ${p.child ?? 'tu hijo'} va a su salón${suffix(p.group, (g) => ` (${g})`)}.`
          : `Retíralo en ${p.place ?? 'la tienda'}. Código de retiro: ${p.code}`,
    }),
    en: (p) => ({
      title: `Your order ${p.order} is ready`,
      message:
        p.delivery === 'CLASSROOM'
          ? `Order ${p.order} for ${p.child ?? 'your child'} is going to their classroom${suffix(p.group, (g) => ` (${g})`)}.`
          : `Pick it up at ${p.place ?? 'the store'}. Pickup code: ${p.code}`,
    }),
  },
  STORE_TICKETS_READY: {
    valid: (p) => texts(p['products']),
    es: (p) => ({ title: 'Tus entradas están listas', message: `Tus entradas de ${p.products.join(', ')} están listas.` }),
    en: (p) => ({ title: 'Your tickets are ready', message: `Your tickets for ${p.products.join(', ')} are ready.` }),
  },
  STORE_TICKETS_VOIDED: {
    valid: (p) => text(p['order']) && texts(p['products']) && text(p['reason']) && validRefund(p['refund']),
    es: (p, f) => ({
      title: `Entradas anuladas · Pedido ${p.order}`,
      message: `${p.products.join(', ')}. Motivo: ${p.reason}. Estos códigos ya no son válidos. ${refundEs(p.refund, f)}`,
    }),
    en: (p, f) => ({
      title: `Tickets voided · Order ${p.order}`,
      message: `${p.products.join(', ')}. Reason: ${p.reason}. These codes are no longer valid. ${refundEn(p.refund, f)}`,
    }),
  },
  STORE_ORDER_CANCELLED: {
    valid: (p) => text(p['order']) && text(p['reason']),
    es: (p) => ({ title: `Pedido ${p.order} cancelado`, message: `Motivo: ${p.reason}. El inventario volvió a la tienda.` }),
    en: (p) => ({ title: `Order ${p.order} canceled`, message: `Reason: ${p.reason}. The items went back to the store.` }),
  },
  STORE_REOPENED: {
    valid: (p) => text(p['store']),
    es: (p) => ({ title: `La tienda ${p.store} ya abrió`, message: 'Ya puedes hacer tu pedido.' }),
    en: (p) => ({ title: `${p.store} is open again`, message: 'You can place your order now.' }),
  },
  QUIZ_SCHEDULED: {
    valid: (p) => text(p['title']) && text(p['course']) && instant(p['opensAt']) && instant(p['closesAt']) && zone(p['timeZone']),
    es: (p, f) => {
      const when = (value: string) => f.weekdayDateTime(value, { timeZone: p.timeZone });
      return {
        title: `Nuevo quiz: «${p.title}»`,
        message: ended(`${p.course}. Abre ${when(p.opensAt)} y cierra ${when(p.closesAt)}`),
      };
    },
    en: (p, f) => {
      const when = (value: string) => f.weekdayDateTime(value, { timeZone: p.timeZone });
      return {
        title: `New quiz: “${p.title}”`,
        message: ended(`${p.course}. Opens ${when(p.opensAt)} and closes ${when(p.closesAt)}`),
      };
    },
  },
  QUIZ_RESULTS: {
    valid: (p) => text(p['title']) && text(p['course']),
    es: (p) => ({
      title: `Resultados de «${p.title}»`,
      message: `${p.course}. Tu docente publicó los resultados: ya puedes ver tu puntaje.`,
    }),
    en: (p) => ({
      title: `Results for “${p.title}”`,
      message: `${p.course}. Your teacher published the results. You can see your score now.`,
    }),
  },
  QUIZ_MORE_TIME: {
    valid: quizOwnTimes,
    es: (p, f) => ({ title: `Más tiempo para «${p.title}»`, message: quizUntilEs(p, 'entregarlo', f) }),
    en: (p, f) => ({ title: `More time for “${p.title}”`, message: quizUntilEn(p, 'hand it in', f) }),
  },
  QUIZ_NEW_CHANCE: {
    valid: quizOwnTimes,
    es: (p, f) => ({ title: `Otra oportunidad: «${p.title}»`, message: quizUntilEs(p, 'presentarlo de nuevo', f) }),
    en: (p, f) => ({ title: `Another chance: “${p.title}”`, message: quizUntilEn(p, 'take it again', f) }),
  },
};

/** What a new (or rewritten) notification saves: the Spanish text and the values it was built from. */
export function notificationContent<T extends NotificationType>(type: T, params: NotificationParams[T]) {
  const entry = NOTIFICATION_TEXTS[type] as unknown as Entry<NotificationParams[T]>;
  return { type, ...entry.es(params, formatsFor('es')), params };
}

/**
 * A saved notification in the reader's language. The saved text stands for a row without values (made
 * before LOC-001-S06), of an unknown type, or whose values can't be written any more.
 */
export function notificationText(
  row: { type: string; title: string; message: string; params?: unknown },
  language: FormatLanguage,
): NotificationText {
  const saved = { title: row.title, message: row.message };
  if (!Object.prototype.hasOwnProperty.call(NOTIFICATION_TEXTS, row.type) || !isRecord(row.params)) return saved;
  const entry = NOTIFICATION_TEXTS[row.type as NotificationType] as unknown as Entry<unknown>;
  try {
    return entry.valid(row.params) ? entry[language](row.params, formatsFor(language)) : saved;
  } catch {
    return saved;
  }
}
