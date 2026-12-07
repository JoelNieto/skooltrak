/** One line of a teacher's education. */
export class TeacherEducationRowInput {
  /** *Licenciatura en Matemáticas*; required. */
  degree: string;
  institution?: string;
  /** Four digits, not in the future. */
  year?: number | null;
}

/** `PUT /teachers/:id/education` (PPL-003-S03): the whole list, replacing the stored one in order. */
export class UpdateTeacherEducationInput {
  education: TeacherEducationRowInput[];
}
