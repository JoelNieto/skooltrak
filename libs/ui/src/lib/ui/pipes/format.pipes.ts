import { inject, Pipe, PipeTransform } from '@angular/core';
import { DateInput, LanguageFormats, NumberInput } from '@/shared';
import { Formats } from '../i18n/ui-i18n';

/** The shapes of `LanguageFormats` that `appDate` can write. */
export type AppDateStyle =
  | 'date'
  | 'time'
  | 'dateTime'
  | 'dayMonth'
  | 'dayMonthTime'
  | 'longDayMonth'
  | 'weekdayDate'
  | 'weekdayDateTime'
  | 'fullDay'
  | 'fullDate'
  | 'monthName'
  | 'monthYear'
  | 'weekdayName';

/**
 * The last result, kept while value, arguments and language are the same. The pipes are impure because the
 * language can change under an unchanged value; this keeps them cheap. Call it on every run: reading the
 * language signal is what makes the view follow it.
 */
class Memo {
  #key: unknown[] | null = null;
  #result = '';

  get(formats: LanguageFormats, parts: unknown[], write: () => string): string {
    const key = [formats, ...parts];
    if (!this.#key || key.length !== this.#key.length || key.some((part, i) => !Object.is(part, this.#key?.[i]))) {
      this.#key = key;
      this.#result = write();
    }
    return this.#result;
  }
}

/** `{{ x | appDate }}` · `{{ x | appDate: 'dateTime' }}` · `{{ day | appDate: 'date' : 'UTC' }}`. */
@Pipe({ name: 'appDate', pure: false })
export class AppDatePipe implements PipeTransform {
  readonly #formats = inject(Formats);
  readonly #memo = new Memo();

  transform(value: DateInput, style: AppDateStyle = 'date', timeZone?: string | null): string {
    const formats = this.#formats.current();
    return this.#memo.get(formats, [value, style, timeZone], () => formats[style](value, { timeZone }));
  }
}

/** `{{ x | appNumber }}` · `{{ grade | appNumber: 1 : 1 }}` (minimum and maximum decimals). */
@Pipe({ name: 'appNumber', pure: false })
export class AppNumberPipe implements PipeTransform {
  readonly #formats = inject(Formats);
  readonly #memo = new Memo();

  transform(value: NumberInput, minFractionDigits?: number, maxFractionDigits?: number): string {
    const formats = this.#formats.current();
    return this.#memo.get(formats, [value, minFractionDigits, maxFractionDigits], () =>
      formats.number(value, { minFractionDigits, maxFractionDigits }),
    );
  }
}

/** `{{ amount | appMoney: currencyCode }}`. */
@Pipe({ name: 'appMoney', pure: false })
export class AppMoneyPipe implements PipeTransform {
  readonly #formats = inject(Formats);
  readonly #memo = new Memo();

  transform(amount: NumberInput, currencyCode?: string | null): string {
    const formats = this.#formats.current();
    return this.#memo.get(formats, [amount, currencyCode], () => formats.money(amount, currencyCode));
  }
}
