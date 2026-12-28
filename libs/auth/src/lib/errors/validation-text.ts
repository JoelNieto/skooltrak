import type { Language } from '../language/language';
import { errorText, ErrorParams } from './api-error';
import type { API_ERROR } from './api-error';
import type { ErrorKey } from './catalog';

/** One validation message: a key, or a DTO's own message that has none yet. */
export type ValidationItem = { text: string } | { key: ErrorKey; params?: ErrorParams; prefix?: string; each?: boolean };

export interface ValidationErrorBody {
  [API_ERROR]: { items: ValidationItem[] };
}

export function validationTexts(items: ValidationItem[], language: Language): string[] {
  return items.map((item) => {
    if ('text' in item) return item.text;
    let params = item.params;
    if (item.each) {
      params = { ...params, field: errorText('validation.eachValueOf', params, language) };
    }
    return `${item.prefix ?? ''}${errorText(item.key, params, language)}`;
  });
}
