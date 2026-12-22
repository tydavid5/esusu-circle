/**
 * Member verification and payout claim checks for an esusu circle.
 *
 * This is the verification half of the core engine, built against
 * docs/verification-interface.md. The rotation engine in rotation.mjs
 * owns the schedule, the contributions and the pot; this module decides
 * whether a member is verified enough to join and receive a payout, and
 * whether a payout claim for a completed round can be released.
 *
 * The style matches the rotation engine: money is always integer minor
 * units, dates are ISO calendar dates, YYYY-MM-DD, always injected by
 * the caller, and nothing here reads the wall clock, which keeps every
 * result deterministic and testable. Bad input shapes throw a TypeError
 * with a clear message. A member or claim that fails a check does not
 * throw, it comes back with verified or approved false and one plain
 * reason per failed check.
 */

import { getPayout, getRoundStatus } from "./rotation.mjs";

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function fail(message) {
  throw new TypeError(message);
}

function isPlainObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Parse a YYYY-MM-DD date and reject impossible calendar dates such as
 * 2026-02-30, which Date would otherwise roll over silently.
 */
function parseDate(value, field) {
  if (typeof value !== "string" || !DATE_PATTERN.test(value)) {
    fail(`${field} must be an ISO date string, YYYY-MM-DD, got ${value}`);
  }
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    fail(`${field} is not a real calendar date: ${value}`);
  }
  return date;
}

function requireCircleState(circle) {
  if (
    !isPlainObject(circle) ||
    !Array.isArray(circle.members) ||
    !Array.isArray(circle.schedule) ||
    !Array.isArray(circle.contributions)
  ) {
    fail("circleState must be an object returned by createCircle");
  }
  return circle;
}

/**
 * Checks whether a member is verified enough to join a circle and
 * receive a payout.
 *
 * The member id must be present and not already in the circle, the
 * display name must be present, the identity check must be complete,
 * and the join date must be a real date not after asOfDate. Every
 * failed check adds a reason and makes verified false.
 *
 * @param {object} member
 * @param {string} member.memberId the id used in the circle members list
 * @param {string} member.displayName name the circle knows them by
 * @param {string} [member.phone] contact number, when provided
 * @param {boolean} member.identityChecked whether an identity check has been completed outside this module
 * @param {string} member.joinedOn ISO date, YYYY-MM-DD
 * @param {object} context
 * @param {string} context.circleName circle the member is joining
 * @param {string[]} context.existingMemberIds members already in the circle
 * @param {string} context.asOfDate ISO date the check is run for, injected, never the wall clock
 * @returns {object} the check, with memberId echoed back, verified, reasons and checkedOn
 */
export function verifyMember(member, context) {
  if (!isPlainObject(member)) {
    fail("member must be an object");
  }
  if (!isPlainObject(context)) {
    fail("context must be an object");
  }
  const { memberId, displayName, phone, identityChecked, joinedOn } = member;
  if (typeof memberId !== "string") {
    fail(`memberId must be a string, got ${memberId}`);
  }
  if (typeof displayName !== "string") {
    fail(`displayName must be a string, got ${displayName}`);
  }
  if (phone !== undefined && typeof phone !== "string") {
    fail(`phone must be a string when provided, got ${phone}`);
  }
  if (typeof identityChecked !== "boolean") {
    fail(`identityChecked must be a boolean, got ${identityChecked}`);
  }
  const joined = parseDate(joinedOn, "joinedOn");
  const { circleName, existingMemberIds, asOfDate } = context;
  if (typeof circleName !== "string" || circleName.trim() === "") {
    fail("circleName must be a non-empty string");
  }
  if (
    !Array.isArray(existingMemberIds) ||
    existingMemberIds.some(
      (id) => typeof id !== "string" || id.trim() === "",
    )
  ) {
    fail("existingMemberIds must be an array of non-empty member id strings");
  }
  const asOf = parseDate(asOfDate, "asOfDate");

  const reasons = [];
  if (memberId.trim() === "") {
    reasons.push("member id is missing");
  } else if (existingMemberIds.includes(memberId)) {
    reasons.push(`member ${memberId} is already a member of ${circleName}`);
  }
  if (displayName.trim() === "") {
    reasons.push("display name is missing");
  }
  if (!identityChecked) {
    reasons.push("identity check is not complete");
  }
  if (joined.getTime() > asOf.getTime()) {
    reasons.push(`join date ${joinedOn} is after ${asOfDate}`);
  }

  return {
    memberId,
    verified: reasons.length === 0,
    reasons,
    checkedOn: asOfDate,
  };
}

