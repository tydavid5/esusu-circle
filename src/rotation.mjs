/**
 * Contribution schedule and payout rotation engine for an esusu circle.
 *
 * Money is always integer minor units (kobo for NGN, cents for USD).
 * Floats are rejected everywhere an amount appears, so a pot can never
 * drift by rounding. Dates are ISO calendar dates, YYYY-MM-DD, always
 * injected by the caller. Nothing here reads the wall clock, which keeps
 * every result deterministic and testable.
 *
 * The missed contribution rule is explicit: a round pays out only when
 * every member has contributed the full amount for that round. Until
 * then the payout is blocked and the shortfall is reported in minor
 * units with the names of the members still owing. There is no partial
 * payout path.
 */

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const CURRENCY_PATTERN = /^[A-Z]{3}$/;

function fail(message) {
  throw new TypeError(message);
}

function isPlainObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requireMinorUnits(value, field) {
  if (!Number.isSafeInteger(value) || value <= 0) {
    fail(`${field} must be a positive integer in minor units, got ${value}`);
  }
  return value;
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

function formatDate(date) {
  return date.toISOString().slice(0, 10);
}

function addDays(date, days) {
  const next = new Date(date.getTime());
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

function validateMembers(members) {
  if (!Array.isArray(members) || members.length < 2) {
    fail("members must be an array of at least two member ids");
  }
  for (const member of members) {
    if (typeof member !== "string" || member.trim() === "") {
      fail(`every member id must be a non-empty string, got ${member}`);
    }
  }
  if (new Set(members).size !== members.length) {
    fail("members must not contain duplicates");
  }
  return [...members];
}

function validatePayoutOrder(payoutOrder, members) {
  if (payoutOrder === undefined) {
    return [...members];
  }
  if (!Array.isArray(payoutOrder) || payoutOrder.length !== members.length) {
    fail("payoutOrder must list every member exactly once");
  }
  const memberSet = new Set(members);
  if (
    new Set(payoutOrder).size !== payoutOrder.length ||
    payoutOrder.some((member) => !memberSet.has(member))
  ) {
    fail("payoutOrder must be a permutation of members");
  }
  return [...payoutOrder];
}

/**
 * Create a circle and its full schedule.
 *
 * One round per member, so every member receives the pot exactly once.
 * Round 1 is due on startDate, each later round is intervalDays after
 * the previous one. The pot each round is contributionMinor multiplied
 * by the member count.
 *
 * @param {object} config
 * @param {string} config.name circle name
 * @param {string[]} config.members at least two unique member ids
 * @param {number} config.contributionMinor per member per round, integer minor units
 * @param {string} [config.currency] three letter code, defaults to NGN
 * @param {string} config.startDate due date of round 1, YYYY-MM-DD
 * @param {number} config.intervalDays days between rounds, positive integer
 * @param {string[]} [config.payoutOrder] permutation of members, defaults to members order
 * @param {number} [config.rounds] must equal the member count when given
 * @returns {object} the circle, with schedule and an empty contributions list
 */
export function createCircle(config) {
  if (!isPlainObject(config)) {
    fail("config must be an object");
  }
  const { name, members, contributionMinor, startDate, intervalDays } = config;
  const currency = config.currency ?? "NGN";

  if (typeof name !== "string" || name.trim() === "") {
    fail("name must be a non-empty string");
  }
  const memberList = validateMembers(members);
  requireMinorUnits(contributionMinor, "contributionMinor");
  if (typeof currency !== "string" || !CURRENCY_PATTERN.test(currency)) {
    fail(`currency must be a three letter code, got ${currency}`);
  }
  const start = parseDate(startDate, "startDate");
  if (!Number.isSafeInteger(intervalDays) || intervalDays <= 0) {
    fail(`intervalDays must be a positive integer, got ${intervalDays}`);
  }
  if (config.rounds !== undefined && config.rounds !== memberList.length) {
    fail(
      `rounds must equal the member count (${memberList.length}) so every member receives the pot once, got ${config.rounds}`,
    );
  }
  const payoutOrder = validatePayoutOrder(config.payoutOrder, memberList);

  const potMinor = contributionMinor * memberList.length;
  if (!Number.isSafeInteger(potMinor)) {
    fail("contributionMinor is too large, the pot exceeds safe integer range");
  }

  const schedule = payoutOrder.map((recipientId, index) => ({
    round: index + 1,
    dueDate: formatDate(addDays(start, index * intervalDays)),
    recipientId,
    potMinor,
  }));

  return {
    name,
    members: memberList,
    contributionMinor,
    currency,
    startDate,
    intervalDays,
    rounds: memberList.length,
    payoutOrder,
    schedule,
    contributions: [],
  };
}

function requireCircle(circle) {
  if (
    !isPlainObject(circle) ||
    !Array.isArray(circle.members) ||
    !Array.isArray(circle.schedule) ||
    !Array.isArray(circle.contributions)
  ) {
    fail("circle must be an object returned by createCircle");
  }
  return circle;
}

function requireRound(circle, round) {
  if (!Number.isSafeInteger(round) || round < 1 || round > circle.rounds) {
    fail(`round must be an integer between 1 and ${circle.rounds}, got ${round}`);
  }
  return circle.schedule[round - 1];
}

/** The full schedule, one entry per round, in round order. */
export function getSchedule(circle) {
  requireCircle(circle);
  return circle.schedule.map((entry) => ({ ...entry }));
}

/**
 * Record one member contribution for one round. The amount must equal
 * the circle contribution exactly, partial payments are not accepted,
 * and a second contribution from the same member in the same round is
 * rejected. The circle is mutated and the recorded entry returned.
 */
export function recordContribution(circle, contribution) {
  requireCircle(circle);
  if (!isPlainObject(contribution)) {
    fail("contribution must be an object");
  }
  const { round, memberId, amountMinor, recordedOn } = contribution;
  requireRound(circle, round);
  if (!circle.members.includes(memberId)) {
    fail(`memberId ${memberId} is not a member of this circle`);
  }
  requireMinorUnits(amountMinor, "amountMinor");
  if (amountMinor !== circle.contributionMinor) {
    fail(
      `amountMinor must equal the circle contribution of ${circle.contributionMinor}, got ${amountMinor}`,
    );
  }
  parseDate(recordedOn, "recordedOn");
  const duplicate = circle.contributions.some(
    (entry) => entry.round === round && entry.memberId === memberId,
  );
  if (duplicate) {
    fail(`member ${memberId} has already contributed in round ${round}`);
  }
  const entry = { round, memberId, amountMinor, recordedOn };
  circle.contributions.push(entry);
  return { ...entry };
}

/**
 * Status of one round. Pass asOfDate (YYYY-MM-DD) to also learn whether
 * the round is overdue, meaning the due date has passed with members
 * still owing. Without asOfDate, overdue is false.
 */
export function getRoundStatus(circle, round, asOfDate) {
  requireCircle(circle);
  const entry = requireRound(circle, round);
  const paidMemberIds = circle.contributions
    .filter((contribution) => contribution.round === round)
    .map((contribution) => contribution.memberId);
  const paidSet = new Set(paidMemberIds);
  const missingMemberIds = circle.members.filter((member) => !paidSet.has(member));
  const collectedMinor = paidMemberIds.length * circle.contributionMinor;
  const complete = missingMemberIds.length === 0;

  let overdue = false;
  if (asOfDate !== undefined) {
    const asOf = parseDate(asOfDate, "asOfDate");
    overdue = !complete && asOf.getTime() > parseDate(entry.dueDate, "dueDate").getTime();
  }

  return {
    round,
    dueDate: entry.dueDate,
    recipientId: entry.recipientId,
    potMinor: entry.potMinor,
    collectedMinor,
    shortfallMinor: entry.potMinor - collectedMinor,
    paidMemberIds,
    missingMemberIds,
    complete,
    overdue,
  };
}

/**
 * The payout for a round, only when the round is complete. Throws with
 * the shortfall and the owing members named when anyone has missed, so
 * a blocked payout can never look like a paid one.
 */
export function getPayout(circle, round) {
  const status = getRoundStatus(circle, round);
  if (!status.complete) {
    fail(
      `round ${round} payout is blocked, shortfall ${status.shortfallMinor} minor units, still owing: ${status.missingMemberIds.join(", ")}`,
    );
  }
  return {
    round,
    recipientId: status.recipientId,
    amountMinor: status.potMinor,
    currency: circle.currency,
  };
}

/** The first incomplete round status, or null when every round is complete. */
export function nextPayout(circle, asOfDate) {
  requireCircle(circle);
  for (let round = 1; round <= circle.rounds; round += 1) {
    const status = getRoundStatus(circle, round, asOfDate);
    if (!status.complete) {
      return status;
    }
  }
  return null;
}

/** Totals across the whole circle, plus per round completion. */
export function circleSummary(circle, asOfDate) {
  requireCircle(circle);
  const rounds = circle.schedule.map((entry) =>
    getRoundStatus(circle, entry.round, asOfDate),
  );
  const completedRounds = rounds.filter((status) => status.complete).length;
  return {
    name: circle.name,
    currency: circle.currency,
    memberCount: circle.members.length,
    rounds: circle.rounds,
    completedRounds,
    contributionMinor: circle.contributionMinor,
    potMinor: circle.schedule[0].potMinor,
    collectedMinor: rounds.reduce((sum, status) => sum + status.collectedMinor, 0),
    paidOutMinor: completedRounds * circle.schedule[0].potMinor,
    finished: completedRounds === circle.rounds,
    roundStatuses: rounds,
  };
}
