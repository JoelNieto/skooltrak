import { mkdtempSync, readFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const send = vi.hoisted(() => vi.fn());
const ResendCtor = vi.hoisted(() => vi.fn());

vi.mock('resend', () => ({
  Resend: class {
    emails = { send };
    constructor(key?: string) {
      ResendCtor(key);
    }
  },
}));
vi.mock('@/shared', () => ({ buildAppLink: vi.fn(), appBaseUrl: () => 'http://localhost:4200' }));
vi.mock('@generated/prisma', () => ({ PrismaClient: class {} }));

import { sendEmail } from './resend.service';

const message = { to: 'ana@example.com', subject: 'Hola', html: '<p>Hola</p>' };

describe('sendEmail', () => {
  let dir: string;
  const saved = { ...process.env };

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'email-'));
    send.mockReset();
    ResendCtor.mockReset();
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    process.env = { ...saved };
    rmSync(dir, { recursive: true, force: true });
    vi.restoreAllMocks();
  });

  it('file mode appends one JSON line per message and never touches Resend', async () => {
    const file = join(dir, 'nested', 'emails.jsonl');
    process.env['EMAIL_SENDER'] = 'file';
    process.env['EMAIL_FILE_PATH'] = file;
    process.env['RESEND_API_KEY'] = '';

    const result = await sendEmail(message);
    await sendEmail({ ...message, to: 'luis@example.com' });

    expect(result.error).toBeNull();
    expect(result.data?.id).toBeTruthy();
    const lines = readFileSync(file, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatchObject({ to: 'ana@example.com', subject: 'Hola', html: '<p>Hola</p>' });
    expect(lines[0].from).toBeTruthy();
    expect(lines[0].sentAt).toBeTruthy();
    expect(lines[1].to).toBe('luis@example.com');
    expect(ResendCtor).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });

  it('file mode records the plain-text part next to the HTML', async () => {
    const file = join(dir, 'emails.jsonl');
    process.env['EMAIL_SENDER'] = 'file';
    process.env['EMAIL_FILE_PATH'] = file;

    await sendEmail({ ...message, text: 'Hola' });

    expect(JSON.parse(readFileSync(file, 'utf8').trim())).toMatchObject({ html: '<p>Hola</p>', text: 'Hola' });
  });

  it('file mode without EMAIL_FILE_PATH fails instead of falling back to Resend', async () => {
    process.env['EMAIL_SENDER'] = 'file';
    delete process.env['EMAIL_FILE_PATH'];

    await expect(sendEmail(message)).rejects.toThrow('EMAIL_FILE_PATH');
    expect(send).not.toHaveBeenCalled();
  });

  it('default mode sends through Resend, creating the client lazily', async () => {
    delete process.env['EMAIL_SENDER'];
    process.env['RESEND_API_KEY'] = 're_test';
    send.mockResolvedValue({ data: { id: 'abc' }, error: null });
    expect(ResendCtor).not.toHaveBeenCalled();

    const result = await sendEmail(message);

    expect(ResendCtor).toHaveBeenCalledWith('re_test');
    expect(send).toHaveBeenCalledWith(expect.objectContaining(message));
    expect(result.data?.id).toBe('abc');
  });

  it('passes the plain-text part to Resend', async () => {
    delete process.env['EMAIL_SENDER'];
    process.env['RESEND_API_KEY'] = 're_test';
    send.mockResolvedValue({ data: { id: 'abc' }, error: null });

    await sendEmail({ ...message, text: 'Hola' });

    expect(send).toHaveBeenCalledWith(expect.objectContaining({ ...message, text: 'Hola' }));
  });
});
