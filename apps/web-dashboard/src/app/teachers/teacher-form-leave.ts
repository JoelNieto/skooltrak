import { CanDeactivateFn } from '@angular/router';
import { LeaveGuarded } from '../students/student-form-leave';

/** Route guard of the teacher form (PPL-003-S03): the page decides, because only it knows what is unsaved. */
export const teacherFormLeaveGuard: CanDeactivateFn<LeaveGuarded> = (component) => component.canLeave();
