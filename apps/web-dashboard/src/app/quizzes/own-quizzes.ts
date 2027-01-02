import { Component } from '@angular/core';
import { quizQuery, QuizTable } from './quiz-table';

/**
 * The list of the person's own quizzes, with its state in the address. Apart from the page so that it
 * leaves the address alone while another tab shows.
 */
@Component({
  selector: 'app-own-quizzes',
  imports: [QuizTable],
  host: { class: 'block' },
  template: `<app-quiz-table [query]="query" />`,
})
export class OwnQuizzes {
  protected readonly query = quizQuery({ inAddress: true });
}
