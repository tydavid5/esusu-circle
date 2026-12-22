import assert from "node:assert/strict";
import test from "node:test";

import {
  checkClaim,
  createCircle,
  recordContribution,
  verifyMember,
} from "../src/index.mjs";

const baseConfig = {
  name: "Lagos Market Women Ajo",
  members: ["ada", "bola", "chidi", "damilola"],
  contributionMinor: 500_000, // NGN 5,000 in kobo
  startDate: "2027-01-04",
  intervalDays: 7,
};

const baseMember = {
  memberId: "efe",
  displayName: "Efe Okafor",
  phone: "08030000000",
  identityChecked: true,
  joinedOn: "2027-01-02",
};

const baseContext = {
  circleName: "Lagos Market Women Ajo",
  existingMemberIds: ["ada", "bola", "chidi", "damilola"],
  asOfDate: "2027-01-04",
};

function payRound(circle, round, recordedOn = "2027-01-04") {
  for (const memberId of circle.members) {
    recordContribution(circle, {
      round,
      memberId,
      amountMinor: circle.contributionMinor,
      recordedOn,
    });
  }
}

test("verified member passes with no reasons", () => {
  assert.deepEqual(verifyMember(baseMember, baseContext), {
    memberId: "efe",
    verified: true,
    reasons: [],
    checkedOn: "2027-01-04",
  });
});

test("member without a phone still verifies, phone is optional", () => {
  const { phone, ...withoutPhone } = baseMember;
  const result = verifyMember(withoutPhone, baseContext);
  assert.equal(result.verified, true);
  assert.deepEqual(result.reasons, []);
});

test("member already in the circle fails and is named", () => {
  const result = verifyMember(
    { ...baseMember, memberId: "ada" },
    baseContext,
  );
  assert.equal(result.verified, false);
  assert.deepEqual(result.reasons, [
    "member ada is already a member of Lagos Market Women Ajo",
  ]);
});

test("missing member id and missing display name fail", () => {
  const result = verifyMember(
    { ...baseMember, memberId: "  ", displayName: "" },
    baseContext,
  );
  assert.equal(result.verified, false);
  assert.deepEqual(result.reasons, [
    "member id is missing",
    "display name is missing",
  ]);
});

test("identity check not complete fails", () => {
  const result = verifyMember(
    { ...baseMember, identityChecked: false },
    baseContext,
  );
  assert.equal(result.verified, false);
  assert.deepEqual(result.reasons, ["identity check is not complete"]);
});

test("join date after the check date fails", () => {
  const result = verifyMember(
    { ...baseMember, joinedOn: "2027-01-05" },
    baseContext,
  );
  assert.equal(result.verified, false);
  assert.deepEqual(result.reasons, [
    "join date 2027-01-05 is after 2027-01-04",
  ]);
});

test("join date on the check date passes", () => {
  const result = verifyMember(
    { ...baseMember, joinedOn: "2027-01-04" },
    baseContext,
  );
  assert.equal(result.verified, true);
  assert.deepEqual(result.reasons, []);
});

test("every failed check adds its own reason", () => {
  const result = verifyMember(
    {
      ...baseMember,
      memberId: "bola",
      displayName: "",
      identityChecked: false,
      joinedOn: "2027-02-01",
    },
    baseContext,
  );
  assert.equal(result.verified, false);
  assert.deepEqual(result.reasons, [
    "member bola is already a member of Lagos Market Women Ajo",
    "display name is missing",
    "identity check is not complete",
    "join date 2027-02-01 is after 2027-01-04",
  ]);
});

test("verifyMember rejects bad input shapes with a TypeError", () => {
  assert.throws(() => verifyMember(null, baseContext), TypeError);
  assert.throws(() => verifyMember(baseMember, null), TypeError);
  assert.throws(
    () => verifyMember({ ...baseMember, memberId: 7 }, baseContext),
    /memberId must be a string/,
  );
  assert.throws(
    () => verifyMember({ ...baseMember, identityChecked: "yes" }, baseContext),
    /identityChecked must be a boolean/,
  );
  assert.throws(
    () => verifyMember({ ...baseMember, phone: 8030000000 }, baseContext),
    /phone must be a string when provided/,
  );
  assert.throws(
    () => verifyMember({ ...baseMember, joinedOn: "2026-02-30" }, baseContext),
    /is not a real calendar date/,
  );
  assert.throws(
    () => verifyMember(baseMember, { ...baseContext, asOfDate: "04-01-2027" }),
    /asOfDate must be an ISO date string/,
  );
  assert.throws(
    () =>
      verifyMember(baseMember, {
        ...baseContext,
        existingMemberIds: "ada",
      }),
    /existingMemberIds must be an array/,
  );
});

test("claim on a complete round approves the full pot", () => {
  const circle = createCircle(baseConfig);
  payRound(circle, 1);
  assert.deepEqual(
    checkClaim(
      {
        claimId: "claim-1",
        round: 1,
        memberId: "ada",
        amountMinor: 2_000_000,
        claimedOn: "2027-01-04",
      },
      circle,
    ),
    {
      claimId: "claim-1",
      approved: true,
      reasons: [],
      amountMinor: 2_000_000,
      checkedOn: "2027-01-04",
    },
  );
});

