# Contributing

Work on a branch, never directly on main. Branch names say what the work is, for example `feat/verification-claim-checks` or `fix/rotation-overdue-flag`.

Every change lands through a pull request with tests. Run `npm test` before pushing, and a pull request with failing tests does not merge. New behaviour needs a test that fails without the change, and money or date logic needs its edge cases covered, not just the happy path.

Destiny reviews pull requests before they merge. The author of a change does not merge their own pull request without that review.

When two people genuinely write a commit together, both names go on it with a co-author trailer in the commit message, so GitHub credits both authors:

```
Wire verification into the payout flow

Co-authored-by: Name <email>
```

Use the email tied to the co-author's GitHub account, or the credit will not attach to their profile. Trailers are for real joint work only, never added after the fact to share credit for solo work.

Money is integer minor units everywhere, floats are rejected. Dates are injected by the caller, code here does not read the wall clock. Keep the core chain agnostic and dependency free unless a change argues otherwise in its pull request.
