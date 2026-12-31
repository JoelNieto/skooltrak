import { afterEach, beforeEach, vi } from 'vitest';
import { AnswerSaver, RETRY_DELAYS_MS, TYPING_PAUSE_MS } from './quiz-answer-saver';
import type { PaperAnswer } from './quiz-paper';

const written = (text: string): PaperAnswer => ({ chosen: [], written: text });
const chosen = (...keys: string[]): PaperAnswer => ({ chosen: keys, written: '' });
const http = (status: number) => ({ status });

interface Request {
  question: string;
  answer: PaperAnswer;
  ok: (response?: string) => void;
  fail: (status: number) => void;
}

describe('Saving answers @FR-ACA-004.10', () => {
  let requests: Request[];
  let hooks: { saved: ReturnType<typeof vi.fn>; closed: ReturnType<typeof vi.fn>; refused: ReturnType<typeof vi.fn> };

  const create = (options?: { saved?: boolean }) =>
    new AnswerSaver<string>(
      {
        ...hooks,
        send: (question, answer) =>
          new Promise<string>((resolve, reject) =>
            requests.push({
              question,
              answer,
              ok: (response = 'ok') => resolve(response),
              fail: (status) => reject(http(status)),
            }),
          ),
      },
      options,
    );
  const tick = (ms = 0) => vi.advanceTimersByTimeAsync(ms);
  const sent = () => requests.map((r) => [r.question, r.answer.written || r.answer.chosen.join()]);

  beforeEach(() => {
    vi.useFakeTimers();
    requests = [];
    hooks = { saved: vi.fn(), closed: vi.fn(), refused: vi.fn() };
  });
  afterEach(() => vi.useRealTimers());

  it('sends a closed answer at once, and a written one when the typing pauses', async () => {
    const saver = create();
    expect(saver.state()).toBe('idle');
    saver.set('a', chosen('1'));
    expect(sent()).toEqual([['a', '1']]);

    saver.set('b', written('Ho'), { typed: true });
    await tick(TYPING_PAUSE_MS - 1);
    saver.set('b', written('Hola'), { typed: true });
    await tick(TYPING_PAUSE_MS - 1);
    expect(requests).toHaveLength(1);
    await tick(1);
    expect(sent()).toEqual([
      ['a', '1'],
      ['b', 'Hola'],
    ]);
    expect(saver.state()).toBe('saving');
    requests[0].ok();
    requests[1].ok();
    await tick();
    expect(saver.state()).toBe('saved');
    expect(saver.hasUnsaved()).toBe(false);
    expect(hooks.saved).toHaveBeenCalledTimes(2);
  });

  it('keeps one request in flight per question, and then sends only the latest value', async () => {
    const saver = create();
    saver.set('a', chosen('1'));
    saver.set('a', chosen('2'));
    saver.set('a', chosen('3'));
    expect(sent()).toEqual([['a', '1']]);
    requests[0].ok();
    await tick();
    expect(sent()).toEqual([
      ['a', '1'],
      ['a', '3'],
    ]);
    expect(saver.hasUnsaved()).toBe(true);
    requests[1].ok();
    await tick();
    expect(saver.hasUnsaved()).toBe(false);
  });

  it('keeps what a lost connection or a failing server didn’t take, and tries again with longer waits', async () => {
    const saver = create();
    saver.set('a', chosen('1'));
    requests[0].fail(0);
    await tick();
    expect(saver.state()).toBe('offline');
    await tick(RETRY_DELAYS_MS[0]);
    expect(requests).toHaveLength(2);
    requests[1].fail(503);
    await tick(RETRY_DELAYS_MS[1] - 1);
    expect(requests).toHaveLength(2);
    await tick(1);
    expect(requests).toHaveLength(3);
    expect(saver.state()).toBe('offline');
    requests[2].ok();
    await tick();
    expect(saver.state()).toBe('saved');
    expect(saver.hasUnsaved()).toBe(false);
  });

  it('tries at once when the connection is back, with what was answered meanwhile', async () => {
    const saver = create();
    saver.set('a', chosen('1'));
    requests[0].fail(0);
    await tick();
    saver.set('a', chosen('2'));
    requests[1].fail(0);
    await tick();
    saver.retryNow();
    expect(requests[2].answer).toEqual(chosen('2'));
    requests[2].ok();
    await tick();
    expect(saver.hasUnsaved()).toBe(false);
  });

  it('says so when the session ended, and keeps the answer', async () => {
    const saver = create();
    saver.set('a', chosen('1'));
    requests[0].fail(401);
    await tick();
    expect(saver.state()).toBe('session');
    expect(saver.hasUnsaved()).toBe(true);
  });

  it('does not send again what the server refuses', async () => {
    const saver = create();
    saver.set('a', written('x'));
    requests[0].fail(400);
    await tick(60_000);
    expect(requests).toHaveLength(1);
    expect(hooks.refused).toHaveBeenCalledWith('a', { status: 400 });
    expect(saver.hasUnsaved()).toBe(false);
  });

  it('sends nothing more once the attempt takes no answers', async () => {
    const saver = create();
    saver.set('a', chosen('1'));
    requests[0].fail(409);
    await tick(60_000);
    expect(hooks.closed).toHaveBeenCalledTimes(1);
    saver.set('a', chosen('2'));
    expect(requests).toHaveLength(1);
    expect(saver.hasUnsaved()).toBe(true);
    expect(await saver.flush()).toBe(false);
  });

  it('flushes what waits and what travels before answering that all is saved', async () => {
    const saver = create();
    saver.set('a', chosen('1'));
    saver.set('a', chosen('2'));
    saver.set('b', written('Fin'), { typed: true });
    let done: boolean | undefined;
    void saver.flush().then((ok) => (done = ok));
    expect(sent()).toEqual([
      ['a', '1'],
      ['b', 'Fin'],
    ]);
    requests[1].ok();
    requests[0].ok();
    await tick();
    expect(done).toBeUndefined();
    requests[2].ok();
    await tick();
    expect(done).toBe(true);
    expect(requests[2].answer).toEqual(chosen('2'));
  });

  it('answers that a flush failed, and keeps the answer', async () => {
    const saver = create();
    saver.set('a', written('x'), { typed: true });
    const flushed = saver.flush();
    requests[0].fail(0);
    await tick();
    await expect(flushed).resolves.toBe(false);
    expect(saver.hasUnsaved()).toBe(true);
  });

  it('knows which answers are newer than a reading of the server', async () => {
    const saver = create({ saved: true });
    expect(saver.state()).toBe('saved');
    saver.set('old', chosen('1'));
    requests[0].ok();
    await tick();
    const mark = saver.mark();
    saver.set('new', chosen('2'));
    saver.set('waiting', written('x'), { typed: true });
    expect([saver.keepsLocal('old', mark), saver.keepsLocal('new', mark), saver.keepsLocal('waiting', mark)]).toEqual([
      false,
      true,
      true,
    ]);
  });

  it('sends nothing after being destroyed', async () => {
    const saver = create();
    saver.set('a', written('x'), { typed: true });
    saver.destroy();
    await tick(60_000);
    expect(requests).toEqual([]);
  });
});
