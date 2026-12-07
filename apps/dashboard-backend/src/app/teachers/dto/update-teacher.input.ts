import { PartialType } from '@nestjs/swagger';
import { CreateTeacherInput } from './create-teacher.input';

export class UpdateTeacherInput extends PartialType(CreateTeacherInput) {
    id: string;
    /** The horario de atención (COM-004). */
    officeHours?: string | null;
    /** Whether parents may start a conversation (COM-004). */
    acceptsParentMessages?: boolean;
}
