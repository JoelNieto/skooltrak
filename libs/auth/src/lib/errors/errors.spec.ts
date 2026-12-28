import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayNotEmpty,
  Equals,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEmail,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { describe, expect, it } from 'vitest';
import { AcceptOrgInvitationInput } from '../dto/accept-org-invitation.input';
import { CreateFirstSchoolInput } from '../dto/create-first-school.input';
import { CreateOrganizationWithInvitationInput } from '../organizations/dto/create-organization-with-invitation.input';
import { languageFromHeader } from './accept-language';
import { API_ERROR, apiError, errorText } from './api-error';
import { ERROR_CATALOG } from './catalog';
import { createValidationPipe } from './validation';
import { ValidationItem, validationTexts } from './validation-text';

describe('error catalog', () => {
  const entries = Object.entries(ERROR_CATALOG).flatMap(([namespace, keys]) =>
    Object.entries(keys).map(([name, texts]) => [`${namespace}.${name}`, texts] as const),
  );
  const params = (text: string) => [...text.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((match) => match[1]).sort();

  it.each(entries)('%s has both languages with the same values', (_key, texts) => {
    expect(texts.es.trim()).not.toBe('');
    expect(texts.en.trim()).not.toBe('');
    expect(params(texts.en)).toEqual(params(texts.es));
  });

  it('writes the values into the text', () => {
    expect(errorText('validation.max', { field: 'price', max: 10 }, 'en')).toBe('price must not be greater than 10');
    expect(errorText('validation.max', { field: 'price', max: 10 })).toBe('price no puede ser mayor que 10');
  });

  it('builds a body whose exception message is the Spanish text and whose key is not serialized', () => {
    const error = new ForbiddenException(apiError('access.schoolDenied'));

    expect(error.message).toBe('La escuela no pertenece a tu organización');
    expect(JSON.parse(JSON.stringify(error.getResponse()))).toEqual({ message: error.message });
  });
});

describe('Accept-Language', () => {
  it.each(['es', 'en'])('reads a bare %s', (tag) => {
    expect(languageFromHeader(tag)).toBe(tag);
  });

  it.each([undefined, '', 'en-US', 'es-PA', 'en-US,en;q=0.9', 'en, es', 'en;q=1', '*', 'fr', 'EN', 'nonsense', ['en']])(
    'counts %j as missing',
    (header) => {
      expect(languageFromHeader(header)).toBeNull();
    },
  );
});

enum Size {
  Small = 'S',
  Large = 'L',
}

class Line {
  @IsInt()
  @Min(1)
  quantity!: number;
}

class Everything {
  @IsString() text!: unknown;
  @IsNotEmpty() required!: unknown;
  @IsInt() whole!: unknown;
  @IsNumber() amount!: unknown;
  @IsBoolean() flag!: unknown;
  @IsArray() list!: unknown;
  @IsDateString() date!: unknown;
  @IsEmail() email!: unknown;
  @IsUUID() id!: unknown;
  @IsIn(['a', 'b']) choice!: unknown;
  @IsEnum(Size) size!: unknown;
  @Equals(true) accepted!: unknown;
  @Matches(/^\d+$/) digits!: unknown;
  @Min(2) low!: unknown;
  @Max(5) high!: unknown;
  @MinLength(3) short!: unknown;
  @MaxLength(1) long!: unknown;
  @Length(2, 4) sized!: unknown;
  @ArrayNotEmpty() some!: unknown;
  @ArrayMinSize(1) one!: unknown;
  @ArrayMinSize(2) two!: unknown;
  @ArrayMaxSize(1) few!: unknown;
  @IsString({ each: true }) tags!: unknown;

  @ValidateNested({ each: true })
  @Type(() => Line)
  lines!: Line[];
}

const INVALID = {
  text: 1,
  required: '',
  whole: 1.5,
  amount: 'x',
  flag: 'x',
  list: 'x',
  date: 'x',
  email: 'x',
  id: 'x',
  choice: 'z',
  size: 'M',
  accepted: false,
  digits: 'x',
  low: 1,
  high: 9,
  short: 'a',
  long: 'ab',
  sized: 'a',
  some: [],
  one: [],
  two: [],
  few: [1, 2],
  tags: [1],
  lines: [{ quantity: 0 }],
};

async function rejected(metatype: new () => object, value: unknown, pipe = createValidationPipe()) {
  const error = (await pipe.transform(value, { type: 'body', metatype }).catch((e) => e)) as BadRequestException;
  const body = error.getResponse() as { message: string[]; error: string; statusCode: number; [API_ERROR]: { items: ValidationItem[] } };
  return { body, es: body.message, en: validationTexts(body[API_ERROR].items, 'en') };
}

describe('validation messages', () => {
  it('keeps the body Nest sends', async () => {
    const { body } = await rejected(Line, { quantity: 0 });

    expect(JSON.parse(JSON.stringify(body))).toEqual({
      message: ['quantity no puede ser menor que 1'],
      error: 'Bad Request',
      statusCode: 400,
    });
  });

  it('translates every constraint, with its field and limits', async () => {
    const { es, en } = await rejected(Everything, INVALID);

    expect(es).toEqual([
      'text debe ser un texto',
      'required es obligatorio',
      'whole debe ser un número entero',
      'amount debe ser un número',
      'flag debe ser verdadero o falso',
      'list debe ser una lista',
      'date debe ser una fecha válida',
      'email debe ser un correo electrónico',
      'id debe ser un UUID',
      'choice debe ser uno de estos valores: a, b',
      'size debe ser uno de estos valores: S, L',
      'accepted debe ser igual a true',
      'digits no tiene el formato correcto',
      'low no puede ser menor que 2',
      'high no puede ser mayor que 5',
      'short debe tener al menos 3 caracteres',
      'long no puede tener más de 1 carácter',
      'sized debe tener entre 2 y 4 caracteres',
      'some no puede estar vacío',
      'one debe tener al menos 1 elemento',
      'two debe tener al menos 2 elementos',
      'few no puede tener más de 1 elemento',
      'cada valor de tags debe ser un texto',
      'lines.0.quantity no puede ser menor que 1',
    ]);
    expect(en).toHaveLength(es.length);
    expect(en).toContain('each value in tags must be a string');
    expect(en).toContain('lines.0.quantity must not be less than 1');
    expect(en).toContain('one must contain at least 1 element');
  });

  it('gives one message per message of the plain Nest pipe, in the same order', async () => {
    const { ValidationPipe } = await import('@nestjs/common');
    const plain = await new ValidationPipe({ transform: true })
      .transform(INVALID, { type: 'body', metatype: Everything })
      .catch((e: BadRequestException) => (e.getResponse() as { message: string[] }).message);
    const { es } = await rejected(Everything, INVALID);
    const field = (message: string) => message.replace(/^(each value in |cada valor de )/, '').split(' ')[0];

    expect(es.map(field)).toEqual((plain as string[]).map(field));
  });

  it('refuses unknown properties in both languages', async () => {
    const pipe = createValidationPipe({ whitelist: true, forbidNonWhitelisted: true });
    const { es, en } = await rejected(Line, { quantity: 1, card: '4111' }, pipe);

    expect(es).toEqual(['El campo card no está permitido']);
    expect(en).toEqual(['property card should not exist']);
  });

  it('keeps a DTO message that has no key yet, in both languages', async () => {
    class Reason {
      @IsNotEmpty({ message: 'Indica el motivo' }) reason!: string;
    }
    const { es, en } = await rejected(Reason, {});

    expect(es).toEqual(['Indica el motivo']);
    expect(en).toEqual(['Indica el motivo']);
  });

  it("translates the DTO messages of accounts, keeping the Spanish ones as they were", async () => {
    const invitation = await rejected(AcceptOrgInvitationInput, { firstName: '', lastName: '', password: 'abc', acceptTerms: false });
    expect(invitation.es).toEqual([
      'Nombre requerido',
      'Apellido requerido',
      'La contraseña debe tener al menos 8 caracteres',
      'Debes aceptar los términos',
    ]);
    expect(invitation.en).toEqual([
      'First name is required',
      'Last name is required',
      'The password must be at least 8 characters long',
      'You must accept the terms',
    ]);

    const school = await rejected(CreateFirstSchoolInput, { name: '', shortName: 'x'.repeat(11) });
    expect(school.es).toEqual(['Nombre de la escuela requerido', 'Máximo 10 caracteres']);
    expect(school.en).toEqual(['School name is required', 'At most 10 characters']);

    const organization = await rejected(CreateOrganizationWithInvitationInput, {
      name: 'Colegio',
      admin: { firstName: 'Ana', lastName: 'Ruiz', email: 'x' },
    });
    expect(organization.es).toEqual(['admin.Correo electrónico inválido']);
    expect(organization.en).toEqual(['admin.Invalid email address']);
  });
});
