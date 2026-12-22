export interface CircleConfig {
  name: string;
  members: string[];
  /** Per member per round, integer minor units, for example kobo. */
  contributionMinor: number;
  /** Three letter currency code, defaults to NGN. */
  currency?: string;
  /** Due date of round 1, YYYY-MM-DD. */
  startDate: string;
  intervalDays: number;
  /** Permutation of members, defaults to members order. */
  payoutOrder?: string[];
  /** Must equal the member count when given. */
  rounds?: number;
}

export interface ScheduleEntry {
  round: number;
  dueDate: string;
  recipientId: string;
  potMinor: number;
}

export interface Contribution {
  round: number;
  memberId: string;
  amountMinor: number;
  recordedOn: string;
}

export interface Circle {
  name: string;
  members: string[];
  contributionMinor: number;
  currency: string;
  startDate: string;
  intervalDays: number;
  rounds: number;
  payoutOrder: string[];
  schedule: ScheduleEntry[];
  contributions: Contribution[];
}

export interface RoundStatus {
  round: number;
  dueDate: string;
  recipientId: string;
  potMinor: number;
  collectedMinor: number;
  shortfallMinor: number;
  paidMemberIds: string[];
  missingMemberIds: string[];
  complete: boolean;
  overdue: boolean;
}

export interface Payout {
  round: number;
  recipientId: string;
  amountMinor: number;
  currency: string;
}

export interface CircleSummary {
  name: string;
  currency: string;
  memberCount: number;
  rounds: number;
  completedRounds: number;
  contributionMinor: number;
  potMinor: number;
  collectedMinor: number;
  paidOutMinor: number;
  finished: boolean;
  roundStatuses: RoundStatus[];
}

export declare function createCircle(config: CircleConfig): Circle;
export declare function getSchedule(circle: Circle): ScheduleEntry[];
export declare function recordContribution(
  circle: Circle,
  contribution: Contribution,
): Contribution;
export declare function getRoundStatus(
  circle: Circle,
  round: number,
  asOfDate?: string,
): RoundStatus;
export declare function getPayout(circle: Circle, round: number): Payout;
export declare function nextPayout(
  circle: Circle,
  asOfDate?: string,
): RoundStatus | null;
export declare function circleSummary(
  circle: Circle,
  asOfDate?: string,
): CircleSummary;

export interface Member {
  memberId: string;
  displayName: string;
  /** Contact number, when provided. */
  phone?: string;
  /** Whether an identity check has been completed outside this module. */
  identityChecked: boolean;
  /** ISO date the member joined, YYYY-MM-DD. */
  joinedOn: string;
}

export interface MemberContext {
  circleName: string;
  existingMemberIds: string[];
  /** ISO date the check is run for, injected, never the wall clock. */
  asOfDate: string;
}

export interface MemberVerification {
  memberId: string;
  verified: boolean;
  reasons: string[];
  checkedOn: string;
}

export interface Claim {
  claimId: string;
  round: number;
  memberId: string;
  /** Amount claimed, integer minor units. */
  amountMinor: number;
  /** ISO date the claim was made, YYYY-MM-DD. */
  claimedOn: string;
}

export interface ClaimCheck {
  claimId: string;
  approved: boolean;
  reasons: string[];
  /** The approved amount, 0 when not approved. */
  amountMinor: number;
  checkedOn: string;
}

export declare function verifyMember(
  member: Member,
  context: MemberContext,
): MemberVerification;
export declare function checkClaim(
  claim: Claim,
  circleState: Circle,
): ClaimCheck;

export interface PayoutRequest {
  member: Member;
  claim: Claim;
}

export interface PayoutRelease {
  released: boolean;
  reasons: string[];
  payout: Payout | null;
  verification: MemberVerification;
  claimCheck: ClaimCheck;
}

export declare function releasePayout(
  circle: Circle,
  request: PayoutRequest,
): PayoutRelease;
