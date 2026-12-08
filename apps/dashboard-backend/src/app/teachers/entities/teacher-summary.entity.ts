/** The four load stats of the teacher profile (PPL-003-S05). A stat that can't be computed is `null`. */
export class TeacherSummary {
  /** Class hours of the weekly schedule (recess excluded), one decimal; null without schedule blocks. */
  weeklyHours: number | null;
  /** The teacher's active courses: those of a study plan with an active class group. */
  courses: number;
  /** Whether the teacher is also the homeroom teacher of an active group (*Más un grupo consejero*). */
  homeroom: boolean;
  /** Distinct students actively enrolled in those courses; null without active courses. */
  students: number | null;
  /** Submissions to the teacher's assignments not yet reviewed (BR-HOM-001.17); null when they have no assignments. */
  toGrade: number | null;
}
