// Protected-decision guard (plan §4 / §6: "Approval is required for ... protected elements";
// "The user remains the director ... it does not erase approved decisions or make ambiguous
// taste choices silently"). Given what the customer has protected — items marked Keep, an
// approved whole-home direction — and a proposed set of operations, this decides which ops
// may apply directly (small, unambiguous, reversible) and which must be blocked or escalated
// to explicit approval. Pure and additive; it enforces a rule, it does not mutate anything.

export type ProtectionKind = 'retained-item' | 'approved-direction'

export interface ProtectionViolation {
  kind: ProtectionKind
  /** The protected thing being touched (item id, or 'direction'). */
  ref: string
  reason: string
  /** 'block' = refuse until the customer releases the protection; 'approval' = allowed only
   *  behind an explicit customer approval, never silently. */
  severity: 'block' | 'approval'
}

export interface ProtectedInputs {
  /** Scene item ids the customer marked Keep. */
  retainedItemIds: string[]
  /** Whether a whole-home direction has been approved (its anchors are protected). */
  hasApprovedDirection: boolean
}

export type ProposedOp =
  | { op: 'remove-item'; itemId: string }
  | { op: 'replace-item'; itemId: string }
  | { op: 'move-item'; itemId: string }
  | { op: 'set-surface'; scope: string }
  | { op: 'change-direction' }
  | { op: 'place-item'; itemId?: string }

export interface ProtectionResult {
  violations: ProtectionViolation[]
  /** True when any op touches a protected element (block or approval severity). */
  requiresApproval: boolean
  /** Ops that are hard-refused until the customer releases the protection. */
  blocked: ProposedOp[]
  /** True when nothing is protected-touching — a small reversible edit may apply directly. */
  autoApplicable: boolean
}

export function assessProtectedChange(inputs: ProtectedInputs, ops: ProposedOp[]): ProtectionResult {
  const retained = new Set(inputs.retainedItemIds)
  const violations: ProtectionViolation[] = []
  const blocked: ProposedOp[] = []

  for (const op of ops) {
    switch (op.op) {
      case 'remove-item':
        if (retained.has(op.itemId)) {
          violations.push({ kind: 'retained-item', ref: op.itemId, reason: 'This item is Kept. Release Keep before removing it.', severity: 'block' })
          blocked.push(op)
        }
        break
      case 'replace-item':
      case 'move-item':
        if (retained.has(op.itemId)) {
          violations.push({ kind: 'retained-item', ref: op.itemId, reason: 'This item is Kept. Changing it needs your explicit approval.', severity: 'approval' })
        }
        break
      case 'change-direction':
      case 'set-surface':
        if (inputs.hasApprovedDirection) {
          violations.push({ kind: 'approved-direction', ref: 'direction', reason: 'A direction is approved and its anchors are protected. Changing it requires explicit customer approval.', severity: 'approval' })
        }
        break
      default:
        // Adding one item is not inherently protected-touching.
        break
    }
  }

  return {
    violations,
    requiresApproval: violations.length > 0,
    blocked,
    autoApplicable: violations.length === 0,
  }
}
