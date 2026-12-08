import { errorSummary } from './error-summary';

describe('errorSummary', () => {
  it('prefers the code of the error', () => {
    expect(errorSummary(Object.assign(new Error('Unique constraint failed on email=ana@example.com'), { code: 'P2002' }))).toBe('P2002');
  });

  it('gives only the class name of a Prisma error without a code, whose message echoes the input', () => {
    const error = new Error('Invalid `prisma.student.create()` invocation: email: "ana@example.com"');
    error.name = 'PrismaClientValidationError';
    expect(errorSummary(error)).toBe('PrismaClientValidationError');
  });

  it('gives the message of any other error', () => {
    expect(errorSummary(new Error('SMTP timeout'))).toBe('SMTP timeout');
  });

  it('copes with values that are not errors', () => {
    expect(errorSummary('boom')).toBe('boom');
    expect(errorSummary(undefined)).toBe('unknown error');
    expect(errorSummary({})).toBe('unknown error');
  });
});
