import { createHash } from 'node:crypto';

/**
 * What of an answer a teacher can change, in short: grading sends it back, and it no longer matches once
 * another has saved something else (ACA-004 FR .14).
 */
export const answerVersion = (points: number | null, comment: string | null) =>
  createHash('sha256')
    .update(JSON.stringify([points, comment]))
    .digest('hex')
    .slice(0, 16);
