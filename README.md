# Esusu Circle

People already trust ajo and esusu with their savings, but the record of who paid, who is owing, and whose turn it is to collect usually lives in one person's notebook, and that is where disputes start.

Esusu Circle is a core engine for rotating community savings circles, built Nigeria first. Members agree a fixed contribution and a payout order. Every round, each member contributes the same amount and one member receives the whole pot, until every member has received it exactly once. The engine generates the contribution schedule, records who has paid each round, blocks a payout while anyone is still owing, and reports the shortfall with the owing members named. Money is integer minor units only, kobo for naira, so amounts never drift by rounding. Dates are injected by the caller, never read from a hidden clock, so every result is deterministic and testable.

The core is chain agnostic on purpose. The savings rules are the same whether settlement later happens by bank transfer or on a chain, so this layer owns the rules and nothing else. It has no runtime dependencies and runs on Node 20 or newer.

## How it works

```js
import { createCircle, recordContribution, getPayout } from "esusu-circle";

const circle = createCircle({
  name: "Lagos Market Women Ajo",
  members: ["ada", "bola", "chidi", "damilola"],
  contributionMinor: 500_000, // NGN 5,000 in kobo
  startDate: "2027-01-04",
  intervalDays: 7,
});

for (const memberId of circle.members) {
  recordContribution(circle, {
    round: 1,
    memberId,
    amountMinor: circle.contributionMinor,
    recordedOn: "2027-01-04",
  });
}

getPayout(circle, 1);
// { round: 1, recipientId: "ada", amountMinor: 2_000_000, currency: "NGN" }
```

If anyone has missed a round, `getPayout` throws and names the shortfall and the members still owing. There is no partial payout. `getRoundStatus` and `circleSummary` report paid, missing, collected, and overdue state for any round, and `nextPayout` finds the first round still waiting.

Run the tests with `npm test`.

## Team

Taiwo John leads the build and owns the contribution schedule and payout rotation engine in `src/rotation.mjs`. Oluwatoba Daniel owns member verification and claim checks, landing in the same first pull request against the interface in `docs/verification-interface.md`. Destiny Udurie owns backend and payments and reviews the pull request before it merges.

## Status

Honest status: this is the core engine from the first joint pull request, not a launched product. The rotation engine and its tests are in. The verification module is Toba's half of the same pull request and is not in yet, so nothing here verifies a member or releases a real payout. No money moves through this code today, there is no chain integration yet, and there is no interface for members. Those come after the core rules are proven and reviewed.
