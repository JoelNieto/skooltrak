import { TransformDateToNoon } from '@/shared';

/**
 * `PUT /teachers/:id/private` (PPL-003-S01): only what is sent changes. Admins and `MANAGE_TEACHERS` may send every (but `shareBirthday`)
 * field; the teacher only `address`, `phoneNumber`, `personalEmail` and `shareBirthday` (BR .2).
 */
export class UpdateTeacherPrivateInput {
  /** Cédula; Administración only. */
  documentId?: string;
  /** Birth date; Administración only. */
  @TransformDateToNoon()
  birthDate?: Date;
  address?: string;
  phoneNumber?: string;
  personalEmail?: string;
  /** *Mostrar mi cumpleaños a mis colegas* (BR .6). Only the teacher sends it; anyone else gets 403. */
  shareBirthday?: boolean;
}
