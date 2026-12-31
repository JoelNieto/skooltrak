import { HttpException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { AuthTokenService } from '../auth-token.service';
import { AuthService } from '../auth.service';
import { pickFields, requireText } from '../pick-fields';
import { PrismaService } from '../prisma.service';
import { API_ERROR, ApiErrorBody, errorText } from './api-error';
import type { ErrorKey } from './catalog';

// Prevent loading of better-auth / @generated/prisma in the unit test
vi.mock('../better-auth', () => ({ auth: { api: {} } }));
vi.mock('../prisma.service', () => ({ PrismaService: class {} }));
vi.mock('../resend.service', () => ({ sendEmail: vi.fn(), sendUserInvitation: vi.fn(), INVITED_ROLE_NAMES: {} }));

type Rows = Record<string, unknown>;

/** Every model finds nothing unless `rows` says what `model.method` returns. */
function service(rows: Rows = {}): AuthService {
  const prisma = new Proxy(
    {},
    {
      get: (_target, model: string) =>
        new Proxy({}, { get: (_model, method: string) => async () => rows[`${model}.${method}`] ?? null }),
    },
  );
  return new AuthService(prisma as PrismaService, {} as AuthTokenService);
}

const admin = { userId: 'a', organizationId: 'org-1', role: 'ORG_ADMIN' };
const later = new Date(Date.now() + 60_000);
const earlier = new Date(Date.now() - 60_000);
const student = { school: { organizationId: 'org-1' }, enrollmentCode: 'ABC', parents: [] };
const link = (rows: Rows) => () => service(rows).linkChildByCode('u', { enrollmentCode: 'abc' });
const join = (input: object, rows: Rows = { 'user.findUnique': {} }) => () =>
  service(rows).requestJoinSchool('u', input as never);
const signUp = (rows: Rows) => () =>
  service(rows).signUp({ token: 't', email: 'a@x.com', firstName: 'A', lastName: 'B', password: '12345678' });
const school = { 'user.findUnique': {}, 'school.findUnique': { id: 's', organizationId: 'org-1' } };
const request = { status: 'PENDING', school: { organizationId: 'org-1' } };

const CASES: [string, () => Promise<unknown>, number, ErrorKey][] = [
  ['unknown verification link', () => service().validateEmailToken('t', 'a@x.com'), 400, 'auth.verificationLinkInvalid'],
  [
    'expired verification link',
    () => service({ 'verification.findFirst': { expiresAt: earlier } }).validateEmailToken('t', 'a@x.com'),
    400,
    'auth.verificationLinkExpired',
  ],
  ['sign-up with an unknown link', signUp({}), 400, 'auth.verificationLinkInvalid'],
  ['sign-up with an expired link', signUp({ 'verification.findFirst': { expiresAt: earlier } }), 400, 'auth.verificationLinkExpired'],
  [
    'sign-up with a registered email',
    signUp({ 'verification.findFirst': { expiresAt: later }, 'user.findUnique': {} }),
    409,
    'auth.emailRegistered',
  ],
  ['resend to an unknown user', () => service().resendUserInvitation('a@x.com', admin), 404, 'access.userNotFound'],
  [
    'resend to a registered user',
    () => service({ 'user.findUnique': { organizationId: 'org-1', emailVerified: true } }).resendUserInvitation('a@x.com', admin),
    409,
    'auth.registrationCompleted',
  ],
  [
    'resend to a role without invitations',
    () => service({ 'user.findUnique': { organizationId: 'org-1', emailVerified: false } }).resendUserInvitation('a@x.com', admin),
    403,
    'auth.invitationNotResendable',
  ],
  ['school for an unknown user', () => service().createSchoolWithOrganization('u', {} as never), 404, 'access.userNotFound'],
  [
    'school for a member of an organization',
    () => service({ 'user.findUnique': { organizationId: 'o' } }).createSchoolWithOrganization('u', {} as never),
    409,
    'auth.userAlreadyInOrganization',
  ],
  ['join by an unknown user', join({}, {}), 404, 'access.userNotFound'],
  ['guardian without a code', join({ requestedRole: 'PARENT' }), 400, 'auth.enrollmentCodeNeeded'],
  ['join without a school', join({ requestedRole: 'TEACHER' }), 400, 'auth.schoolIdRequired'],
  ['join an unknown school', join({ requestedRole: 'TEACHER', schoolId: 's' }), 404, 'access.schoolNotFound'],
  ['join with an unknown role', join({ requestedRole: 'X', schoolId: 's' }, school), 400, 'auth.invalidRole'],
  ['student without a document', join({ requestedRole: 'STUDENT', schoolId: 's' }, school), 400, 'auth.documentRequired'],
  [
    'student not pre-registered',
    join({ requestedRole: 'STUDENT', schoolId: 's', documentId: '1' }, school),
    404,
    'auth.studentNotPreRegistered',
  ],
  [
    'student of another account',
    join({ requestedRole: 'STUDENT', schoolId: 's', documentId: '1' }, { ...school, 'student.findFirst': { userId: 'other' } }),
    409,
    'auth.studentLinkedToAnotherAccount',
  ],
  ['link without a code', () => service().linkChildByCode('u', { enrollmentCode: ' ' }), 400, 'auth.enrollmentCodeRequired'],
  ['link with an unknown code', link({}), 400, 'auth.enrollmentCodeInvalid'],
  [
    'link with an expired code',
    link({ 'student.findUnique': { ...student, enrollmentCodeGeneratedAt: new Date(0) } }),
    400,
    'auth.enrollmentCodeExpired',
  ],
  ['link a third guardian', link({ 'student.findUnique': { ...student, parents: [{}, {}] } }), 409, 'auth.studentGuardianLimit'],
  ['approve an unknown request', () => service().approveJoinRequest('r', true, 'a'), 404, 'auth.joinRequestNotFound'],
  [
    'approve a handled request',
    () => service({ 'joinRequest.findUnique': { status: 'APPROVED' } }).approveJoinRequest('r', true, 'a'),
    409,
    'auth.joinRequestHandled',
  ],
  [
    'approve for another organization',
    () =>
      service({ 'joinRequest.findUnique': request, 'user.findUnique': { organizationId: 'org-2' } }).approveJoinRequest('r', true, 'a'),
    403,
    'auth.joinRequestDenied',
  ],
  ['verification link that is not text', () => service().validateEmailToken(1 as never, 'a@x.com'), 400, 'auth.verificationLinkInvalid'],
  ['sign-up without a link', () => service().signUp({ email: 'a@x.com' } as never), 400, 'auth.verificationLinkInvalid'],
  ['approve without a request id', () => service().approveJoinRequest(undefined as never, true, 'a'), 404, 'auth.joinRequestNotFound'],
  ['password reset without a token', () => service().resetPasswordWithToken('', '12345678', vi.fn()), 401, 'auth.resetTokenInvalid'],
  ['magic link without a token', () => service().verifyMagicLink(''), 401, 'auth.magicLinkInvalid'],
  ['QR code without a student', () => service().issueChildConnectToken(undefined as never, 'o', 'a'), 404, 'auth.studentNotFound'],
  ['QR redeem without a token', () => service().redeemChildConnectToken('', 'u'), 401, 'auth.qrCodeInvalid'],
];

describe('account errors answer their own status (LOC-001 D10)', () => {
  it.each(CASES)('%s', async (_name, call, status, key) => {
    const error = (await call().then(
      () => undefined,
      (e) => e,
    )) as HttpException;

    expect(error).toBeInstanceOf(HttpException);
    expect(error.getStatus()).toBe(status);
    expect(error.message).toBe(errorText(key));
    expect((error.getResponse() as ApiErrorBody)[API_ERROR].key).toBe(key);
  });
});

describe('refused request fields carry a key', () => {
  it.each([
    ['a body that is not an object', () => pickFields(null as never, []), 'The data sent isn\'t valid.'],
    ['a field that is not a single value', () => pickFields({ name: {} }, ['name']), 'The field “name” isn\'t valid.'],
    ['an id that is not text', () => requireText(1, 'id'), 'The field “id” isn\'t valid.'],
  ])('%s', (_name, call, english) => {
    let thrown: unknown;
    try {
      call();
    } catch (error) {
      thrown = error;
    }

    const error = thrown as HttpException;
    const { key, params } = (error.getResponse() as ApiErrorBody)[API_ERROR];
    expect(error.getStatus()).toBe(400);
    expect(errorText(key, params, 'en')).toBe(english);
  });
});
