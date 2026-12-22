import assert from "node:assert/strict";
import test from "node:test";

import {
  circleSummary,
  createCircle,
  getPayout,
  getRoundStatus,
  getSchedule,
  nextPayout,
  recordContribution,
} from "../src/index.mjs";

const baseConfig = {
  name: "Lagos Market Women Ajo",
  members: ["ada", "bola", "chidi", "damilola"],
  contributionMinor: 500_000, // NGN 5,000 in kobo
  startDate: "2027-01-04",
  intervalDays: 7,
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

test("schedule has one round per member with weekly due dates", () => {
  const circle = createCircle(baseConfig);
  const schedule = getSchedule(circle);
  assert.equal(schedule.length, 4);
  assert.deepEqual(
    schedule.map((entry) => entry.dueDate),
    ["2027-01-04", "2027-01-11", "2027-01-18", "2027-01-25"],
  );
  assert.deepEqual(
    schedule.map((entry) => entry.round),
    [1, 2, 3, 4],
  );
});

test("rotation covers each member exactly once, in payout order", () => {
  const circle = createCircle({
    ...baseConfig,
    payoutOrder: ["chidi", "ada", "damilola", "bola"],
  });
  const recipients = getSchedule(circle).map((entry) => entry.recipientId);
  assert.deepEqual(recipients, ["chidi", "ada", "damilola", "bola"]);
  assert.equal(new Set(recipients).size, baseConfig.members.length);
});

test("pot is contribution times member count, integer minor units", () => {
  const circle = createCircle(baseConfig);
  for (const entry of getSchedule(circle)) {
    assert.equal(entry.potMinor, 2_000_000);
  }
  assert.equal(circle.currency, "NGN");
});

test("complete round pays the full pot to the round recipient", () => {
  const circle = createCircle(baseConfig);
  payRound(circle, 1);
  assert.deepEqual(getPayout(circle, 1), {
    round: 1,
    recipientId: "ada",
    amountMinor: 2_000_000,
    currency: "NGN",
  });
  const status = getRoundStatus(circle, 1);
  assert.equal(status.complete, true);
  assert.equal(status.shortfallMinor, 0);
  assert.deepEqual(status.missingMemberIds, []);
});

test("missed contribution blocks payout and names the shortfall", () => {
  const circle = createCircle(baseConfig);
  for (const memberId of ["ada", "bola", "chidi"]) {
    recordContribution(circle, {
      round: 1,
      memberId,
      amountMinor: circle.contributionMinor,
      recordedOn: "2027-01-04",
    });
  }
  const status = getRoundStatus(circle, 1);
  assert.equal(status.complete, false);
  assert.equal(status.collectedMinor, 1_500_000);
  assert.equal(status.shortfallMinor, 500_000);
  assert.deepEqual(status.missingMemberIds, ["damilola"]);
  assert.throws(() => getPayout(circle, 1), /blocked.*damilola/);
});

test("overdue needs an injected as-of date past the due date", () => {
  const circle = createCircle(baseConfig);
  assert.equal(getRoundStatus(circle, 1).overdue, false);
  assert.equal(getRoundStatus(circle, 1, "2027-01-04").overdue, false);
  assert.equal(getRoundStatus(circle, 1, "2027-01-05").overdue, true);
  payRound(circle, 1);
  assert.equal(getRoundStatus(circle, 1, "2027-02-01").overdue, false);
});

test("duplicate contribution in the same round is rejected", () => {
  const circle = createCircle(baseConfig);
  const contribution = {
    round: 1,
    memberId: "ada",
    amountMinor: circle.contributionMinor,
    recordedOn: "2027-01-04",
  };
  recordContribution(circle, contribution);
  assert.throws(() => recordContribution(circle, contribution), /already contributed/);
  // The same member in a different round is fine.
  recordContribution(circle, { ...contribution, round: 2 });
});

test("partial and float amounts are rejected", () => {
  const circle = createCircle(baseConfig);
  assert.throws(
    () =>
      recordContribution(circle, {
        round: 1,
        memberId: "ada",
        amountMinor: 250_000,
        recordedOn: "2027-01-04",
      }),
    /must equal the circle contribution/,
  );
  assert.throws(
    () =>
      recordContribution(circle, {
        round: 1,
        memberId: "ada",
        amountMinor: 500_000.5,
        recordedOn: "2027-01-04",
      }),
    /positive integer in minor units/,
  );
});

test("contribution from a non-member or bad round is rejected", () => {
  const circle = createCircle(baseConfig);
  assert.throws(
    () =>
      recordContribution(circle, {
        round: 1,
        memberId: "stranger",
        amountMinor: circle.contributionMinor,
        recordedOn: "2027-01-04",
      }),
    /not a member/,
  );
  for (const round of [0, 5, 1.5, "1"]) {
    assert.throws(
      () =>
        recordContribution(circle, {
          round,
          memberId: "ada",
          amountMinor: circle.contributionMinor,
          recordedOn: "2027-01-04",
        }),
      /round must be an integer/,
    );
  }
});

test("invalid configs are rejected", () => {
  const bad = [
    [{ ...baseConfig, members: [] }, /at least two/],
    [{ ...baseConfig, members: ["ada"] }, /at least two/],
    [{ ...baseConfig, members: ["ada", "ada"] }, /duplicates/],
    [{ ...baseConfig, members: ["ada", ""] }, /non-empty string/],
    [{ ...baseConfig, name: "" }, /name/],
    [{ ...baseConfig, contributionMinor: 0 }, /positive integer/],
    [{ ...baseConfig, contributionMinor: -100 }, /positive integer/],
    [{ ...baseConfig, contributionMinor: 99.99 }, /positive integer/],
    [{ ...baseConfig, intervalDays: 0 }, /intervalDays/],
    [{ ...baseConfig, intervalDays: 7.5 }, /intervalDays/],
    [{ ...baseConfig, currency: "naira" }, /three letter/],
    [{ ...baseConfig, rounds: 3 }, /rounds must equal/],
    [{ ...baseConfig, payoutOrder: ["ada", "bola"] }, /exactly once/],
    [
      { ...baseConfig, payoutOrder: ["ada", "bola", "chidi", "stranger"] },
      /permutation/,
    ],
    [
      { ...baseConfig, payoutOrder: ["ada", "ada", "chidi", "bola"] },
      /permutation/,
    ],
  ];
  for (const [config, pattern] of bad) {
    assert.throws(() => createCircle(config), pattern);
  }
  assert.throws(() => createCircle(null), /config must be an object/);
});

test("impossible and malformed dates are rejected", () => {
  for (const startDate of ["2027-02-30", "04-01-2027", "2027/01/04", "2027-13-01", 20270104]) {
    assert.throws(() => createCircle({ ...baseConfig, startDate }), /startDate/);
  }
});

test("schedule crosses leap day and month boundaries correctly", () => {
  const circle = createCircle({
    ...baseConfig,
    members: ["ada", "bola", "chidi"],
    startDate: "2028-02-28",
    intervalDays: 1,
  });
  assert.deepEqual(
    getSchedule(circle).map((entry) => entry.dueDate),
    ["2028-02-28", "2028-02-29", "2028-03-01"],
  );
  const monthly = createCircle({ ...baseConfig, startDate: "2027-01-31", intervalDays: 30 });
  assert.equal(getSchedule(monthly)[1].dueDate, "2027-03-02");
});

test("nextPayout walks incomplete rounds and ends at null", () => {
  const circle = createCircle(baseConfig);
  assert.equal(nextPayout(circle).round, 1);
  payRound(circle, 1);
  const next = nextPayout(circle);
  assert.equal(next.round, 2);
  assert.equal(next.recipientId, "bola");
  payRound(circle, 2);
  payRound(circle, 3);
  payRound(circle, 4);
  assert.equal(nextPayout(circle), null);
});

test("summary totals collected and paid out across rounds", () => {
  const circle = createCircle(baseConfig);
  payRound(circle, 1);
  recordContribution(circle, {
    round: 2,
    memberId: "ada",
    amountMinor: circle.contributionMinor,
    recordedOn: "2027-01-11",
  });
  const summary = circleSummary(circle);
  assert.equal(summary.memberCount, 4);
  assert.equal(summary.completedRounds, 1);
  assert.equal(summary.collectedMinor, 2_500_000);
  assert.equal(summary.paidOutMinor, 2_000_000);
  assert.equal(summary.finished, false);
  payRound(circle, 3);
  payRound(circle, 4);
  for (const memberId of ["bola", "chidi", "damilola"]) {
    recordContribution(circle, {
      round: 2,
      memberId,
      amountMinor: circle.contributionMinor,
      recordedOn: "2027-01-11",
    });
  }
  const done = circleSummary(circle);
  assert.equal(done.finished, true);
  assert.equal(done.collectedMinor, 8_000_000);
  assert.equal(done.paidOutMinor, 8_000_000);
});

test("getSchedule returns copies, mutating them does not corrupt the circle", () => {
  const circle = createCircle(baseConfig);
  getSchedule(circle)[0].potMinor = 1;
  assert.equal(getSchedule(circle)[0].potMinor, 2_000_000);
});
