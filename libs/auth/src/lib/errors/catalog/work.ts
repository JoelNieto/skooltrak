import type { ErrorNamespace } from './types';

/** Assignments, hand-ins, quizzes and a student’s attendance (LOC-001-S10). */
export const WORK_ERRORS = {
  assignmentsDenied: { es: 'No tienes acceso a estas asignaciones', en: 'You don’t have access to these assignments' },
  assignmentNotFound: { es: 'Asignación no encontrada', en: 'Assignment not found' },
  assignmentWriteDenied: {
    es: 'Solo puedes gestionar las asignaciones de tus propios cursos',
    en: 'You can only manage the assignments of your own courses',
  },
  assignmentMoveDenied: {
    es: 'No se puede mover una asignación a otro curso o escuela',
    en: 'An assignment can’t be moved to another course or school',
  },
  assignmentGroupMismatch: {
    es: 'El grupo no pertenece a la escuela del curso',
    en: 'The group isn’t part of the course’s school',
  },
  assignmentTeacherMismatch: {
    es: 'El docente no pertenece a la organización del curso',
    en: 'The teacher isn’t part of the course’s organization',
  },
  handInStudentsOnly: {
    es: 'Solo los estudiantes pueden entregar asignaciones',
    en: 'Only students can hand in assignments',
  },
  notHandedInOnline: {
    es: 'La asignación no existe o no se entrega en línea',
    en: 'The assignment doesn’t exist or isn’t handed in online',
  },
  notEnrolled: { es: 'No tienes matrícula en este curso', en: 'You’re not enrolled in this course' },
  deleteStudentsOnly: {
    es: 'Solo los estudiantes pueden eliminar sus entregas',
    en: 'Only students can delete their submissions',
  },
  fileNotFound: { es: 'Archivo no encontrado', en: 'File not found' },
  fileDenied: { es: 'No tienes acceso a este archivo', en: 'You don’t have access to this file' },
  submissionsStaffOnly: {
    es: 'Solo docentes y administradores pueden ver todas las entregas',
    en: 'Only teachers and administrators can view all submissions',
  },
  reviewTeacherOnly: {
    es: 'Solo el docente del curso puede revisar esta entrega',
    en: 'Only the course’s teacher can review this submission',
  },
  uploadsUnavailable: {
    es: 'No se pueden recibir archivos en este momento',
    en: 'Files can’t be received right now',
  },
  quizNotFound: { es: 'Quiz no encontrado', en: 'Quiz not found' },
  quizAnsweredDelete: {
    es: 'Este quiz ya tiene respuestas; no se puede eliminar',
    en: 'This quiz already has answers, so it can’t be deleted',
  },
  quizAnswersBlockDelete: {
    es: 'Tiene quizzes con respuestas de estudiantes; no se puede eliminar',
    en: 'It has quizzes with student answers, so it can’t be deleted',
  },
  quizAnsweredChange: {
    es: 'Un estudiante ya comenzó este quiz; ya no puedes cambiar las preguntas',
    en: 'A student has already started this quiz, so you can’t change the questions',
  },
  quizItemUnknown: {
    es: 'Una pregunta u opción está repetida o no es de este quiz',
    en: 'A question or option is repeated or isn’t part of this quiz',
  },
  quizTrueFalseOptions: {
    es: 'Una pregunta de verdadero o falso solo tiene esas dos opciones',
    en: 'A true or false question only has those two options',
  },
  quizIncomplete: {
    es: 'Completa el quiz antes de programarlo',
    en: 'Complete the quiz before scheduling it',
  },
  quizScheduledIncomplete: {
    es: 'Este quiz está programado; no se puede guardar incompleto',
    en: 'This quiz is scheduled, so it can’t be saved incomplete',
  },
  quizScheduledCourse: {
    es: 'Este quiz está programado; quita los horarios para cambiar el curso',
    en: 'This quiz is scheduled. Remove its schedules to change the course',
  },
  quizBadTime: { es: 'La fecha u hora no es válida', en: 'The date or time isn’t valid' },
  quizClosesBeforeOpens: {
    es: 'El cierre debe ser después de la apertura',
    en: 'The closing time must be after the opening time',
  },
  quizClosesPast: { es: 'El cierre debe ser en el futuro', en: 'The closing time must be in the future' },
  quizGroupNotInCourse: { es: 'Un grupo elegido no es de este curso', en: 'A chosen group isn’t part of this course' },
  quizScheduleNotFound: { es: 'Este grupo no tiene un horario para este quiz', en: 'This group has no schedule for this quiz' },
  quizStartedTimeLimit: {
    es: 'Un estudiante ya comenzó este quiz; ya no puedes cambiar el tiempo límite',
    en: 'A student has already started this quiz, so you can’t change the time limit',
  },
  quizStartedRemove: {
    es: 'Un estudiante de este grupo ya comenzó; no puedes quitar su horario',
    en: 'A student in this group has already started, so you can’t remove its schedule',
  },
  quizStartedOpening: {
    es: 'Un estudiante de este grupo ya comenzó; no puedes cambiar la apertura',
    en: 'A student in this group has already started, so you can’t change the opening time',
  },
  quizStartedOneAtATime: {
    es: 'Un estudiante ya comenzó este quiz; ya no puedes cambiar cómo se muestran las preguntas',
    en: 'A student has already started this quiz, so you can’t change how the questions are shown',
  },
  quizNotOpenYet: { es: 'Este quiz todavía no abre', en: 'This quiz isn’t open yet' },
  quizClosed: { es: 'Este quiz ya cerró', en: 'This quiz has closed' },
  quizHandedIn: { es: 'Ya entregaste este quiz', en: 'You’ve already handed in this quiz' },
  quizTimeUp: { es: 'Se acabó el tiempo', en: 'Time is up' },
  quizAnswerQuestion: { es: 'Esta pregunta no es de este quiz', en: 'This question isn’t part of this quiz' },
  quizAnswerOption: {
    es: 'Una opción está repetida o no es de esta pregunta',
    en: 'An option is repeated or isn’t part of this question',
  },
  quizAnswerOneOption: { es: 'Esta pregunta admite una sola opción', en: 'This question takes only one option' },
  quizAnswerText: { es: 'Solo una respuesta escrita lleva texto', en: 'Only a written answer takes text' },
  quizAttemptInProgress: {
    es: 'El estudiante todavía está respondiendo; verás sus respuestas cuando entregue',
    en: 'The student is still answering. You’ll see their answers once they hand it in',
  },
  quizResultsNotClosed: {
    es: 'El grupo todavía no ha cerrado; publica los resultados cuando cierre',
    en: 'This group hasn’t closed yet. Publish the results once it does',
  },
  quizLeftToGrade: { es: 'Faltan respuestas por calificar', en: 'Some answers still need grading' },
  quizNothingToPublish: {
    es: 'Un quiz sin preguntas escritas no necesita publicarse',
    en: 'A quiz with no written questions doesn’t need publishing',
  },
  quizPublishedTimes: {
    es: 'Los resultados de este grupo ya están publicados; no puedes cambiar su horario',
    en: 'This group’s results are published, so you can’t change its times',
  },
  quizPublishedRemove: {
    es: 'Los resultados de este grupo ya están publicados; no puedes quitar su horario',
    en: 'This group’s results are published, so you can’t remove its schedule',
  },
  quizNotCounting: {
    es: 'Marca que el quiz cuenta para la nota y elige su categoría y periodo',
    en: 'Mark the quiz as counting toward the grade and choose its category and period',
  },
  quizCountsNeedsBoth: {
    es: 'Para que el quiz cuente para la nota, elige su categoría y periodo',
    en: 'For the quiz to count toward the grade, choose its category and period',
  },
  quizCategoryNotInCourse: {
    es: 'La categoría no es de este curso',
    en: 'The category isn’t part of this course',
  },
  quizPeriodNotInSchool: {
    es: 'El periodo no es del año escolar actual de la escuela',
    en: 'The period isn’t part of the school’s current year',
  },
  quizColumnExists: {
    es: 'Este quiz ya tiene una columna en el libro de calificaciones; cambia allí su título, categoría y periodo',
    en: 'This quiz already has a gradebook column. Change its title, category and period there',
  },
  quizNoScale: {
    es: 'El curso no tiene una escala de notas configurada',
    en: 'The course has no grade scale set up',
  },
  quizGradesChanged: {
    es: 'Las notas cambiaron mientras decidías; revísalas antes de enviar',
    en: 'The grades changed while you were deciding. Review them before sending',
  },
  quizCellRepeated: { es: 'Un estudiante está repetido', en: 'A student is repeated' },
  quizColumnNoAssignment: {
    es: 'Esta calificación viene de un quiz; no se puede vincular a una asignación',
    en: 'This grade comes from a quiz, so it can’t be linked to an assignment',
  },
  quizUnpublishAdmin: {
    es: 'Solo un administrador puede retirar los resultados publicados',
    en: 'Only an administrator can take back published results',
  },
  quizAnswerPoints: {
    es: 'Los puntos van de 0 a {{ max }}, con un decimal como máximo',
    en: 'Points go from 0 to {{ max }}, with one decimal at most',
  },
  quizAnswerChanged: {
    es: 'Esta respuesta cambió mientras la calificabas; revisa los puntos antes de guardar',
    en: 'This answer changed while you were grading it. Check the points before saving',
  },
  quizAnswerUnanswered: {
    es: 'El estudiante no respondió esta pregunta',
    en: 'The student didn’t answer this question',
  },
  quizReasonRequired: {
    es: 'Escribe el motivo del cambio, entre {{ min }} y {{ max }} caracteres',
    en: 'Give the reason for the change, between {{ min }} and {{ max }} characters',
  },
  quizKeyWritten: {
    es: 'Una pregunta escrita no tiene respuestas correctas',
    en: 'A written question has no correct answers',
  },
  quizKeyNoCorrect: { es: 'Marca al menos una opción correcta', en: 'Mark at least one correct option' },
  quizKeyOneCorrect: {
    es: 'Esta pregunta admite una sola opción correcta',
    en: 'This question takes only one correct option',
  },
  quizExtensionChanged: {
    es: 'El estudiante comenzó o entregó mientras tanto; revisa antes de guardar',
    en: 'The student started or handed in meanwhile. Check before saving',
  },
  quizExtensionStudent: { es: 'Este estudiante no está en este grupo', en: 'This student isn’t in this group' },
  quizExtensionNotEnrolled: {
    es: 'Este estudiante ya no está en el curso',
    en: 'This student is no longer in the course',
  },
  quizExtensionBeforeGroup: {
    es: 'El cierre no puede ser antes del cierre del grupo',
    en: 'The closing time can’t be before the group’s',
  },
  quizExtensionNeedsClosing: {
    es: 'El grupo ya cerró; elige un cierre para el estudiante',
    en: 'The group has closed. Choose a closing time for the student',
  },
  quizExtensionNoLimit: {
    es: 'Este quiz no tiene tiempo límite; no hay minutos que añadir',
    en: 'This quiz has no time limit, so there are no minutes to add',
  },
  quizExtensionEmpty: {
    es: 'Elige un cierre o minutos extra',
    en: 'Choose a closing time or extra minutes',
  },
  quizExtensionShorter: {
    es: 'El estudiante quedaría con menos tiempo del que tiene',
    en: 'The student would have less time than they have now',
  },
  quizExtensionNotFound: {
    es: 'Este tiempo extra ya no existe',
    en: 'This extra time no longer exists',
  },
  quizExtensionUsed: {
    es: 'El estudiante ya comenzó ese intento; ya no puedes quitarlo',
    en: 'The student has already started that attempt, so you can’t take it back',
  },
  quizAttemptSuperseded: {
    es: 'Un intento posterior reemplazó a este; ya no se califica',
    en: 'A later attempt replaced this one, so it can’t be graded anymore',
  },
  courseAttendanceDenied: {
    es: 'No tienes acceso a la asistencia de este curso',
    en: 'You don’t have access to this course’s attendance',
  },
  studentAttendanceDenied: {
    es: 'No puedes ver la asistencia de este estudiante',
    en: 'You can’t view this student’s attendance',
  },
  publishedScoreNotDeletable: {
    es: 'Esta nota está publicada: no se puede eliminar. Cámbiala e indica el motivo',
    en: 'This score is published, so it can’t be deleted. Change it and give a reason',
  },
} satisfies ErrorNamespace;
