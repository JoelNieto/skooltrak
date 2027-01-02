import { TestBed } from '@angular/core/testing';
import { I18n } from '../core/i18n/i18n';

/** Switches the screen under test to English, as choosing it in the profile does. */
export async function speakEnglish(): Promise<void> {
  const i18n = TestBed.inject(I18n);
  await i18n.load('en');
  i18n.activate('en');
}

/** A key shown in place of its text. */
export const RAW_KEY = /\b(student|assignments|quizzes|nav|onboarding|channels|direct|inbox|finance|financeTitles|store|storeTitles|gradebook|gradebookTitles|attendance|teacherHome|course|courses|groups|schedule)\.[a-zA-Z]/;
