import { Route } from '@angular/router';
import { directMatcher } from './communication/direct-route';
import {
  adminGuard,
  authGuard,
  onboardingCompletedGuard,
  onboardingGuard,
  parentGuard,
  staffGuard,
  permissionGuard,
  studentGuard,
  teacherGuard,
} from './auth/auth.guard';
import { forgetInvitationLanguage, invitationLinkLanguage } from './core/invitation-language';
import { withTexts } from './core/i18n/with-texts';
import { languageGuard } from './core/language.guard';
import { TranslationKey } from './core/i18n/i18n';
import { translatedTitle } from './core/title.strategy';
import { STORE_ROUTES, storeTexts } from './store/store.routes';
import { manageStoreGuard } from './store/guards/manage-store.guard';
import { quizEditorLeaveGuard } from './quizzes/quiz-editor-leave';
import { unsavedChangesGuard } from './gradebook/unsaved-changes';
import { studentFormLeaveGuard } from './students/student-form-leave';
import { teacherFormLeaveGuard } from './teachers/teacher-form-leave';
import { ownTeacherEditGuard } from './teachers/teacher-own';

// Feature texts, imported dynamically so they stay out of the first page.
const familyTexts = () => import('./parent/i18n/family.texts').then((m) => m.FAMILY_TEXTS);
const coursesTexts = () => import('./courses/i18n/courses.texts').then((m) => m.COURSES_TEXTS);
const courseTexts = () => import('./courses/i18n/course.texts').then((m) => m.COURSE_TEXTS);
const scheduleTexts = () => import('./schedule/i18n/schedule.texts').then((m) => m.SCHEDULE_TEXTS);
const studentTexts = () => import('./students/i18n/student.texts').then((m) => m.STUDENT_TEXTS);
const assignmentsTexts = () => import('./assignments/i18n/assignments.texts').then((m) => m.ASSIGNMENTS_TEXTS);
const filesTexts = () => import('./files/i18n/files.texts').then((m) => m.FILES_TEXTS);
const groupsTexts = () => import('./groups/i18n/groups.texts').then((m) => m.GROUPS_TEXTS);
const quizzesTexts = () => import('./quizzes/i18n/quizzes.texts').then((m) => m.QUIZZES_TEXTS);
const onboardingTexts = () => import('./onboarding/i18n/onboarding.texts').then((m) => m.ONBOARDING_TEXTS);
const channelsTexts = () => import('./communication/i18n/channels.texts').then((m) => m.CHANNELS_TEXTS);
const directTexts = () => import('./communication/i18n/direct.texts').then((m) => m.DIRECT_TEXTS);
const inboxTexts = () => import('./communication/i18n/inbox.texts').then((m) => m.INBOX_TEXTS);
const noticesTexts = () => import('./communication/i18n/notices.texts').then((m) => m.NOTICES_TEXTS);
const gradebookTexts = () => import('./gradebook/i18n/gradebook.texts').then((m) => m.GRADEBOOK_TEXTS);
const attendanceTexts = () => import('./attendance/i18n/attendance.texts').then((m) => m.ATTENDANCE_TEXTS);
const teacherHomeTexts = () => import('./teacher-home/i18n/teacher-home.texts').then((m) => m.TEACHER_HOME_TEXTS);
const financeTexts = () => import('./finance/i18n/finance.texts').then((m) => m.FINANCE_TEXTS);

