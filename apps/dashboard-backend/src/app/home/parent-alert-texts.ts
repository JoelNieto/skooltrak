import type { Language } from '@/auth';
import { SCHOOL_STAFF_NAME } from '@/shared';

/** LOC-001-S09: what the API writes on the guardian's home (FR-HOM-001.19). Entered names go in as they are. */
const es = {
  schoolStaff: SCHOOL_STAFF_NAME,
  viewMessages: 'Ver mensajes',
  viewProgress: 'Ver progreso',
  viewGrades: 'Ver notas',
  viewAccount: 'Ver estado de cuenta',
  absences: (n: number) => (n === 1 ? 'Ausencia sin justificar' : `${n} ausencias sin justificar`),
  lowGrade: (subject: string) => `Nota baja en ${subject}`,
  lowGradeDetail: (average: string, needed: string) => `Promedio ${average} · mínimo para aprobar ${needed}`,
  overduePayments: (n: number) => (n === 1 ? 'Pago vencido' : `${n} pagos vencidos`),
  charge: 'Cargo',
  outstanding: (money: string) => `${money} pendientes`,
  overdueWork: (n: number) => (n === 1 ? 'Tarea vencida' : `${n} tareas vencidas`),
  paymentDueSoon: 'Pago próximo a vencer',
  due: (day: string) => `vence ${day}`,
  lateThisWeek: (n: number) => `${n} tardanzas esta semana`,
  recordedByTeachers: 'Registradas por sus docentes',
};

const en: typeof es = {
  schoolStaff: 'School staff',
  viewMessages: 'View messages',
  viewProgress: 'View progress',
  viewGrades: 'View grades',
  viewAccount: 'View account statement',
  absences: (n) => (n === 1 ? 'Unexcused absence' : `${n} unexcused absences`),
  lowGrade: (subject) => `Low grade in ${subject}`,
  lowGradeDetail: (average, needed) => `Average ${average} · ${needed} needed to pass`,
  overduePayments: (n) => (n === 1 ? 'Overdue payment' : `${n} overdue payments`),
  charge: 'Charge',
  outstanding: (money) => `${money} outstanding`,
  overdueWork: (n) => (n === 1 ? 'Overdue assignment' : `${n} overdue assignments`),
  paymentDueSoon: 'Payment due soon',
  due: (day) => `due ${day}`,
  lateThisWeek: (n) => `${n} late arrivals this week`,
  recordedByTeachers: 'Recorded by their teachers',
};

export const ALERT_TEXTS: Record<Language, typeof es> = { es, en };
