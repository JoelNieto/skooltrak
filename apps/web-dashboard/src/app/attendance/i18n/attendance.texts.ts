import { AreaT, TextArea } from '../../core/i18n/i18n';
import { attendanceEs } from './attendance.es';

export type AttendanceT = AreaT<typeof attendanceEs>;

export const ATTENDANCE_TEXTS: TextArea<typeof attendanceEs> = {
  name: 'attendance',
  es: attendanceEs,
  en: () => import('./attendance.en').then((m) => m.attendanceEn),
};