export const DASHBOARD_ROUTES: Route[] = [
  {
    path: 'login',
    loadComponent: () => import('./auth/login'),
    data: translatedTitle('login.title'),
  },
  {
    path: 'register',
    loadComponent: () => import('./auth/register'),
    data: translatedTitle('register.title'),
  },
  {
    path: 'forgot-password',
    loadComponent: () => import('./auth/forgot-password'),
    data: translatedTitle('forgotPassword.title'),
  },
  {
    path: 'reset-password',
    loadComponent: () => import('./auth/reset-password'),
    data: translatedTitle('resetPassword.title'),
    canActivate: [invitationLinkLanguage],
    canDeactivate: [forgetInvitationLanguage],
  },
  {
    path: 'accept-invitation/:id',
    loadComponent: () => import('./auth/accept-invitation'),
    data: translatedTitle('acceptInvitation.title'),
    canActivate: [invitationLinkLanguage],
    canDeactivate: [forgetInvitationLanguage],
  },
  {
    // IAM-001: organization admin invitation link (public; the token is the credential).
    path: 'invitacion/:token',
    loadComponent: () => import('./auth/accept-org-invitation'),
    data: translatedTitle('orgInvitation.title'),
  },
  {
    path: 'auth/magic-link',
    loadComponent: () => import('./auth/magic-link-request'),
    data: translatedTitle('magicLink.title'),
  },
  {
    path: 'auth/magic-link-callback',
    loadComponent: () => import('./auth/magic-link-callback'),
    data: translatedTitle('magicLinkCallback.title'),
  },
  {
    path: 'onboarding/connect-child',
    loadComponent: () => import('./auth/connect-child'),
    data: translatedTitle('connectChild.title'),
  },
  {
    path: 'onboarding',
    canActivate: [onboardingGuard, languageGuard],
    children: [
      {
        path: 'choose-path',
        loadComponent: () => import('./onboarding/choose-path'),
        data: translatedTitle('onboardingTitles.choosePath'),
        ...withTexts(onboardingTexts),
      },
      {
        path: 'create-school',
        loadComponent: () => import('./onboarding/create-school'),
        title: 'Crear escuela | Skooltrak',
      },
      {
        path: 'join-school',
        loadComponent: () => import('./onboarding/join-school'),
        data: translatedTitle('onboardingTitles.joinSchool'),
        ...withTexts(onboardingTexts),
      },
      {
        path: 'select-role',
        loadComponent: () => import('./onboarding/select-role'),
        data: translatedTitle('onboardingTitles.selectRole'),
        ...withTexts(onboardingTexts),
      },
      {
        path: 'confirm-request',
        loadComponent: () => import('./onboarding/confirm-request'),
        data: translatedTitle('onboardingTitles.confirmRequest'),
        ...withTexts(onboardingTexts),
      },
      {
        path: 'verify-student',
        loadComponent: () => import('./onboarding/verify-student'),
        data: translatedTitle('onboardingTitles.verifyStudent'),
        ...withTexts(onboardingTexts),
      },
      {
        path: 'verify-parent',
        loadComponent: () => import('./onboarding/verify-parent'),
        data: translatedTitle('onboardingTitles.verifyParent'),
        ...withTexts(onboardingTexts),
      },
      {
        path: 'waiting-approval',
        loadComponent: () => import('./onboarding/waiting-approval'),
        data: translatedTitle('onboardingTitles.waitingApproval'),
        ...withTexts(onboardingTexts),
      },
      {
        path: 'setup',
        loadComponent: () => import('./onboarding/setup-wizard'),
        title: 'Configuración inicial | Skooltrak',
      },
      {
        path: 'acknowledge',
        redirectTo: 'create-school',
        pathMatch: 'full',
      },
      { path: '', redirectTo: 'choose-path', pathMatch: 'full' },
    ],
  },

  {
    // ACA-004 FR .9: taking a quiz, outside the shell so that nothing but the quiz is on screen.
    path: 'quizzes/:id/take',
    canActivate: [authGuard, onboardingCompletedGuard, languageGuard, permissionGuard('VIEW_QUIZZES')],
    canDeactivate: [quizEditorLeaveGuard],
    loadComponent: () => import('./quizzes/quiz-take'),
    data: translatedTitle('nav.quizzes'),
    ...withTexts(quizzesTexts),
  },
  {
    path: '',
    canActivate: [authGuard, onboardingCompletedGuard, languageGuard],
    canActivateChild: [authGuard],
    title: 'Software Educativo | Skooltrak',
    loadComponent: () => import('./core/dashboard'),
    children: [
      {
        path: 'home',
        canMatch: [adminGuard],
        loadComponent: () => import('./home'),
      },
      {
        path: 'store',
        children: [
          {
            path: '',
            pathMatch: 'full',
            loadComponent: () => import('./store/pages/school-picker-standalone'),
            data: translatedTitle('storeTitles.schools'),
            ...withTexts(storeTexts),
          },
          // Before ':schoolSlug': "manage" is a reserved school link (STO-001-S01).
          {
            path: 'manage',
            canActivate: [manageStoreGuard],
            children: [
              { path: '', pathMatch: 'full', loadComponent: () => import('./store/manage/stores-page') },
              {
                path: ':schoolId',
                children: [
                  { path: '', pathMatch: 'full', loadComponent: () => import('./store/manage/store-manage-entry') },
                  { path: 'activar', loadComponent: () => import('./store/manage/store-activation-page') },
                  { path: 'resumen', loadComponent: () => import('./store/manage/store-summary-page') },
                  { path: 'pedidos', pathMatch: 'full', loadComponent: () => import('./store/manage/store-orders-board') },
                  // STO-001-S18: printing. "imprimir" is a literal segment, matched before ":orderId".
                  {
                    path: 'pedidos/imprimir',
                    loadComponent: () => import('./store/manage/store-classroom-print-page'),
                  },
                  {
                    path: 'pedidos/:orderId/etiqueta',
                    loadComponent: () => import('./store/manage/store-order-label-page'),
                  },
                  { path: 'productos', pathMatch: 'full', loadComponent: () => import('./store/manage/store-products-page') },
                  // STO-001-S14: "nuevo" before ":productId".
                  { path: 'productos/nuevo', loadComponent: () => import('./store/manage/store-product-editor-page') },
                  {
                    path: 'productos/:productId',
                    loadComponent: () => import('./store/manage/store-product-editor-page'),
                  },
                  { path: 'configuracion', loadComponent: () => import('./store/manage/store-settings-page') },
                ],
              },
            ],
          },
          {
            path: ':schoolSlug',
            children: STORE_ROUTES,
          },
        ],
      },
      {
        path: 'home',
        canMatch: [teacherGuard],
        loadComponent: () => import('./teacher-home'),
        data: translatedTitle('nav.home'),
        ...withTexts(teacherHomeTexts, attendanceTexts),
      },
      {
        path: 'home',
        canMatch: [studentGuard],
        loadComponent: () => import('./student-home'),
        data: translatedTitle('nav.home'),
        ...withTexts(studentTexts, noticesTexts, quizzesTexts),
      },
      {
        path: 'home',
        canMatch: [parentGuard],
        loadComponent: () => import('./parent-home'),
        data: translatedTitle('nav.home'),
        ...withTexts(familyTexts, noticesTexts),
      },
      // COM-004: school office staff's home is the school inbox until they get one of their own (S05).
      {
        path: 'home',
        canMatch: [staffGuard],
        loadComponent: () => import('./communication/inbox'),
        ...withTexts(inboxTexts),
      },
      {
        path: 'courses',
        canActivate: [permissionGuard('VIEW_COURSES')],
        loadComponent: () => import('./courses/courses'),
        data: translatedTitle('nav.courses'),
        ...withTexts(coursesTexts),
      },
      {
        path: 'courses/:id',
        canActivate: [permissionGuard('VIEW_COURSES')],
        canDeactivate: [unsavedChangesGuard],
        loadComponent: () => import('./courses/course'),
        // Its title until the course, whose name it then takes, arrives.
        data: translatedTitle('nav.courses'),
        // Its Canales tab embeds a channel, its Quizzes tab lists quizzes, its grades tab is the gradebook and
        // it has an attendance tab. Kinds of work are named as in assignments.
        ...withTexts(courseTexts, assignmentsTexts, channelsTexts, quizzesTexts, gradebookTexts, attendanceTexts),
      },
      {
        path: 'financial-module',
        canActivate: [permissionGuard('VIEW_FINANCIALS')],
        loadComponent: () => import('./finance/admin/finance-shell'),
        children: [
          { path: '', pathMatch: 'full', redirectTo: 'accounts' },
          { path: 'accounts', loadComponent: () => import('./finance/admin/accounts-page') },
          { path: 'accounts/:id', loadComponent: () => import('./finance/admin/account-page') },
          { path: 'payments', loadComponent: () => import('./finance/admin/payments-page') },
          {
            path: 'payments/:id',
            loadComponent: () => import('./finance/receipt-view'),
            data: translatedTitle('financeTitles.receipt'),
            ...withTexts(financeTexts),
          },
          {
            path: 'catalog',
            canActivate: [permissionGuard('MANAGE_FINANCIALS')],
            loadComponent: () => import('./finance/admin/catalog-page'),
          },
          {
            path: 'charges/generate',
            canActivate: [permissionGuard('MANAGE_FINANCIALS')],
            loadComponent: () => import('./finance/admin/generate-page'),
          },
        ],
      },
      {
        path: 'assignments',
        canActivate: [permissionGuard('VIEW_ASSIGNMENTS')],
        loadComponent: () => import('./assignments/assignments'),
        data: translatedTitle('nav.assignments'),
        ...withTexts(assignmentsTexts),
      },
      {
        path: 'assignments/:id',
        canActivate: [permissionGuard('VIEW_ASSIGNMENTS')],
        loadComponent: () => import('./assignments/assignment'),
        data: translatedTitle('nav.assignments'),
        ...withTexts(assignmentsTexts),
      },
      {
        path: 'teachers',
        canActivate: [permissionGuard('VIEW_TEACHERS')],
        loadComponent: () => import('./teachers/teachers'),
      },
      {
        path: 'teachers/new',
        canActivate: [permissionGuard('MANAGE_TEACHERS')],
        canDeactivate: [teacherFormLeaveGuard],
        loadComponent: () => import('./teachers/teacher-form'),
      },
      {
        path: 'teachers/:id',
        canActivate: [permissionGuard('VIEW_TEACHERS')],
        loadComponent: () => import('./teachers/teacher'),
      },
      {
        // The teacher edits themself with VIEW_TEACHERS alone; the form and the API decide from `sections.edit`.
        // One's own record goes to `/profile/teacher` (PPL-003-S04), admins and MANAGE_TEACHERS holders who are the teacher included.
        path: 'teachers/:id/edit',
        canActivate: [permissionGuard('VIEW_TEACHERS'), ownTeacherEditGuard],
        canDeactivate: [teacherFormLeaveGuard],
        loadComponent: () => import('./teachers/teacher-form'),
      },
      {
        path: 'grades/:id',
        canActivate: [permissionGuard('VIEW_GRADES')],
        loadComponent: () => import('./grades/grade'),
        data: translatedTitle('gradebookTitles.grade'),
        ...withTexts(gradebookTexts),
      },
      {
        path: 'quizzes',
        canActivate: [permissionGuard('VIEW_QUIZZES')],
        loadComponent: () => import('./quizzes/quizzes'),
        data: translatedTitle('nav.quizzes'),
        ...withTexts(quizzesTexts),
      },
      // `quizzes/new` too: one route, so the first save changes the address without leaving the page.
      {
        path: 'quizzes/:id',
        canActivate: [permissionGuard('MANAGE_QUIZZES')],
        canDeactivate: [quizEditorLeaveGuard],
        loadComponent: () => import('./quizzes/quiz-editor'),
        data: translatedTitle('nav.quizzes'),
        ...withTexts(quizzesTexts),
      },
      {
        // ACA-004 FR .24: a quiz another teacher shared, to read and copy.
        path: 'quizzes/shared/:id',
        canActivate: [permissionGuard('MANAGE_QUIZZES')],
        loadComponent: () => import('./quizzes/quiz-shared'),
        data: translatedTitle('nav.quizzes'),
        ...withTexts(quizzesTexts),
      },
      {
        path: 'quizzes/:id/attempts/:attemptId',
        canActivate: [permissionGuard('MANAGE_QUIZZES')],
        loadComponent: () => import('./quizzes/quiz-attempt'),
        data: translatedTitle('nav.quizzes'),
        ...withTexts(quizzesTexts),
      },
      {
        // ACA-004 FR .14: the written answers of a group, one at a time.
        path: 'quizzes/:id/grade',
        canActivate: [permissionGuard('MANAGE_QUIZZES')],
        canDeactivate: [quizEditorLeaveGuard],
        loadComponent: () => import('./quizzes/quiz-grade'),
        data: translatedTitle('nav.quizzes'),
        ...withTexts(quizzesTexts),
      },
      {
        // ACA-004 FR .18, .19: what a sending to the gradebook would write.
        path: 'quizzes/:id/gradebook',
        canActivate: [permissionGuard('MANAGE_QUIZZES'), permissionGuard('MANAGE_GRADES')],
        loadComponent: () => import('./quizzes/quiz-gradebook'),
        data: translatedTitle('nav.quizzes'),
        ...withTexts(quizzesTexts),
      },
      { path: 'quizzes/:id/edit', redirectTo: 'quizzes/:id' },
      {
        path: 'files',
        canActivate: [permissionGuard('VIEW_FILES')],
        loadComponent: () => import('./files/files'),
        data: translatedTitle('nav.files'),
        ...withTexts(filesTexts),
      },
      {
        path: 'students',
        canActivate: [permissionGuard('VIEW_STUDENTS')],
        loadComponent: () => import('./students/students'),
      },
      {
        // Guardian photo proposals awaiting review (PPL-001 FR .11).
        path: 'photo-proposals',
        canActivate: [permissionGuard('MANAGE_PROFILE_PHOTOS')],
        loadComponent: () => import('./students/photo-proposal-review'),
      },
      {
        // Guardian change requests awaiting review (PPL-002 FR .13); the server lists only the sections the caller may review.
        path: 'change-requests',
        canActivate: [permissionGuard('MANAGE_STUDENTS', 'VIEW_STUDENT_HEALTH')],
        loadComponent: () => import('./students/change-request-review'),
      },
      {
        path: 'students/new',
        canActivate: [permissionGuard('MANAGE_STUDENTS')],
        canDeactivate: [studentFormLeaveGuard],
        loadComponent: () => import('./students/student-form'),
      },
      {
        path: 'students/:id',
        loadComponent: () => import('./students/student'),
      },
      {
        path: 'students/:id/grade-report',
        canActivate: [permissionGuard('VIEW_STUDENTS')],
        loadComponent: () => import('./students/grade-report'),
      },
      {
        path: 'students/:id/edit',
        canActivate: [permissionGuard('MANAGE_STUDENTS')],
        canDeactivate: [studentFormLeaveGuard],
        loadComponent: () => import('./students/student-form'),
      },
      {
        // The parent directory for staff (admins, teachers, office staff); admins also have it in Administración.
        path: 'parents',
        canActivate: [permissionGuard('VIEW_PARENTS')],
        loadComponent: () => import('./admin/pages/parent-management'),
        data: { standalone: true },
        title: 'Padres y acudientes | Skooltrak',
      },
      {
        path: 'groups',
        canActivate: [permissionGuard('VIEW_CLASS_GROUPS')],
        loadComponent: () => import('./groups/groups'),
        data: translatedTitle('nav.groups'),
        ...withTexts(groupsTexts),
      },
      {
        path: 'groups/:id',
        canActivate: [permissionGuard('VIEW_CLASS_GROUPS')],
        loadComponent: () => import('./groups/group'),
        data: translatedTitle('nav.groups'),
        ...withTexts(groupsTexts, scheduleTexts),
      },

      {
        path: 'student/schedule',
        canActivate: [permissionGuard('VIEW_SCHEDULES')],
        loadComponent: () => import('./schedule/my-schedule-page'),
        data: { audience: 'student', ...translatedTitle('nav.mySchedule') },
        ...withTexts(scheduleTexts),
      },
      {
        path: 'teacher/schedule',
        canActivate: [permissionGuard('VIEW_SCHEDULES')],
        loadComponent: () => import('./schedule/my-schedule-page'),
        data: { audience: 'teacher', ...translatedTitle('nav.mySchedule') },
        ...withTexts(scheduleTexts),
      },
      {
        path: 'parent/schedule',
        canActivate: [permissionGuard('VIEW_SCHEDULES')],
        loadComponent: () => import('./schedule/my-schedule-page'),
        data: { audience: 'parent', ...translatedTitle('nav.schedule') },
        ...withTexts(scheduleTexts),
      },
      {
        // The student's assignments are *Asignaciones*; old links and bookmarks land there (LOC-001-S10).
        path: 'student/assignments',
        redirectTo: 'assignments',
      },
      {
        // ASM-001-S08: every role's notifications live at /notifications.
        path: 'student/notifications',
        redirectTo: 'notifications',
      },
      {
        path: 'notifications',
        loadComponent: () => import('./notifications/notifications-page'),
        data: translatedTitle('notifications.title'),
      },
      {
        path: 'student/attendance',
        canActivate: [permissionGuard('VIEW_ATTENDANCE')],
        loadComponent: () => import('./students/student-attendance'),
        data: translatedTitle('nav.attendance'),
        ...withTexts(studentTexts),
      },
      {
        // The sample attendance page is gone; saved links land on the home.
        path: 'teacher/attendance',
        redirectTo: 'home',
      },
      {
        path: 'teacher/gradebook',
        canActivate: [permissionGuard('MANAGE_GRADES')],
        canDeactivate: [unsavedChangesGuard],
        loadComponent: () => import('./gradebook/gradebook-page'),
        data: translatedTitle('nav.gradebook'),
        ...withTexts(gradebookTexts),
      },
      // COM-003: channels and direct messages, the only two ways to communicate.
      { path: 'communication', redirectTo: 'communication/channels', pathMatch: 'full' },
      {
        path: 'communication/channels',
        canActivate: [permissionGuard('COMMUNICATION_VIEW')],
        loadComponent: () => import('./communication/channels'),
        data: translatedTitle('communication.titles.channels'),
        ...withTexts(channelsTexts),
      },
      {
        path: 'communication/channels/new',
        canActivate: [permissionGuard('COMMUNICATION_CHANNELS')],
        loadComponent: () => import('./communication/channel-form'),
        data: translatedTitle('communication.titles.newChannel'),
        ...withTexts(channelsTexts),
      },
      {
        path: 'communication/channels/:id/edit',
        canActivate: [permissionGuard('COMMUNICATION_CHANNELS')],
        loadComponent: () => import('./communication/channel-form'),
        data: translatedTitle('communication.titles.editChannel'),
        ...withTexts(channelsTexts),
      },
      {
        path: 'communication/channels/:id/members',
        canActivate: [permissionGuard('COMMUNICATION_CHANNELS')],
        loadComponent: () => import('./communication/channel-members'),
        data: translatedTitle('communication.titles.members'),
        ...withTexts(channelsTexts),
      },
      {
        path: 'communication/channels/:id',
        canActivate: [permissionGuard('COMMUNICATION_VIEW')],
        loadComponent: () => import('./communication/channel'),
        data: translatedTitle('communication.titles.channel'),
        ...withTexts(channelsTexts),
      },
      // COM-006 FR .5: one route for the list and a conversation, so choosing a row keeps the page (and its list) alive.
      {
        matcher: directMatcher,
        canActivate: [permissionGuard('COMMUNICATION_DIRECT')],
        loadComponent: () => import('./communication/direct'),
        data: translatedTitle('communication.titles.direct'),
        ...withTexts(directTexts),
      },
      // COM-004 FR .9: the school inbox (Personal de la escuela), for its handlers.
      {
        path: 'communication/inbox',
        canActivate: [permissionGuard('COMMUNICATION_INBOX')],
        loadComponent: () => import('./communication/inbox'),
        data: translatedTitle('communication.titles.inbox'),
        ...withTexts(inboxTexts),
      },
      {
        path: 'communication/inbox/:id',
        canActivate: [permissionGuard('COMMUNICATION_INBOX')],
        loadComponent: () => import('./communication/inbox'),
        data: translatedTitle('communication.titles.inbox'),
        ...withTexts(inboxTexts),
      },
      // COM-003 FR .20, BR .14: reported conversations, read-only, for admins.
      {
        path: 'communication/direct-reports',
        canMatch: [adminGuard],
        loadComponent: () => import('./communication/direct-reports'),
        data: translatedTitle('communication.titles.directReports'),
        ...withTexts(directTexts),
      },
      {
        path: 'communication/direct-reports/:id',
        canMatch: [adminGuard],
        loadComponent: () => import('./communication/direct-reports'),
        data: translatedTitle('communication.titles.directReports'),
        ...withTexts(directTexts),
      },
      {
        // The empty reports page is gone; saved links land on the home.
        path: 'teacher/reports',
        redirectTo: 'home',
      },
      {
        path: 'parent/portal',
        canActivate: [permissionGuard('VIEW_GRADES')],
        loadComponent: () => import('./parent/parent-portal'),
        data: translatedTitle('nav.portal'),
        ...withTexts(familyTexts),
      },
      {
        path: 'parent/progress',
        canActivate: [permissionGuard('VIEW_GRADES')],
        loadComponent: () => import('./parent/parent-child-progress'),
        data: translatedTitle('nav.progress'),
        ...withTexts(familyTexts),
      },
      {
        path: 'parent/notifications',
        redirectTo: 'notifications',
      },
      {
        path: 'parent/finances',
        canActivate: [permissionGuard('VIEW_FINANCIALS')],
        loadComponent: () => import('./parent/parent-finances'),
        data: translatedTitle('nav.accountStatement'),
        ...withTexts(financeTexts),
      },
      {
        path: 'parent/finances/pay',
        canActivate: [permissionGuard('PAY_FINANCIALS')],
        loadComponent: () => import('./parent/parent-pay'),
        data: translatedTitle('financeTitles.pay'),
        ...withTexts(financeTexts),
      },
      {
        path: 'parent/finances/receipts/:id',
        canActivate: [permissionGuard('VIEW_FINANCIALS')],
        loadComponent: () => import('./finance/receipt-view'),
        data: {
          ...translatedTitle('financeTitles.receipt'),
          backLink: '/parent/finances',
          backLabel: 'nav.accountStatement' satisfies TranslationKey,
        },
        ...withTexts(financeTexts),
      },
      {
        path: 'profile',
        loadComponent: () => import('./profile'),
      },
      {
        // The teacher's own form (PPL-003-S04): loads `GET /teachers/me`; the API answers 404 to a caller with no teacher record.
        path: 'profile/teacher',
        canDeactivate: [teacherFormLeaveGuard],
        data: { own: true },
        loadComponent: () => import('./teachers/teacher-form'),
        title: 'Mi perfil docente | Skooltrak',
      },
      {
        // *Ver como familia*: the profile as a guardian gets it (`GET /teachers/me?as=family`).
        path: 'profile/teacher/preview',
        data: { preview: true },
        loadComponent: () => import('./teachers/teacher'),
        title: 'Así te ven las familias | Skooltrak',
      },
      {
        path: 'change-password',
        loadComponent: () => import('./auth/change-password'),
        title: 'Cambiar contraseña | Skooltrak',
      },
      {
        path: 'schools/new',
        canActivate: [permissionGuard('MANAGE_SCHOOLS')],
        loadComponent: () => import('./admin/pages/school-form'),
      },
      {
        path: 'schools/:id',
        canActivate: [permissionGuard('VIEW_SCHOOLS')],
        loadComponent: () => import('./admin/pages/school'),
      },
      {
        path: 'schools/:id/edit',
        canActivate: [permissionGuard('MANAGE_SCHOOLS')],
        loadComponent: () => import('./admin/pages/school-form'),
      },
      {
        path: 'admin',
        canActivate: [permissionGuard('MANAGE_SCHOOLS')],
        loadComponent: () => import('./admin/admin'),
        children: [
          {
            path: 'schools',
            loadComponent: () => import('./admin/pages/schools'),
          },
          {
            path: 'organization',
            loadComponent: () => import('./admin/pages/organization'),
          },
          {
            path: 'subjects',
            loadComponent: () => import('./admin/pages/subjects'),
          },
          {
            path: 'courses',
            loadComponent: () => import('./admin/pages/courses'),
            // Its filters are the ones of the staff's course list.
            ...withTexts(coursesTexts),
          },
          {
            path: 'class-groups',
            loadComponent: () => import('./admin/pages/class-groups'),
          },
          {
            path: 'study-plans',
            loadComponent: () => import('./admin/pages/study-plans'),
          },
          {
            path: 'degrees',
            loadComponent: () => import('./admin/pages/degrees'),
          },
          {
            path: 'parents',
            loadComponent: () => import('./admin/pages/parent-management'),
          },
          {
            path: 'join-requests',
            loadComponent: () => import('./admin/pages/join-requests'),
            title: 'Solicitudes de ingreso | Skooltrak',
          },
          {
            path: 'imports',
            canActivate: [permissionGuard('MANAGE_STUDENTS')],
            loadComponent: () => import('./admin/pages/imports'),
            title: 'Importación masiva | Skooltrak',
          },
          {
            path: 'attendance-reporting',
            loadComponent: () => import('./admin/pages/attendance-reporting'),
          },

          {
            path: 'events-calendar',
            loadComponent: () => import('./admin/pages/events-calendar'),
          },
          {
            path: '',
            pathMatch: 'full',
            loadComponent: () => import('./admin/pages/overview'),
            title: 'Administración | Skooltrak',
          },
        ],
      },
      {
        path: '',
        redirectTo: 'home',
        pathMatch: 'full',
      },
    ],
  },
  {
    path: '**',
    loadComponent: () => import('./not-found'),
    data: translatedTitle('notFound.title'),
  },
];
