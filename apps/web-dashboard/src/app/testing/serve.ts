import { HttpTestingController } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';

/** An answer that is a failed request: `new Failure(403, { message: '…' })`. */
export class Failure {
  constructor(
    readonly status = 500,
    readonly body: object | null = null,
  ) {}
}

/** Renders and answers whatever the screen asks for (by path, without the query), until it asks no more. */
export async function serve(
  fixture: ComponentFixture<unknown>,
  answers: Record<string, unknown>,
  rounds = 6,
): Promise<void> {
  const http = TestBed.inject(HttpTestingController);
  const round = async () => {
    fixture.detectChanges();
    TestBed.tick();
    await new Promise((resolve) => setTimeout(resolve));
    for (const request of http.match(() => true)) {
      const answer = answers[request.request.url.split('?')[0]];
      if (request.cancelled || answer === undefined) continue;
      if (answer instanceof Failure) request.flush(answer.body, { status: answer.status, statusText: 'Error' });
      else request.flush(answer as object | null);
    }
  };
  for (let i = 0; i < rounds; i++) await round();
  // A table's skeleton stays a moment once shown (`listState`).
  for (let i = 0; i < 20 && (fixture.nativeElement as Element).querySelector('[uiTableSkeleton]'); i++) {
    await new Promise((resolve) => setTimeout(resolve, 100));
    await round();
  }
  fixture.detectChanges();
}
