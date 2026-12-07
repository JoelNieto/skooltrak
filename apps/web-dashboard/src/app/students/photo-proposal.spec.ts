import { proposalUrl } from '../core/profile-photo';
import { proposalState, reasonError, REASON_MAX, rejectBody } from './photo-proposal';

describe('proposalState', () => {
  it('shows nothing before the guardian proposed', () => {
    expect(proposalState(null)).toBeNull();
    expect(proposalState(undefined)).toBeNull();
  });

  it('reads a pending proposal as under review', () => {
    expect(proposalState({ status: 'PENDING', rejectionReason: null })).toEqual({ label: 'Foto propuesta · en revisión', tone: 'warning' });
  });

  it('reads an approved proposal', () => {
    expect(proposalState({ status: 'APPROVED', rejectionReason: null })).toEqual({ label: 'Aprobada', tone: 'success' });
  });

  it('reads a rejected proposal with its reason, or without one', () => {
    expect(proposalState({ status: 'REJECTED', rejectionReason: ' Sale borrosa ' })).toEqual({ label: 'Rechazada: Sale borrosa', tone: 'danger' });
    expect(proposalState({ status: 'REJECTED', rejectionReason: null })).toEqual({ label: 'Rechazada', tone: 'danger' });
    expect(proposalState({ status: 'REJECTED', rejectionReason: '  ' })).toEqual({ label: 'Rechazada', tone: 'danger' });
  });
});

describe('rejection reason', () => {
  it('is optional and limited to 300 characters', () => {
    expect(reasonError('')).toBeNull();
    expect(reasonError('x'.repeat(REASON_MAX))).toBeNull();
    expect(reasonError('x'.repeat(REASON_MAX + 1))).toBe('El motivo no puede superar los 300 caracteres.');
  });

  it('is sent trimmed, and only when there is one', () => {
    expect(rejectBody('  Borrosa ')).toEqual({ reason: 'Borrosa' });
    expect(rejectBody('   ')).toEqual({});
  });
});

describe('proposalUrl', () => {
  it('points at the child proposals', () => {
    expect(proposalUrl('s1')).toBe('/api/v1/students/s1/photo-proposals');
  });
});
