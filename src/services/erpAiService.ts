export interface ErpDecisionResult {
  model: string;
  approvalRequired: {
    probability: number;
    confidence: number;
    recommended: boolean;
  } | null;
  routingPriority: {
    choice: string;
    confidence: number;
    probabilities: Record<string, number>;
  } | null;
  operationalRisk: {
    score: number;
    maxScore: number;
    normalized: number;
    confidence: number;
    legend: Record<string, string>;
  } | null;
}

export async function evaluateErpDecision(
  kind: 'transaction' | 'expense' | 'production_order',
  record: Record<string, unknown>,
  context?: Record<string, unknown>
): Promise<ErpDecisionResult> {
  const res = await fetch('/api/erp/decision', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ kind, record, context }),
  });

  const data = (await res.json()) as ErpDecisionResult & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Decision service error (${res.status}).`);
  }
  return data;
}
