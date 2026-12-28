import { inject, Pipe, PipeTransform } from '@angular/core';
import { DateInput } from '@/shared';
import { Formats } from '../i18n/ui-i18n';

/** A short time for a list: the time today, "27 dic" this year, else "27 dic 2025", in the reader's language. */
@Pipe({
  name: 'timeAgo',
  pure: false,
})
export class TimeAgoPipe implements PipeTransform {
  readonly #formats = inject(Formats);
  #key: unknown[] = [];
  #result = '';

  transform(value: DateInput): string {
    const formats = this.#formats.current();
    if (this.#key[0] !== value || this.#key[1] !== formats) {
      this.#key = [value, formats];
      const at = new Date(value ?? Number.NaN);
      const now = new Date();
      this.#result =
        at.toDateString() === now.toDateString()
          ? formats.time(value)
          : at.getFullYear() === now.getFullYear()
            ? formats.dayMonth(value)
            : formats.date(value);
    }
    return this.#result;
  }
}
