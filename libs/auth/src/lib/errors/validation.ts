import { BadRequestException, HttpStatus, ValidationPipe, ValidationPipeOptions } from '@nestjs/common';
import { getMetadataStorage, ValidationError, ValidationOptions } from 'class-validator';
import { API_ERROR, errorText, ErrorParams } from './api-error';
import { ERROR_CATALOG, ErrorKey } from './catalog';
import { ValidationItem, validationTexts } from './validation-text';

const CONTEXT_KEY = 'apiErrorKey';

/** A DTO's own message with a key: `@IsNotEmpty(validationMessage('validation.nameRequired'))`. */
export function validationMessage(key: ErrorKey, params?: ErrorParams): ValidationOptions {
  return { message: errorText(key, params), context: { [CONTEXT_KEY]: { key, params } } };
}

/** The limits of the decorator that failed, named as the texts use them. */
function limits(constraint: string, args: unknown[]): ErrorParams {
  const list = (values: unknown) => (Array.isArray(values) ? values.join(', ') : String(values));
  switch (constraint) {
    case 'min':
    case 'minLength':
    case 'arrayMinSize':
      return { min: args[0] as number };
    case 'max':
    case 'maxLength':
    case 'arrayMaxSize':
      return { max: args[0] as number };
    case 'isLength':
      return { min: args[0] as number, max: args[1] as number };
    case 'isIn':
      return { values: list(args[0]) };
    case 'isEnum':
      return { values: list(args[1]) };
    case 'equals':
      return { value: String(args[0]) };
    default:
      return {};
  }
}

/** The decorator behind a failed constraint, from class-validator's own registry. */
function decorator(error: ValidationError, constraint: string) {
  const target = error.target?.constructor;
  if (!target) return undefined;
  const storage = getMetadataStorage();
  return storage
    .getTargetValidationMetadatas(target, '', false, false)
    .find(
      (metadata) =>
        metadata.propertyName === error.property &&
        (metadata.name === constraint ||
          storage.getTargetValidatorConstraints(metadata.constraintCls).some(({ name }) => name === constraint)),
    );
}

/** The messages of one failed property. `parent` is the path Nest writes before a nested message. */
function itemsOf(error: ValidationError, parent?: string): ValidationItem[] {
  const prefix = parent ? `${parent}.` : '';
  return Object.entries(error.constraints ?? {}).map(([constraint, text]): ValidationItem => {
    const keyed = error.contexts?.[constraint]?.[CONTEXT_KEY] as { key: ErrorKey; params?: ErrorParams } | undefined;
    if (keyed) return { ...keyed, prefix };
    const metadata = decorator(error, constraint);
    if (metadata?.message !== undefined) return { text: `${prefix}${text}` };

    const params = { field: `${prefix}${error.property}`, ...limits(constraint, metadata?.constraints ?? []) };
    const singular = (params as { min?: number; max?: number }).min === 1 || (params as { max?: number }).max === 1;
    const names = ERROR_CATALOG.validation as Record<string, unknown>;
    const name = singular && names[`${constraint}One`] ? `${constraint}One` : names[constraint] ? constraint : 'invalid';
    return { key: `validation.${name}` as ErrorKey, params, each: metadata?.each };
  });
}

/** Same messages, order and nesting as Nest's `ValidationPipe`. */
function flatten(errors: ValidationError[]): ValidationItem[] {
  const nested = (error: ValidationError, parentPath?: string): ValidationItem[] => {
    const path = parentPath ? `${parentPath}.${error.property}` : error.property;
    return (error.children ?? []).flatMap((child) => [
      ...(child.children?.length ? nested(child, path) : []),
      ...itemsOf(child, path),
    ]);
  };
  return errors.flatMap((error) => (error.children?.length ? nested(error) : itemsOf(error)));
}

/**
 * The `ValidationPipe` of both backends and of routes with their own options: the usual `400` with a
 * `message` array, which `ApiExceptionFilter` writes in the caller's language.
 */
export function createValidationPipe(options: ValidationPipeOptions = {}): ValidationPipe {
  return new ValidationPipe({
    transform: true,
    ...options,
    exceptionFactory: (errors: ValidationError[]) => {
      const items = flatten(errors);
      return new BadRequestException({
        message: validationTexts(items, 'es'),
        error: 'Bad Request',
        statusCode: HttpStatus.BAD_REQUEST,
        [API_ERROR]: { items },
      });
    },
  });
}