/**
 * Checks whether a payout claim for a completed round can be released
 * to its recipient.
 *
 * The round must exist, the round must be complete with no shortfall,
 * the claimant must be that round's recipient, the claimed amount must
 * equal the pot exactly, and the claim date must not be before the
 * round due date. A claim against an incomplete round is not approved
 * and the reason names the shortfall, in the rotation engine wording.
 * Round state comes from getRoundStatus and getPayout, never recomputed
 * here.
 *
 * @param {object} claim
 * @param {string} claim.claimId unique id for this claim
 * @param {number} claim.round round being claimed
 * @param {string} claim.memberId member claiming, must be the round recipient
 * @param {number} claim.amountMinor amount claimed, integer minor units
 * @param {string} claim.claimedOn ISO date, YYYY-MM-DD
 * @param {object} circleState the object returned by createCircle, after contributions are recorded
 * @returns {object} the check, with claimId echoed back, approved, reasons, the approved amount (0 when not approved) and checkedOn
 */
export function checkClaim(claim, circleState) {
  if (!isPlainObject(claim)) {
    fail("claim must be an object");
  }
  requireCircleState(circleState);
  const { claimId, round, memberId, amountMinor, claimedOn } = claim;
  if (typeof claimId !== "string" || claimId.trim() === "") {
    fail("claimId must be a non-empty string");
  }
  if (!Number.isSafeInteger(round)) {
    fail(`round must be an integer, got ${round}`);
  }
  if (typeof memberId !== "string" || memberId.trim() === "") {
    fail("memberId must be a non-empty string");
  }
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
    fail(
      `amountMinor must be a positive integer in minor units, got ${amountMinor}`,
    );
  }
  const claimed = parseDate(claimedOn, "claimedOn");

  const reasons = [];
  if (round < 1 || round > circleState.rounds) {
    reasons.push(`round ${round} does not exist in ${circleState.name}`);
    return {
      claimId,
      approved: false,
      reasons,
      amountMinor: 0,
      checkedOn: claimedOn,
    };
  }

  const status = getRoundStatus(circleState, round);
  if (!status.complete) {
    reasons.push(
      `round ${round} payout is blocked, shortfall ${status.shortfallMinor} minor units, still owing: ${status.missingMemberIds.join(", ")}`,
    );
  }
  let recipientId = status.recipientId;
  let potMinor = status.potMinor;
  if (status.complete) {
    const payout = getPayout(circleState, round);
    recipientId = payout.recipientId;
    potMinor = payout.amountMinor;
  }
  if (memberId !== recipientId) {
    reasons.push(
      `member ${memberId} is not the recipient of round ${round}, ${recipientId} is`,
    );
  }
  if (amountMinor !== potMinor) {
    reasons.push(
      `claimed amount ${amountMinor} does not equal the pot of ${potMinor} minor units`,
    );
  }
  if (claimed.getTime() < parseDate(status.dueDate, "dueDate").getTime()) {
    reasons.push(
      `claim date ${claimedOn} is before the round due date ${status.dueDate}`,
    );
  }

  const approved = reasons.length === 0;
  return {
    claimId,
    approved,
    reasons,
    amountMinor: approved ? amountMinor : 0,
    checkedOn: claimedOn,
  };
}
