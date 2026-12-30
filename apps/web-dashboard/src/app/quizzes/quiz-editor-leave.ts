import { CanDeactivateFn } from '@angular/router';
import { Observable } from 'rxjs';

/** The quiz editor asks before it is left with unsaved changes, unless `nextUrl` is its own quiz. */
export interface QuizLeaveGuarded {
  canLeave(nextUrl?: string): boolean | Observable<boolean>;
}

/**
 * Route guard of the quiz editor: the page decides, because only it knows what is unsaved. It also runs when
 * only the id changes and the page is reused.
 */
export const quizEditorLeaveGuard: CanDeactivateFn<QuizLeaveGuarded> = (component, _route, _state, next) =>
  component.canLeave(next.url);
