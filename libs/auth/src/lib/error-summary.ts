// Same helper as apps/dashboard-backend/src/app/error-summary.ts: `libs/auth` cannot import from an app, and the `@/shared` barrel is mocked wholesale by most specs.
/**
 * What is safe to put in an application log about a caught error: its `code` (Prisma's `P2002`, Node's `ECONNRESET`),
 * or its message. Logging the whole error object is not: Prisma validation and request errors echo the input values
 * (names, emails, documents of minors) in their message and `meta`, and the stack adds nothing a code does not.
 * `PrismaClient*` errors without a code (validation, initialization) give their class name only, as their message is
 * the echo.
 */
export function errorSummary(error: unknown): string {
  if (error && typeof error === 'object') {
    const { code, name, message } = error as { code?: unknown; name?: unknown; message?: unknown };
    if (typeof code === 'string' && code) return code;
    if (typeof name === 'string' && name.startsWith('PrismaClient')) return name;
    if (typeof message === 'string' && message) return message;
  }
  return typeof error === 'string' ? error : 'unknown error';
}
