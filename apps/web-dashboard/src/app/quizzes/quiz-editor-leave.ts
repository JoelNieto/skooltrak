import { CanDeactivateFn } from '@angular/router';
import type { LeaveGuarded } from '../students/student-form-leave';

/** Route guard of the quiz editor: the page decides, because only it knows what is unsaved. */
export const quizEditorLeaveGuard: CanDeactivateFn<LeaveGuarded> = (component) => component.canLeave();
