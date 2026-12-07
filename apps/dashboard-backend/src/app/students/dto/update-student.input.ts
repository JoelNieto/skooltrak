import { OmitType, PartialType } from '@nestjs/swagger';
import { CreateStudentInput } from './create-student.input';

/** `household` (a new household inline) is for create; an update moves the student with `householdId` (PPL-002 BR .4). */
export class UpdateStudentInput extends PartialType(OmitType(CreateStudentInput, ['household'] as const)) {
    id: string;
}