test("claim on an incomplete round names the shortfall and the owing members", () => {
  const circle = createCircle(baseConfig);
  recordContribution(circle, {
    round: 1,
    memberId: "ada",
    amountMinor: 500_000,
    recordedOn: "2027-01-04",
  });
  const result = checkClaim(
    {
      claimId: "claim-1",
      round: 1,
      memberId: "ada",
      amountMinor: 2_000_000,
      claimedOn: "2027-01-04",
    },
    circle,
  );
  assert.equal(result.approved, false);
  assert.equal(result.amountMinor, 0);
  assert.deepEqual(result.reasons, [
    "round 1 payout is blocked, shortfall 1500000 minor units, still owing: bola, chidi, damilola",
  ]);
});

test("claim by the wrong member fails and names the real recipient", () => {
  const circle = createCircle(baseConfig);
  payRound(circle, 1);
  const result = checkClaim(
    {
      claimId: "claim-1",
      round: 1,
      memberId: "bola",
      amountMinor: 2_000_000,
      claimedOn: "2027-01-04",
    },
    circle,
  );
  assert.equal(result.approved, false);
  assert.equal(result.amountMinor, 0);
  assert.deepEqual(result.reasons, [
    "member bola is not the recipient of round 1, ada is",
  ]);
});

test("claim for the wrong amount fails", () => {
  const circle = createCircle(baseConfig);
  payRound(circle, 1);
  const result = checkClaim(
    {
      claimId: "claim-1",
      round: 1,
      memberId: "ada",
      amountMinor: 1_500_000,
      claimedOn: "2027-01-04",
    },
    circle,
  );
  assert.equal(result.approved, false);
  assert.equal(result.amountMinor, 0);
  assert.deepEqual(result.reasons, [
    "claimed amount 1500000 does not equal the pot of 2000000 minor units",
  ]);
});

test("claim dated before the round due date fails", () => {
  const circle = createCircle(baseConfig);
  payRound(circle, 1, "2027-01-11");
  const result = checkClaim(
    {
      claimId: "claim-2",
      round: 2,
      memberId: "bola",
      amountMinor: 2_000_000,
      claimedOn: "2027-01-10",
    },
    circle,
  );
  assert.equal(result.approved, false);
  assert.deepEqual(result.reasons, [
    "round 2 payout is blocked, shortfall 2000000 minor units, still owing: ada, bola, chidi, damilola",
    "claim date 2027-01-10 is before the round due date 2027-01-11",
  ]);
});

test("claim for a round that does not exist fails", () => {
  const circle = createCircle(baseConfig);
  const result = checkClaim(
    {
      claimId: "claim-9",
      round: 9,
      memberId: "ada",
      amountMinor: 2_000_000,
      claimedOn: "2027-01-04",
    },
    circle,
  );
  assert.equal(result.approved, false);
  assert.equal(result.amountMinor, 0);
  assert.deepEqual(result.reasons, [
    "round 9 does not exist in Lagos Market Women Ajo",
  ]);
});

test("every failed claim check adds its own reason", () => {
  const circle = createCircle(baseConfig);
  payRound(circle, 1);
  const result = checkClaim(
    {
      claimId: "claim-1",
      round: 1,
      memberId: "bola",
      amountMinor: 1_000_000,
      claimedOn: "2027-01-03",
    },
    circle,
  );
  assert.equal(result.approved, false);
  assert.equal(result.amountMinor, 0);
  assert.deepEqual(result.reasons, [
    "member bola is not the recipient of round 1, ada is",
    "claimed amount 1000000 does not equal the pot of 2000000 minor units",
    "claim date 2027-01-03 is before the round due date 2027-01-04",
  ]);
});

test("checkClaim rejects bad input shapes with a TypeError", () => {
  const circle = createCircle(baseConfig);
  const baseClaim = {
    claimId: "claim-1",
    round: 1,
    memberId: "ada",
    amountMinor: 2_000_000,
    claimedOn: "2027-01-04",
  };
  assert.throws(() => checkClaim(null, circle), TypeError);
  assert.throws(() => checkClaim(baseClaim, null), TypeError);
  assert.throws(
    () => checkClaim(baseClaim, { name: "not a circle" }),
    /circleState must be an object returned by createCircle/,
  );
  assert.throws(
    () => checkClaim({ ...baseClaim, round: 1.5 }, circle),
    /round must be an integer/,
  );
  assert.throws(
    () => checkClaim({ ...baseClaim, amountMinor: 0 }, circle),
    /amountMinor must be a positive integer in minor units/,
  );
  assert.throws(
    () => checkClaim({ ...baseClaim, amountMinor: -100 }, circle),
    /amountMinor must be a positive integer in minor units/,
  );
  assert.throws(
    () => checkClaim({ ...baseClaim, amountMinor: 2_000_000.5 }, circle),
    /amountMinor must be a positive integer in minor units/,
  );
  assert.throws(
    () => checkClaim({ ...baseClaim, claimedOn: "2027-13-01" }, circle),
    /is not a real calendar date/,
  );
});
