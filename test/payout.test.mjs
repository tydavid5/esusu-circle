import assert from "node:assert/strict";
import test from "node:test";

import { createCircle, recordContribution, releasePayout } from "../src/index.mjs";

const baseConfig = {
  name: "Lagos Market Women Ajo",
  members: ["ada", "bola", "chidi", "damilola"],
  contributionMinor: 500_000,
  startDate: "2027-01-04",
  intervalDays: 7,
};

const ada = {
  memberId: "ada",
  displayName: "Ada Lovelace",
  identityChecked: true,
  joinedOn: "2027-01-02",
};

const claim = {
  claimId: "claim-1",
  round: 1,
  memberId: "ada",
  amountMinor: 2_000_000,
  claimedOn: "2027-01-04",
};

function payRound(circle, round, skip = []) {
  for (const memberId of circle.members) {
    if (skip.includes(memberId)) continue;
    recordContribution(circle, {
      round,
      memberId,
      amountMinor: circle.contributionMinor,
      recordedOn: "2027-01-04",
    });
  }
}

test("verified recipient with approved claim releases the full pot", () => {
  const circle = createCircle(baseConfig);
  payRound(circle, 1);
  const result = releasePayout(circle, { member: ada, claim });
  assert.equal(result.released, true);
  assert.deepEqual(result.reasons, []);
  assert.deepEqual(result.payout, {
    round: 1,
    recipientId: "ada",
    amountMinor: 2_000_000,
    currency: "NGN",
  });
});

test("unverified recipient blocks release even on a complete round", () => {
  const circle = createCircle(baseConfig);
  payRound(circle, 1);
  const result = releasePayout(circle, {
    member: { ...ada, identityChecked: false },
    claim,
  });
  assert.equal(result.released, false);
  assert.equal(result.payout, null);
  assert.deepEqual(result.reasons, ["identity check is not complete"]);
});

test("failing claim check blocks release", () => {
  const circle = createCircle(baseConfig);
  payRound(circle, 1);
  const result = releasePayout(circle, {
    member: ada,
    claim: { ...claim, amountMinor: 1_500_000 },
  });
  assert.equal(result.released, false);
  assert.equal(result.payout, null);
  assert.deepEqual(result.reasons, [
    "claimed amount 1500000 does not equal the pot of 2000000 minor units",
  ]);
});

test("missed contribution still blocks release and names who owes", () => {
  const circle = createCircle(baseConfig);
  payRound(circle, 1, ["damilola"]);
  const result = releasePayout(circle, { member: ada, claim });
  assert.equal(result.released, false);
  assert.equal(result.payout, null);
  assert.deepEqual(result.reasons, [
    "round 1 payout is blocked, shortfall 500000 minor units, still owing: damilola",
  ]);
});

test("member details for the wrong person block release", () => {
  const circle = createCircle(baseConfig);
  payRound(circle, 1);
  const result = releasePayout(circle, {
    member: { ...ada, memberId: "bola", displayName: "Bola Ahmed" },
    claim,
  });
  assert.equal(result.released, false);
  assert.deepEqual(result.reasons, [
    "member bola is not the recipient of round 1, ada is",
  ]);
});

test("releasePayout rejects bad request shapes with a TypeError", () => {
  const circle = createCircle(baseConfig);
  assert.throws(() => releasePayout(circle, null), TypeError);
  assert.throws(() => releasePayout(circle, { claim }), /request.member/);
  assert.throws(() => releasePayout(circle, { member: ada }), /request.claim/);
});
