import { AgentToolUser } from './agentTools.service';

export const TOOL_SCOPES: Record<string, string[]> = {
  pabandi_list_businesses: ['directory'],
  pabandi_get_business: ['directory'],
  pabandi_create_booking: ['booking_write', 'booking'],
  pabandi_get_booking: ['booking_read', 'booking'],
  pabandi_mark_checkin: ['booking_write', 'booking'],
  pabandi_release_escrow: ['escrow_settle'],
  pabandi_refund_booking: ['escrow_settle'],
  pabandi_verify_passport: ['trust'],
  pabandi_screen_wallet: ['trust'],
  pabandi_request_payout: ['payout'],
  pabandi_get_payout_history: ['payout'],
  pabandi_get_paid_proof: ['proof'],
  pabandi_get_my_paid_proofs: ['proof'],
  pabandi_get_identity: ['identity'],
  pabandi_search_auto_repair: ['directory'],
  pabandi_book_auto_repair: ['booking'],
  pabandi_check_shop_trust: ['trust'],
  pabandi_ai_status: ['directory'],
  pabandi_ai_classify: ['directory'],
  pabandi_ai_concierge: ['directory'],
  pabandi_get_booking_risk: ['trust'],
  pabandi_agent_context: ['identity'],
  pabandi_crm_search: ['crm_read'],
  pabandi_crm_get_client: ['crm_read'],
  pabandi_crm_upsert_client: ['crm_write'],
  pabandi_crm_upsert_deal: ['crm_write'],
  pabandi_crm_add_task: ['crm_write'],
  pabandi_crm_log_activity: ['crm_write'],
  pabandi_crm_create_quote: ['crm_write'],
  pabandi_crm_report: ['reports'],
  pabandi_agent_audit: ['audit'],
  pabandi_crm_client_intelligence: ['crm_read'],
  pabandi_crm_recommend_terms: ['crm_read'],
  pabandi_crm_get_quote: ['crm_read'],
  pabandi_crm_accept_quote: ['crm_write'],
  pabandi_meta_objects: ['crm_read'],
  pabandi_meta_records: ['crm_read'],
  pabandi_crm_wallet_screening_history: ['crm_read'],
  pabandi_agent_notifications: ['identity'],
  pabandi_trust_attestation_verify: ['trust'],
  pabandi_policy_check: ['trust'],
  pabandi_receipt_get: ['identity'],
  pabandi_receipt_verify: ['identity'],
  pabandi_receipt_list: ['identity'],
};

export function userHasScope(user: AgentToolUser | undefined, toolName: string): boolean {
  if (!user) return false;
  if (!user.agentKeyId) return true;
  const scopes = user.scopes ?? [];
  if (scopes.includes('*')) return true;
  const required = TOOL_SCOPES[toolName];
  if (!required || required.length === 0) return false; // fail closed on unmapped tools
  return required.some((scope) => scopes.includes(scope));
}

export function requireScopes(...required: string[]) {
  return (req: any, res: any, next: any) => {
    const user = req.user as AgentToolUser | undefined;
    if (!user) {
      res.status(401).json({ success: false, error: 'Authentication required' });
      return;
    }
    if (!user.agentKeyId) return next();

    const scopes = user.scopes ?? [];
    if (scopes.includes('*') || required.some((scope) => scopes.includes(scope))) {
      return next();
    }
    res.status(403).json({
      success: false,
      code: 'MISSING_SCOPE',
      error: `Agent key missing scope: ${required.join(' or ')}`,
      requiredScopes: required,
      currentScopes: scopes,
      remediation: `Generate a new API key with ${required.join(' or ')} scope.`,
    });
  };
}
