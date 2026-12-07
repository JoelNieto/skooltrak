import { CanDeactivateFn } from '@angular/router';
import { Observable } from 'rxjs';

/** A page that asks before it is left with unsaved changes (PPL-002 §7). */
export interface LeaveGuarded {
  canLeave(): boolean | Observable<boolean>;
}

/** Route guard of the student form: the page decides, because only it knows what is unsaved. */
export const studentFormLeaveGuard: CanDeactivateFn<LeaveGuarded> = (component) => component.canLeave();
