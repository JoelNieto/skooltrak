import type { Language } from '@/auth';
import { GRADE_STATUS_LABELS } from '@/shared';
import { Gradebook } from './entities/gradebook.entity';

/**
 * FR-ASM-001.13: the CSV of one gradebook view (course, period, group), as saved. One row per
 * student: name, cédula, one column per grade, the average and the status. Excused cells are `EX`
 * (BR .3), empty ones blank. Built on demand and never stored (FRD §8).
 */

/** LOC-001 FR .13: headings and file name in the reader's language; the columns and the values are the same. */
const TEXTS = {
  es: { student: 'Estudiante', documentId: 'Cédula', average: 'Promedio', status: 'Estado', file: 'calificaciones' },
  en: { student: 'Student', documentId: 'ID number', average: 'Average', status: 'Status', file: 'grades' },
} satisfies Record<Language, object>;

const oneDecimal = (n: number | null) => (n === null ? '' : (Math.round(n * 10) / 10).toFixed(1));

/** RFC 4180 quoting; a leading =, +, - or @ is prefixed with ' so spreadsheets don't run it as a formula. */
export function csvField(value: string): string {
  const safe = /^[=+\-@]/.test(value) ? `'${value}` : value;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function gradebookCsv(book: Pick<Gradebook, 'buckets' | 'rows'>, language: Language = 'es'): string {
  const text = TEXTS[language];
  const columns = book.buckets.flatMap((b) => b.columns);
  const header = [text.student, text.documentId, ...columns.map((c) => c.title), text.average, text.status];
  const lines = book.rows.map((row) => [
    row.student.name,
    row.student.documentId,
    ...row.cells.map((cell) => (cell.excused ? 'EX' : oneDecimal(cell.score))),
    oneDecimal(row.average),
    row.status ? GRADE_STATUS_LABELS[language][row.status] : '',
  ]);
  return [header, ...lines].map((fields) => fields.map(csvField).join(',')).join('\r\n') + '\r\n';
}

/** A file name from the view: `calificaciones-matematicas-7-trimestre-1-7a.csv`, `grades-…` in English. */
export function gradebookCsvName(parts: (string | null | undefined)[], language: Language = 'es'): string {
  const slug = parts
    .filter((p): p is string => !!p)
    .map((p) =>
      p
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, ''),
    )
    .filter(Boolean)
    .join('-');
  return `${TEXTS[language].file}${slug ? `-${slug}` : ''}.csv`;
}
