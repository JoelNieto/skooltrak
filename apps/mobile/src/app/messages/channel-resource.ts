import { ChannelDetail } from '@/shared';
import { HttpClient } from '@angular/common/http';
import { inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { catchError, map, of, switchMap, tap } from 'rxjs';
import { Unread } from '../core/unread';

/**
 * FR-MOB-003.7: a channel, loaded for reading, which marks its posts read on the server; then the
 * Mensajes tab's count refreshes. A failed read mark doesn't hide the posts: the next opening marks
 * them again. Nothing loads while `id` gives `undefined`. Call it in an injection context.
 */
export function channelResource(id: () => string | undefined) {
  const http = inject(HttpClient);
  const unread = inject(Unread);
  return rxResource({
    params: id,
    stream: ({ params: channelId }) =>
      http.get<ChannelDetail>(`/api/v1/communication/channels/${channelId}`).pipe(
        switchMap((detail) =>
          http.post(`/api/v1/communication/channels/${channelId}/read`, {}).pipe(
            catchError(() => of(null)),
            tap(() => void unread.refresh()),
            map(() => detail),
          ),
        ),
      ),
  });
}
