import { validationMessage } from '@/auth/errors';
import { OmitType, PartialType } from '@nestjs/swagger';
import { IsOptional, MaxLength } from 'class-validator';
import { CreateTeacherInput } from './create-teacher.input';

export class UpdateTeacherInput extends PartialType(OmitType(CreateTeacherInput, ['shareBirthday'] as const)) {
    id: string;
    /** The horario de atención (COM-004): at most 120 characters (BR .1), `400` beyond. */
    @IsOptional()
    @MaxLength(120, validationMessage('communication.officeHoursLength', { max: 120 }))
    officeHours?: string | null;
    /** Whether parents may start a conversation (COM-004). */
    acceptsParentMessages?: boolean;
    /** *Mostrar mi cumpleaños a mis colegas* (PPL-003 BR .6); stored in the private record. Only the teacher may send it: anyone else gets 403. */
    shareBirthday?: boolean;
}
