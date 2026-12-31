import { INestApplication } from '@nestjs/common';
import { json } from 'express';

/**
 * A quiz is saved whole, and 100 questions with their options don't fit the 100 KB that other
 * requests have.
 */
export const QUIZ_BODY_LIMIT = '2mb';

/** Call before the app starts listening, so this parser reads the body of the quiz routes first. */
export function useQuizBodyLimit(app: INestApplication, path: string): void {
  app.use(path, json({ limit: QUIZ_BODY_LIMIT }));
}
