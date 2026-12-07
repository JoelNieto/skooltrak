import { PartialType } from '@nestjs/swagger';
import { CreateTeacherInput } from './create-teacher.input';

export class UpdateTeacherInput extends PartialType(CreateTeacherInput) {
    id: string;
    /** The horario de atención (COM-004). */
    officeHours?: string | null;
    /** Whether parents may start a conversation (COM-004). */
    acceptsParentMessages?: boolean;
    /** *Mostrar mi cumpleaños a mis colegas* (PPL-003 BR .6); stored in the private record. */
    shareBirthday?: boolean;
}
