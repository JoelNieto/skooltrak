/** One `#` suggestion (ACA-003 FR .8). */
export class MentionableAssignment {
  id: string;

  key: string;

  title: string;

  courseId: string;

  courseName: string;

  /** The latest date the caller sees: their groups' dates for students and parents, `Assignment.date` for staff. */
  dueDate: Date;
}
