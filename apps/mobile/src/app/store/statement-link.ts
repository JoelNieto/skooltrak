import { Button } from '#/ui/button';
import { Icon } from '#/ui/icon';
import { FAMILY_ACCOUNT_STATEMENT_LINK, ORG_PARAM } from '@/shared';
import { Component, inject } from '@angular/core';
import { openExternal, webAppLink } from '../core/external-link';
import { MySchools } from '../core/my-schools';

/** *Ver estado de cuenta* of an order charged to the family account: the web's page, as the app has none yet. */
@Component({
  selector: 'mob-statement-link',
  imports: [Button, Icon],
  template: `
    <button uiButton variant="primary" type="button" class="min-h-11 w-full" data-testid="view-statement" (click)="open()">
      <ui-icon name="external-link" />
      Ver estado de cuenta
    </button>
  `,
})
export class StatementLink {
  readonly #schools = inject(MySchools);

  protected open(): void {
    const organizationId = this.#schools.active()?.organizationId;
    const query = organizationId ? `?${new URLSearchParams({ [ORG_PARAM]: organizationId })}` : '';
    void openExternal(webAppLink(`${FAMILY_ACCOUNT_STATEMENT_LINK}${query}`));
  }
}
