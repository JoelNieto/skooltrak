import { ChannelReplyVisibilityKey, CREATABLE_CHANNEL_SCOPES, CreatableChannelScopeKey } from '@/shared';
import { IsBoolean, IsEmail, IsIn, IsNotEmpty, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

const VISIBILITIES: ChannelReplyVisibilityKey[] = ['PUBLIC', 'PRIVATE'];

/** `PATCH /v1/communication/channels/:id` (FR-COM-003.5). Fields left out stay as they are. */
export class UpdateChannelInput {
  @IsOptional()
  @IsString()
  @IsNotEmpty({ message: 'El nombre es obligatorio' })
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;

  @IsOptional()
  @IsBoolean()
  audienceStudents?: boolean;

  @IsOptional()
  @IsBoolean()
  audienceParents?: boolean;

  @IsOptional()
  @IsBoolean()
  studentsCanReply?: boolean;

  @IsOptional()
  @IsBoolean()
  parentsCanReply?: boolean;

  @IsOptional()
  @IsIn(VISIBILITIES)
  replyVisibility?: ChannelReplyVisibilityKey;

  /** True archives the channel (read-only); false reopens it. */
  @IsOptional()
  @IsBoolean()
  archived?: boolean;
}

/** `POST /v1/communication/channels` (FR-COM-003.1–.4). */
export class CreateChannelInput {
  /** ASSIGNMENT channels are only created with their assignment (BR-COM-003.10): 400 here. */
  @IsIn([...CREATABLE_CHANNEL_SCOPES])
  scope: CreatableChannelScopeKey;

  /** The school, study plan, class group or course id. Omitted for ORGANIZATION. */
  @IsOptional()
  @IsString()
  targetId?: string;

  @IsString()
  @IsNotEmpty({ message: 'El nombre es obligatorio' })
  @MaxLength(120)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;

  @IsBoolean()
  audienceStudents: boolean;

  @IsBoolean()
  audienceParents: boolean;

  @IsOptional()
  @IsBoolean()
  studentsCanReply?: boolean;

  @IsOptional()
  @IsBoolean()
  parentsCanReply?: boolean;

  @IsOptional()
  @IsIn(VISIBILITIES)
  replyVisibility?: ChannelReplyVisibilityKey;
}

export class CreateChannelPostInput {
  @IsString()
  @IsNotEmpty({ message: 'El mensaje no puede estar vacío' })
  @MaxLength(10000)
  body: string;

  @IsOptional()
  @IsBoolean()
  requiresConfirmation?: boolean;
}

export class CreateChannelReplyInput {
  @IsString()
  @IsNotEmpty({ message: 'La respuesta no puede estar vacía' })
  @MaxLength(5000)
  body: string;

  /** Managers in PRIVATE channels: the member whose conversation they answer. */
  @IsOptional()
  @IsString()
  threadUserId?: string;
}

/** `POST /v1/communication/direct` (FR-COM-003.12). */
export class StartDirectInput {
  @IsString()
  @IsNotEmpty()
  parentUserId: string;

  /** The child the conversation is about. */
  @IsOptional()
  @IsString()
  studentId?: string;

  /** Optional first message. */
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  body?: string;
}

/** `POST /v1/communication/direct/teachers` (FR-COM-004.2): a parent writes to a child's teacher. */
export class StartTeacherDirectInput {
  @IsString()
  @IsNotEmpty()
  teacherUserId: string;

  /** The child the conversation is about (required, BR-COM-004.2). */
  @IsString()
  @IsNotEmpty({ message: 'Elige a tu acudido' })
  studentId: string;

  /** The first message (required, BR-COM-004.3). */
  @IsString()
  @IsNotEmpty({ message: 'El mensaje no puede estar vacío' })
  @MaxLength(5000)
  body: string;
}

/** `PUT /v1/communication/direct/preferences` (FR-COM-004.5, .6): a teacher's preferences. */
export class DirectPreferencesInput {
  @IsOptional()
  @IsBoolean()
  acceptsParentMessages?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(120, { message: 'El horario de atención debe tener hasta 120 caracteres' })
  officeHours?: string | null;
}

/** `POST /v1/communication/direct/inbox` (FR-COM-004.7): a parent writes to the school's inbox. */
export class StartInboxInput {
  @IsString()
  @IsNotEmpty({ message: 'Elige a tu acudido' })
  studentId: string;

  /** COM-004 FR .7, BR .13: one of the school's active categories. */
  @IsString()
  @IsNotEmpty({ message: 'Elige una categoría' })
  categoryId: string;

  @IsString()
  @MinLength(3, { message: 'El asunto debe tener entre 3 y 120 caracteres' })
  @MaxLength(120, { message: 'El asunto debe tener entre 3 y 120 caracteres' })
  subject: string;

  @IsString()
  @IsNotEmpty({ message: 'El mensaje no puede estar vacío' })
  @MaxLength(5000)
  body: string;
}

/** `POST /v1/communication/inbox/:id/assign` (FR-COM-004.10). No assignee: the caller takes it. */
export class AssignInboxInput {
  @IsOptional()
  @IsString()
  assigneeUserId?: string;
}

/** `POST /v1/communication/inbox/schools/:schoolId/categories` (FR-COM-004.16). */
export class CreateInboxCategoryInput {
  @IsString()
  @IsNotEmpty({ message: 'Indica el nombre' })
  @MaxLength(40)
  name: string;

  @IsOptional()
  @IsString()
  defaultAssigneeUserId?: string | null;
}

/** `PATCH /v1/communication/inbox/schools/:schoolId/categories/:id` (FR-COM-004.16). */
export class UpdateInboxCategoryInput {
  @IsOptional()
  @IsString()
  @MaxLength(40)
  name?: string;

  @IsOptional()
  @IsBoolean()
  active?: boolean;

  @IsOptional()
  @IsIn(['UP', 'DOWN'])
  move?: 'UP' | 'DOWN';

  /** A handler of the school, or null to clear. */
  @IsOptional()
  @IsString()
  defaultAssigneeUserId?: string | null;
}

/** `PATCH /v1/communication/inbox/:id` (FR-COM-004.12): move to another category. */
export class UpdateInboxConversationInput {
  @IsString()
  @IsNotEmpty()
  categoryId: string;
}

/** `POST /v1/communication/inbox/schools/:schoolId/invitations` (FR-COM-004.17). */
export class InviteStaffInput {
  @IsString()
  @IsNotEmpty({ message: 'Indica el nombre' })
  @MaxLength(80)
  firstName: string;

  @IsString()
  @IsNotEmpty({ message: 'Indica el apellido' })
  @MaxLength(80)
  lastName: string;

  @IsEmail({}, { message: 'Indica un correo válido' })
  @MaxLength(254)
  email: string;
}

/** `POST /v1/communication/inbox/schools/:schoolId/handlers` (FR-COM-004.15). */
export class AddInboxHandlerInput {
  @IsString()
  @IsNotEmpty()
  userId: string;
}

/** `POST /v1/communication/direct/:id/report` (FR-COM-003.20). */
export class ReportDirectInput {
  @IsString()
  @IsNotEmpty({ message: 'Indica el motivo del reporte' })
  @MaxLength(1000)
  reason: string;
}

/** `POST /v1/communication/direct/reports/:reportId/resolve` (FR-COM-003.20). */
export class ResolveDirectReportInput {
  @IsString()
  @IsNotEmpty({ message: 'Indica cómo se resolvió el reporte' })
  @MaxLength(1000)
  resolution: string;
}

export class SendDirectMessageInput {
  @IsString()
  @IsNotEmpty({ message: 'El mensaje no puede estar vacío' })
  @MaxLength(5000)
  body: string;
}
