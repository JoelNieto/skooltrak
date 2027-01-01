/** What *Resultados* and its dialog share about one student's own times (ACA-004 FR .22), apart from them. */
import type { QuizResults, QuizResultsExtension, QuizResultsStudent } from '@/api-client-dashboard';

/** More time for who hasn't used up their chance; another chance for who did or missed it. */
export type ExtensionKind = 'time' | 'chance';

export interface ExtensionAction {
  kind: ExtensionKind;
  /** Something is already given and its closing is ahead. */
  change: boolean;
}

export const groupOf = (results: QuizResults) => results.groups.find((g) => g.id === results.classGroupId);

/** The one for the attempt that a save would be for. */
export const pendingOf = ({ extension, nextNumber }: QuizResultsStudent): QuizResultsExtension | null =>
  extension?.number === nextNumber ? extension : null;

/** A new attempt, or one given once the group had closed to who hadn't taken it. */
const isChance = ({ number, updatedAt }: QuizResultsExtension, groupClosesAt: string): boolean =>
  number > 1 || Date.parse(updatedAt) >= Date.parse(groupClosesAt);

export function extensionAction(
  student: QuizResultsStudent,
  groupClosesAt: string,
  now = Date.now(),
): ExtensionAction | null {
  // Who left the course has no way in, except the one who is inside.
  if (!student.enrolled && student.status !== 'IN_PROGRESS') return null;
  const current = pendingOf(student);
  if (current && Date.parse(student.closesAt) > now) {
    return { kind: !current.used && isChance(current, groupClosesAt) ? 'chance' : 'time', change: true };
  }
  const done = student.status === 'HANDED_IN' || student.status === 'MISSED';
  return { kind: done ? 'chance' : 'time', change: false };
}

/** The key of the text that names the action for one student. */
export function actionTitle({ kind, change }: ExtensionAction) {
  if (change) return kind === 'time' ? 'extension.changeTimeFor' : 'extension.changeChanceFor';
  return kind === 'time' ? 'extension.timeFor' : 'extension.chanceFor';
}

export interface ExtensionNotes {
  /** Their own closing, later than the group's. */
  until?: string;
  /** An unused chance that is still ahead. */
  chanceUntil?: string;
  unused?: boolean;
  minutes: number;
}

/** What the row says of what was given. */
export function extensionNotes(student: QuizResultsStudent, groupClosesAt: string, now = Date.now()): ExtensionNotes {
  const { extension } = student;
  if (!extension) return { minutes: 0 };
  const ahead = Date.parse(student.closesAt) > now;
  if (!extension.used && isChance(extension, groupClosesAt)) {
    return ahead ? { chanceUntil: student.closesAt, minutes: extension.extraMinutes } : { unused: true, minutes: 0 };
  }
  // More time that ran out unused leaves everything as before.
  if (!extension.used && !ahead) return { minutes: 0 };
  const { closesAt } = extension;
  return {
    ...(closesAt && Date.parse(closesAt) > Date.parse(groupClosesAt) && { until: closesAt }),
    minutes: extension.extraMinutes,
  };
}
