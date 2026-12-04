import { Alert } from '#/ui/alert';
import { Badge } from '#/ui/badge';
import { Button } from '#/ui/button';
import { Icon } from '#/ui/icon';
import { Skeleton } from '#/ui/skeleton';
import { Component, computed, inject, input } from '@angular/core';
import { MySchools } from '../core/my-schools';
import { ChannelFeed } from './channel-feed';
import { channelResource } from './channel-resource';
import { rowSchool } from './message-rows';
import { RowAvatar } from './row-avatar';
import { ThreadBar } from './thread-bar';
import { refreshable } from '../core/screen-refresh';

/**
 * FR-MOB-003.5 and .7: a channel on its own screen, under the bar with its name, who it is for and
 * its school. Opening it marks its posts read on the server; the posts, confirmations and replies are
 * the channel feed's. A course's channel also lives in the course, on its *Canal* tab.
 */
@Component({
  selector: 'mob-channel-view',
  imports: [Alert, Badge, Button, ChannelFeed, Icon, RowAvatar, Skeleton, ThreadBar],
  template: `
    <div class="page" data-testid="channel">
      @if (channel.error()) {
        <mob-thread-bar heading="Canal" />
        <div uiAlert tone="danger" class="mx">
          <ui-icon name="circle-alert" />
          <span>No se pudo abrir este canal.</span>
          <button uiButton variant="ghost" size="sm" type="button" (click)="channel.reload()">Reintentar</button>
        </div>
      } @else if (channel.value(); as c) {
        <mob-thread-bar [heading]="c.name" [sub]="about()">
          <mob-row-avatar lead [avatar]="{ icon: 'users' }" />
          @if (c.archived) {
            <span uiBadge tone="neutral" size="sm" class="bar-badge">Archivado</span>
          }
        </mob-thread-bar>

        <mob-channel-feed [channel]="c" />
      } @else {
        <mob-thread-bar heading="Canal" />
        <div class="mx skeletons" aria-busy="true" aria-label="Cargando canal">
          <div uiSkeleton class="block h-24 w-full"></div>
          <div uiSkeleton class="block h-24 w-full"></div>
        </div>
      }
    </div>
  `,
  styles: `
    .page {
      display: flex;
      flex-direction: column;
    }
    .bar-badge {
      flex: none;
    }
    .mx {
      margin: 1rem;
    }
    mob-channel-feed {
      margin: 0.75rem 0 1rem;
    }
    .skeletons {
      display: flex;
      flex-direction: column;
      gap: 0.625rem;
    }
  `,
})
export class ChannelView {
  constructor() {
    // MOB-001-S06: reloads on return to the app and on pull to refresh (FR-MOB-001.12, .13).
    refreshable(this.channel);
  }

  readonly #schools = inject(MySchools);

  /** Route parameter. */
  readonly id = input.required<string>();

  /** FR .7: opening the channel marks it read, then the tab's count refreshes. */
  protected readonly channel = channelResource(() => this.id());

  /** BR-MOB-003.6: who the channel is for, then its school, under the name. */
  protected readonly about = computed(() => {
    const c = this.channel.error() ? undefined : this.channel.value();
    if (!c) return '';
    const school = rowSchool(this.#schools.schools(), { organizationId: c.organizationId, schoolId: c.schoolId }).name;
    return [c.targetName, school].filter(Boolean).join(' · ');
  });
}
