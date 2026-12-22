/**
 * Payout release, the integration point of the rotation engine and the
 * verification module.
 *
 * A payout is released only when all three gates pass: getPayout
 * succeeds for the round, meaning every member contributed in full,
 * verifyMember passes for the recipient, and checkClaim approves the
 * claim. Any gate failing returns released false with every reason
 * named, and no partial release path exists.
 */

import { getPayout } from "./rotation.mjs";
import { checkClaim, verifyMember } from "./verification.mjs";

function fail(message) {
  throw new TypeError(message);
}

function isPlainObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Decide whether a round payout can be released.
 *
 * @param {object} circle the object returned by createCircle, after contributions are recorded
 * @param {object} request
 * @param {object} request.member recipient details, same shape verifyMember takes
 * @param {object} request.claim payout claim, same shape checkClaim takes
 * @returns {object} released, reasons, payout when released, plus both gate results
 */
export function releasePayout(circle, request) {
  if (!isPlainObject(request)) {
    fail("request must be an object with member and claim");
  }
  const { member, claim } = request;
  if (!isPlainObject(member)) {
    fail("request.member must be an object");
  }
  if (!isPlainObject(claim)) {
    fail("request.claim must be an object");
  }

  const reasons = [];

  let payout = null;
  try {
    payout = getPayout(circle, claim.round);
  } catch (error) {
    reasons.push(error.message);
  }

  // The recipient is already a circle member at payout time, so the
  // duplicate check in verifyMember runs against the other members.
  const verification = verifyMember(member, {
    circleName: circle.name,
    existingMemberIds: circle.members.filter((id) => id !== member.memberId),
    asOfDate: claim.claimedOn,
  });
  reasons.push(...verification.reasons);

  if (payout && member.memberId !== payout.recipientId) {
    reasons.push(
      `member ${member.memberId} is not the recipient of round ${claim.round}, ${payout.recipientId} is`,
    );
  }

  const claimCheck = checkClaim(claim, circle);
  for (const reason of claimCheck.reasons) {
    if (!reasons.includes(reason)) {
      reasons.push(reason);
    }
  }

  const released = reasons.length === 0;
  return {
    released,
    reasons,
    payout: released ? payout : null,
    verification,
    claimCheck,
  };
}
