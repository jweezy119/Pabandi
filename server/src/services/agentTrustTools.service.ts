import { trustAttestationService } from './trustAttestation.service';
import { ptpEngine } from '../protocol/ptp.spec';

/**
 * Public, stateless verification helpers for agent callers. No issuance is
 * exposed: minting must stay bound to an authenticated owner, otherwise an
 * agent could invent attestations for anyone.
 */
export const agentTrustTools = {
  verifyAttestation(attestation: unknown) {
    if (!attestation || typeof attestation !== 'object') {
      throw new Error('attestation must be an object');
    }
    return trustAttestationService.verify(attestation as any);
  },

  verifyAgentPassport(attestation: unknown) {
    if (!attestation || typeof attestation !== 'object') {
      throw new Error('agentAttestation must be an object');
    }
    return ptpEngine.verifyAgentPassport(attestation as any);
  },
};
