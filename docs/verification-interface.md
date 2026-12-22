# Verification interface

This is the contract for the verification half of the first joint pull request, owned by Oluwatoba Daniel. The rotation engine in `src/rotation.mjs` is already built against these shapes, so the verification module plugs in without either side guessing. The module itself is Toba's work and is deliberately not implemented here.

Create `src/verification.mjs` exporting the two functions below, with types added to `src/index.d.ts` and exports added to `src/index.mjs` in the same pull request. Tests go in `test/verification.test.mjs` using `node:test`, same as the rotation tests. No runtime dependencies, and no personal data stored in the repo or in test fixtures, use invented member ids like the rotation tests do.

## verifyMember

Checks whether a member is verified enough to join a circle and receive a payout.

```js
verifyMember(member, context)
```

Input `member`:

| Field | Type | Meaning |
| --- | --- | --- |
| `memberId` | string | The id used in the circle members list |
| `displayName` | string | Name the circle knows them by |
| `phone` | string, optional | Contact number, when provided |
| `identityChecked` | boolean | Whether an identity check has been completed outside this module |
| `joinedOn` | string | ISO date, YYYY-MM-DD |

Input `context`:

| Field | Type | Meaning |
| --- | --- | --- |
| `circleName` | string | Circle the member is joining |
| `existingMemberIds` | string[] | Members already in the circle |
| `asOfDate` | string | ISO date the check is run for, injected, never the wall clock |

Output, returned directly or as a Promise:

```js
{
  memberId,          // string, echoed back
  verified,          // boolean
  reasons,           // string[], empty when verified, one plain reason per failed check
  checkedOn,         // string, the asOfDate the check ran for
}
```

Expected checks: member id is present and not already in the circle, display name is present, identity check is complete, and the join date is a real date not after `asOfDate`. Every failed check adds a reason and makes `verified` false. Bad input shapes throw a `TypeError` with a clear message, matching the rotation engine style.

## checkClaim

Checks whether a payout claim for a completed round can be released to its recipient.

```js
checkClaim(claim, circleState)
```

Input `claim`:

| Field | Type | Meaning |
| --- | --- | --- |
| `claimId` | string | Unique id for this claim |
| `round` | number | Round being claimed |
| `memberId` | string | Member claiming, must be the round recipient |
| `amountMinor` | number | Amount claimed, integer minor units |
| `claimedOn` | string | ISO date, YYYY-MM-DD |

Input `circleState` is the object returned by `createCircle`, after contributions are recorded. Use `getRoundStatus` and `getPayout` from `src/rotation.mjs` rather than recomputing round state.

Output, returned directly or as a Promise:

```js
{
  claimId,           // string, echoed back
  approved,          // boolean
  reasons,           // string[], empty when approved
  amountMinor,       // number, the approved amount, 0 when not approved
  checkedOn,         // string, the claimedOn date the check ran for
}
```

Expected checks: the round exists, the round is complete with no shortfall, the claimant is that round's recipient, the claimed amount equals the pot exactly, and the claim date is not before the round due date. A claim against an incomplete round is not approved and the reason names the shortfall, reusing the rotation engine wording where it helps.

## Integration point

The integration commit wires the two halves together: a payout is released only when `getPayout` succeeds for the round, `verifyMember` passes for the recipient, and `checkClaim` approves the claim. That commit is written together and carries both authors, so neither side needs to build the wiring alone. Until then, each half is tested on its own against this contract.
