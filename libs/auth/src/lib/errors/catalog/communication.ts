import type { ErrorNamespace } from './types';

/** Channels, direct messages and the school inbox (LOC-001-S12). */
export const COMMUNICATION_ERRORS = {
  // Who may do what
  staffOnly: {
    es: 'Solo el personal de la escuela y los docentes pueden iniciar comunicaciones',
    en: 'Only school staff and teachers can start communications',
  },
  noStudentsDirect: {
    es: 'Los estudiantes no tienen acceso a los mensajes directos',
    en: 'Students don’t have access to direct messages',
  },

  // Channels
  channelNotFound: { es: 'Canal no encontrado', en: 'Channel not found' },
  postNotFound: { es: 'Publicación no encontrada', en: 'Post not found' },
  adminLevelOnly: {
    es: 'Solo los administradores pueden crear canales de organización, escuela o plan de estudio',
    en: 'Only administrators can create organization, school or study plan channels',
  },
  targetDenied: {
    es: 'Solo puedes crear canales para tus cursos o grupos',
    en: 'You can only create channels for your own courses or groups',
  },
  targetRequired: { es: 'Selecciona a quién va dirigido el canal', en: 'Choose who the channel is for' },
  audienceRequired: {
    es: 'El canal debe dirigirse a estudiantes, acudientes o ambos',
    en: 'The channel must be for students, guardians or both',
  },
  archived: { es: 'El canal está archivado', en: 'The channel is archived' },
  repliesDisabled: { es: 'No puedes responder en este canal', en: 'You can’t reply in this channel' },
  confirmMembersOnly: {
    es: 'Solo los miembros del canal confirman la lectura',
    en: 'Only the channel’s members confirm reading',
  },
  noConfirmation: {
    es: 'Esta publicación no requiere confirmación de lectura',
    en: 'This post doesn’t ask for a read confirmation',
  },
  membersDenied: { es: 'No puedes ver los miembros de este canal', en: 'You can’t view this channel’s members' },
  threadRequired: { es: 'Indica a qué miembro respondes', en: 'Say which member you’re replying to' },
  takeRange: {
    es: 'take debe estar entre {{ min }} y {{ max }}',
    en: 'take must be between {{ min }} and {{ max }}',
  },
  invalidLevel: { es: 'Nivel inválido', en: 'Invalid level' },
  nameRequired: { es: 'El nombre es obligatorio', en: 'The name is required' },
  emptyReply: { es: 'La respuesta no puede estar vacía', en: 'The reply can’t be empty' },

  // Direct messages and reports
  conversationNotFound: { es: 'Conversación no encontrada', en: 'Conversation not found' },
  emptyMessage: { es: 'El mensaje no puede estar vacío', en: 'The message can’t be empty' },
  conversationClosed: { es: 'Esta conversación está cerrada', en: 'This conversation is closed' },
  guardianNotReachable: {
    es: 'Solo puedes escribir a acudientes de tus estudiantes',
    en: 'You can only write to your students’ guardians',
  },
  guardianNotLinked: {
    es: 'El acudiente no está vinculado a ese estudiante',
    en: 'The guardian isn’t linked to that student',
  },
  ownRecipient: { es: 'No puedes escribirte a ti mismo', en: 'You can’t write to yourself' },
  guardiansOnly: {
    es: 'Solo los acudientes escriben a los docentes desde aquí',
    en: 'Only guardians write to teachers from here',
  },
  chooseChild: { es: 'Elige a tu acudido', en: 'Choose your child' },
  teacherNotReachable: {
    es: 'Solo puedes escribir a los docentes de tu acudido',
    en: 'You can only write to your child’s teachers',
  },
  teacherNotAccepting: {
    es: 'Este docente no recibe mensajes nuevos de acudientes',
    en: 'This teacher isn’t receiving new messages from guardians',
  },
  teachersOnly: { es: 'Solo los docentes tienen estas preferencias', en: 'Only teachers have these preferences' },
  officeHoursLength: {
    es: 'El horario de atención debe tener hasta {{ max }} caracteres',
    en: 'Office hours can have up to {{ max }} characters',
  },
  reportReasonRequired: { es: 'Indica el motivo del reporte', en: 'Give the reason for the report' },
  reportAdminsOnly: {
    es: 'Solo los administradores revisan conversaciones reportadas',
    en: 'Only administrators review reported conversations',
  },
  reportNotFound: { es: 'Reporte no encontrado', en: 'Report not found' },
  reportResolved: { es: 'Este reporte ya fue resuelto', en: 'This report has already been resolved' },
  resolutionRequired: { es: 'Indica cómo se resolvió el reporte', en: 'Say how the report was resolved' },

  // School inbox
  inboxUnavailable: {
    es: 'Esta escuela aún no recibe mensajes de acudientes',
    en: 'This school doesn’t receive messages from guardians yet',
  },
  subjectLength: {
    es: 'El asunto debe tener entre {{ min }} y {{ max }} caracteres',
    en: 'The subject must be between {{ min }} and {{ max }} characters',
  },
  categoryRequired: { es: 'Elige una categoría', en: 'Choose a category' },
  schoolRequired: { es: 'Indica la escuela', en: 'Say which school' },
  handlersAdminsOnly: {
    es: 'Solo los administradores eligen quién atiende la bandeja',
    en: 'Only administrators choose who attends the inbox',
  },
  notInboxUser: {
    es: 'La persona no tiene permiso para atender la bandeja de la escuela',
    en: 'This person doesn’t have permission to attend the school inbox',
  },
  notSchoolHandler: {
    es: 'La persona no atiende la bandeja de esta escuela',
    en: 'This person doesn’t attend this school’s inbox',
  },
  alreadyTaken: { es: 'Otra persona ya tomó esta conversación', en: 'Someone else already took this conversation' },
  assigneeOnly: {
    es: 'Solo quien atiende la conversación o un administrador puede reasignarla',
    en: 'Only the person attending the conversation or an administrator can reassign it',
  },
  assigneeResolvesOnly: {
    es: 'Solo quien atiende la conversación o un administrador puede marcarla como resuelta',
    en: 'Only the person attending the conversation or an administrator can mark it as resolved',
  },
  categoryOnlyOpen: {
    es: 'Solo se cambia la categoría de una conversación abierta',
    en: 'Only an open conversation can change category',
  },
  categoryNotInSchool: {
    es: 'Elige una categoría activa de esta escuela',
    en: 'Choose an active category of this school',
  },
  fullNameRequired: { es: 'Indica el nombre y el apellido', en: 'Enter the first and last name' },
  firstNameRequired: { es: 'Indica el nombre', en: 'Enter the first name' },
  lastNameRequired: { es: 'Indica el apellido', en: 'Enter the last name' },
  emailInvalid: { es: 'Indica un correo válido', en: 'Enter a valid email' },
  emailHasOtherRole: {
    es: 'Ese correo ya tiene una cuenta con otro rol',
    en: 'That email already has an account with another role',
  },
  emailInOtherOrganization: {
    es: 'Ese correo ya pertenece a una cuenta de otra organización',
    en: 'That email already belongs to an account in another organization',
  },

  // Inbox categories
  schoolAdminsOnly: {
    es: 'Solo los administradores configuran la bandeja de la escuela',
    en: 'Only administrators set up the school inbox',
  },
  categoryNotFound: { es: 'Categoría no encontrada', en: 'Category not found' },
  categoryNameRequired: { es: 'Indica el nombre', en: 'Enter the name' },
  categoryNameTaken: { es: 'Ya existe una categoría con ese nombre', en: 'A category with that name already exists' },
  categoryInUse: {
    es: 'La categoría tiene conversaciones: desactívala en lugar de eliminarla',
    en: 'The category has conversations. Deactivate it instead of deleting it',
  },
  lastActiveCategory: {
    es: 'La escuela debe tener al menos una categoría activa',
    en: 'The school must have at least one active category',
  },
  categoryNameLength: {
    es: 'El nombre debe tener entre {{ min }} y {{ max }} caracteres',
    en: 'The name must be between {{ min }} and {{ max }} characters',
  },
} satisfies ErrorNamespace;
