import { ArgumentsHost, Catch, HttpException, HttpStatus, Inject, IntrinsicException, Logger } from '@nestjs/common';
import { BaseExceptionFilter, ModuleRef } from '@nestjs/core';
import { STATUS_CODES } from 'node:http';
import type { AuthenticatedRequest } from '../auth.guard';
import { DEFAULT_LANGUAGE, Language, resolveLanguage } from '../language/language';
import { PrismaService } from '../prisma.service';
import { languageFromHeader } from './accept-language';
import { API_ERROR, ApiErrorBody, errorText } from './api-error';
import { validationTexts } from './validation-text';
import type { ValidationErrorBody } from './validation-text';

/** The body of an error that carries a key, from `apiError` or from the validation pipe. */
type KeyedBody = Record<string, unknown> & { [API_ERROR]?: ApiErrorBody[typeof API_ERROR] | ValidationErrorBody[typeof API_ERROR] };

/**
 * Writes error messages in the caller's language (BR-LOC-001.11). Status codes and every other field
 * of the body stay as the exception set them; an exception without a key passes through.
 */
@Catch()
export class ApiExceptionFilter extends BaseExceptionFilter {
  @Inject(ModuleRef)
  private readonly moduleRef!: ModuleRef;

  private readonly errorLogger = new Logger('ExceptionsHandler');

  override catch(exception: unknown, host: ArgumentsHost): void {
    if (host.getType() !== 'http') return super.catch(exception, host);

    if (exception instanceof HttpException) {
      const body = exception.getResponse() as KeyedBody | string;
      if (typeof body !== 'object' || !body[API_ERROR]) return super.catch(exception, host);
      void this.reply(host, (language) => this.translated(exception, body, language));
      return;
    }

    // Errors from HTTP middleware (body too large, say) carry their own status and text.
    const error = exception as { statusCode?: number; message?: string } | undefined;
    if (error?.statusCode && error.message) return super.catch(exception, host);

    if (!(exception instanceof IntrinsicException)) this.errorLogger.error(exception);
    void this.reply(host, (language) => {
      const statusCode = HttpStatus.INTERNAL_SERVER_ERROR;
      return new HttpException({ statusCode, message: errorText('common.internal', undefined, language) }, statusCode);
    });
  }

  /** The header, else the user's own choice, else their active organization's default, else Spanish. */
  protected async language(request: AuthenticatedRequest): Promise<Language> {
    const fromHeader = languageFromHeader(request.headers['accept-language']);
    if (fromHeader) return fromHeader;
    const { user } = request;
    if (user?.language) return user.language;
    if (!user?.organizationId) return DEFAULT_LANGUAGE;
    try {
      const prisma = this.moduleRef.get(PrismaService, { strict: false });
      const organization = await prisma.organization.findUnique({
        where: { id: user.organizationId },
        select: { defaultLanguage: true },
      });
      return resolveLanguage(null, organization?.defaultLanguage);
    } catch {
      return DEFAULT_LANGUAGE;
    }
  }

  private async reply(host: ArgumentsHost, build: (language: Language) => HttpException): Promise<void> {
    const language = await this.language(host.switchToHttp().getRequest<AuthenticatedRequest>());
    super.catch(build(language), host);
  }

  private translated(exception: HttpException, body: KeyedBody, language: Language): HttpException {
    const keyed = body[API_ERROR] as NonNullable<KeyedBody[typeof API_ERROR]>;
    const message = 'items' in keyed ? validationTexts(keyed.items, language) : errorText(keyed.key, keyed.params, language);
    const status = exception.getStatus();
    // A body that sets its own `statusCode` is sent as it is. Otherwise it gets what Nest adds to a
    // plain message: `statusCode`, and `error` for its built-in exceptions.
    if ('statusCode' in body) return new HttpException({ ...body, message }, status);
    const extra: Record<string, unknown> = { ...body };
    delete extra['message'];
    const error = exception.constructor === HttpException ? {} : { error: STATUS_CODES[status] };
    return new HttpException({ message, ...error, statusCode: status, ...extra }, status);
  }
}

/** BR-LOC-001.12: the platform admin console is Spanish, whatever the header or the user's choice. */
@Catch()
export class SpanishApiExceptionFilter extends ApiExceptionFilter {
  protected override async language(): Promise<Language> {
    return 'es';
  }
}
