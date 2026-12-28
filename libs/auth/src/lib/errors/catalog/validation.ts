import type { ErrorNamespace } from './types';

/**
 * DTO validation. The keys named after a constraint are its default text (`validation.ts`); a `One`
 * suffix is the singular. The rest replace a DTO's own message.
 */
export const VALIDATION_ERRORS = {
  invalid: { es: '{{ field }} no es válido', en: '{{ field }} is not valid' },
  eachValueOf: { es: 'cada valor de {{ field }}', en: 'each value in {{ field }}' },
  isString: { es: '{{ field }} debe ser un texto', en: '{{ field }} must be a string' },
  isNotEmpty: { es: '{{ field }} es obligatorio', en: '{{ field }} should not be empty' },
  isInt: { es: '{{ field }} debe ser un número entero', en: '{{ field }} must be an integer number' },
  isNumber: { es: '{{ field }} debe ser un número', en: '{{ field }} must be a number' },
  isBoolean: { es: '{{ field }} debe ser verdadero o falso', en: '{{ field }} must be true or false' },
  isArray: { es: '{{ field }} debe ser una lista', en: '{{ field }} must be an array' },
  isDateString: { es: '{{ field }} debe ser una fecha válida', en: '{{ field }} must be a valid date' },
  isEmail: { es: '{{ field }} debe ser un correo electrónico', en: '{{ field }} must be an email' },
  isUuid: { es: '{{ field }} debe ser un UUID', en: '{{ field }} must be a UUID' },
  isIn: { es: '{{ field }} debe ser uno de estos valores: {{ values }}', en: '{{ field }} must be one of the following values: {{ values }}' },
  isEnum: { es: '{{ field }} debe ser uno de estos valores: {{ values }}', en: '{{ field }} must be one of the following values: {{ values }}' },
  equals: { es: '{{ field }} debe ser igual a {{ value }}', en: '{{ field }} must be equal to {{ value }}' },
  matches: { es: '{{ field }} no tiene el formato correcto', en: '{{ field }} is not in the expected format' },
  min: { es: '{{ field }} no puede ser menor que {{ min }}', en: '{{ field }} must not be less than {{ min }}' },
  max: { es: '{{ field }} no puede ser mayor que {{ max }}', en: '{{ field }} must not be greater than {{ max }}' },
  minLength: { es: '{{ field }} debe tener al menos {{ min }} caracteres', en: '{{ field }} must be at least {{ min }} characters long' },
  minLengthOne: { es: '{{ field }} debe tener al menos 1 carácter', en: '{{ field }} must be at least 1 character long' },
  maxLength: { es: '{{ field }} no puede tener más de {{ max }} caracteres', en: '{{ field }} must be at most {{ max }} characters long' },
  maxLengthOne: { es: '{{ field }} no puede tener más de 1 carácter', en: '{{ field }} must be at most 1 character long' },
  isLength: { es: '{{ field }} debe tener entre {{ min }} y {{ max }} caracteres', en: '{{ field }} must be between {{ min }} and {{ max }} characters long' },
  arrayNotEmpty: { es: '{{ field }} no puede estar vacío', en: '{{ field }} should not be empty' },
  arrayMinSize: { es: '{{ field }} debe tener al menos {{ min }} elementos', en: '{{ field }} must contain at least {{ min }} elements' },
  arrayMinSizeOne: { es: '{{ field }} debe tener al menos 1 elemento', en: '{{ field }} must contain at least 1 element' },
  arrayMaxSize: { es: '{{ field }} no puede tener más de {{ max }} elementos', en: '{{ field }} must contain no more than {{ max }} elements' },
  arrayMaxSizeOne: { es: '{{ field }} no puede tener más de 1 elemento', en: '{{ field }} must contain no more than 1 element' },
  whitelistValidation: { es: 'El campo {{ field }} no está permitido', en: 'property {{ field }} should not exist' },
  nestedValidation: { es: '{{ field }} debe ser un objeto o una lista', en: '{{ field }} must be either an object or an array' },

  firstNameRequired: { es: 'Nombre requerido', en: 'First name is required' },
  nameRequired: { es: 'Nombre requerido', en: 'Name is required' },
  lastNameRequired: { es: 'Apellido requerido', en: 'Last name is required' },
  passwordTooShort: { es: 'La contraseña debe tener al menos 8 caracteres', en: 'The password must be at least 8 characters long' },
  termsRequired: { es: 'Debes aceptar los términos', en: 'You must accept the terms' },
  schoolNameRequired: { es: 'Nombre de la escuela requerido', en: 'School name is required' },
  shortNameRequired: { es: 'Nombre corto requerido', en: 'Short name is required' },
  shortNameTooLong: { es: 'Máximo 10 caracteres', en: 'At most 10 characters' },
  emailInvalid: { es: 'Correo electrónico inválido', en: 'Invalid email address' },
  languageInvalid: { es: 'El idioma debe ser es, en o null', en: 'language must be es, en or null' },
} satisfies ErrorNamespace;
