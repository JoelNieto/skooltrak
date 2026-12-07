/** One line of a teacher's education (PPL-003-S03), as the profile and `PUT /teachers/:id/education` return it. */
export class TeacherEducation {
  id: string;
  degree: string;
  institution: string;
  year: number | null;
}
