import { HttpErrorResponse } from '@angular/common/http';
import { apiErrorMessage } from './api-error-message';

describe('apiErrorMessage', () => {
  const failure = (error: unknown) => new HttpErrorResponse({ status: 400, url: '/api/v1/x', error });

  it("is the API's text, or the first of a validation list", () => {
    expect(apiErrorMessage(failure({ message: 'Invalid enrollment code' }), 'x')).toBe('Invalid enrollment code');
    expect(apiErrorMessage(failure({ message: ['uno', 'dos'] }), 'x')).toBe('uno');
  });

  it("is the screen's fallback when the API sent no text", () => {
    for (const error of [null, 'Bad gateway', {}, { message: [] }, { message: '' }]) {
      expect(apiErrorMessage(failure(error), 'Error al guardar')).toBe('Error al guardar');
    }
    expect(apiErrorMessage(undefined, 'Error al guardar')).toBe('Error al guardar');
  });

  it('is the fallback when the request got no answer, not the browser’s text', () => {
    const offline = new HttpErrorResponse({ status: 0, url: '/api/v1/x', error: new TypeError('Failed to fetch') });
    expect(apiErrorMessage(offline, 'No se pudo cargar')).toBe('No se pudo cargar');
  });
});
