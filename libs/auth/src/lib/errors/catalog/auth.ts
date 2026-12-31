import type { ErrorNamespace } from './types';

/** Accounts: sign-in, sign-up, verification links, join requests and linking a child. */
export const AUTH_ERRORS = {
  invalidCredentials: { es: 'Credenciales inválidas', en: 'Invalid email or password' },
  pendingInvitation: {
    es: 'Tienes una invitación pendiente. Refresca la página e ingresa tu correo de nuevo.',
    en: 'You have a pending invitation. Refresh the page and enter your email again.',
  },
  emailRegistered: { es: 'Este correo electrónico ya está registrado', en: 'This email is already registered' },
  verificationLinkInvalid: { es: 'Enlace de verificación inválido', en: 'Invalid verification link' },
  verificationLinkExpired: { es: 'El enlace de verificación ha expirado', en: 'The verification link has expired' },
  registrationCompleted: { es: 'Este usuario ya completó su registro', en: 'This user has already completed registration' },
  invitationNotResendable: {
    es: 'Solo se pueden reenviar invitaciones para estudiantes, docentes y personal administrativo',
    en: 'Invitations can only be resent for students, teachers and administrative staff',
  },
  userAlreadyInOrganization: {
    es: 'El usuario ya pertenece a una organización',
    en: 'The user already belongs to an organization',
  },
  enrollmentCodeNeeded: {
    es: 'Para vincular a un estudiante proporciona el código de matrícula. Contacta a la escuela si no lo tienes.',
    en: "To link a student, enter the enrollment code. Contact the school if you don't have it.",
  },
  schoolIdRequired: { es: 'schoolId es requerido para este tipo de solicitud', en: 'schoolId is required for this kind of request' },
  tooManyAttempts: { es: 'Demasiados intentos. Inténtalo de nuevo más tarde.', en: 'Too many attempts. Try again later.' },
  invalidRole: { es: 'Rol no válido', en: 'Invalid role' },
  documentRequired: {
    es: 'El documento de identidad es requerido para estudiantes',
    en: 'An ID number is required for students',
  },
  studentNotPreRegistered: {
    es: 'No se encontró un estudiante pre-registrado con este documento. Contacta a tu escuela.',
    en: 'No pre-registered student was found with this ID number. Contact your school.',
  },
  studentLinkedToAnotherAccount: {
    es: 'Este estudiante ya está vinculado a otra cuenta',
    en: 'This student is already linked to another account',
  },
  enrollmentCodeRequired: { es: 'El código de matrícula es requerido', en: 'The enrollment code is required' },
  enrollmentCodeInvalid: { es: 'Código de matrícula inválido', en: 'Invalid enrollment code' },
  enrollmentCodeExpired: {
    es: 'El código de matrícula ha expirado. Solicita uno nuevo a la escuela.',
    en: 'The enrollment code has expired. Ask the school for a new one.',
  },
  studentGuardianLimit: {
    es: 'Este estudiante ya tiene el máximo de 2 padres/tutores vinculados',
    en: 'This student already has the maximum of 2 linked guardians',
  },
  cannotLinkAsGuardian: {
    es: 'Tu cuenta no puede vincularse como padre/tutor. Usa una cuenta de padre/tutor para conectar a un estudiante.',
    en: "Your account can't be linked as a guardian. Use a guardian account to connect a student.",
  },
  joinRequestNotFound: { es: 'Solicitud no encontrada', en: 'Request not found' },
  joinRequestHandled: { es: 'Esta solicitud ya fue procesada', en: 'This request has already been processed' },
  joinRequestDenied: {
    es: 'No tienes permisos para aprobar esta solicitud',
    en: "You don't have permission to approve this request",
  },
  resetTokenInvalid: { es: 'Token inválido o expirado', en: 'Invalid or expired token' },
  magicLinkInvalid: { es: 'Enlace mágico inválido o expirado', en: 'Invalid or expired magic link' },
  studentNotFound: { es: 'Estudiante no encontrado', en: 'Student not found' },
  studentNotInOrganization: {
    es: 'El estudiante no pertenece a tu organización',
    en: "The student doesn't belong to your organization",
  },
  qrCodeInvalid: { es: 'Código QR inválido o expirado', en: 'Invalid or expired QR code' },
  qrCodeOtherOrganization: {
    es: 'El código no corresponde a tu organización',
    en: "The code doesn't belong to your organization",
  },
  invalidTheme: { es: 'El tema debe ser light, dark o system', en: 'The theme must be light, dark or system' },
  // Answers of a successful link, shown to the guardian as they are (LOC-001-S09).
  studentLinked: { es: 'Estudiante vinculado exitosamente', en: 'Student linked' },
  studentAlreadyLinkedToYou: {
    es: 'Este estudiante ya está vinculado a tu cuenta',
    en: 'This student is already linked to your account',
  },
  // Answers of the onboarding requests (LOC-001-S11).
  joinAccountLinked: { es: 'Cuenta vinculada exitosamente', en: 'Account linked' },
  joinRequestSent: {
    es: 'Solicitud enviada. Esperando aprobación del administrador.',
    en: "Request sent. Waiting for the administrator's approval.",
  },
} satisfies ErrorNamespace;
