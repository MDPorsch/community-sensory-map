# ADR-0009: Simulated ratings published on the public staging address

Date: 3 December 2026 | Status: accepted | Decider: the owner (explicit instruction, same day), implemented by the agent

## Context
The redesign brief required Cloudflare Access before simulated ratings were attached to identifiable real venues, and said to keep the demonstration local until then. The owner then asked to see and demonstrate the complete product through the existing staging address, and **superseded that requirement** for the public demonstration. The same instruction keeps the team area protected, live visitor submissions off, production untouched and everything within the free tier.

## Decision
Publish simulated, approved observations on the 15 real places in the existing staging database, with these safeguards, all tested:
- every page carries the notice "Demonstration version — real locations, simulated ratings and visitor experiences." and every place where evidence is shown says "simulated"; nothing is marked officially verified; no person is named;
- the Worker is deployed in demonstration mode **before** any simulated row is loaded, and the load refuses without it;
- only observations are added, each with the reserved id prefix; the real places and their facts are never written; no pending item is added, so a real moderation queue is never polluted; removal is one exact statement per table;
- the load refuses unless the database is `sensory-map-staging`, holds exactly the 15 real places and no genuine submission, and a backup was written first;
- `DEMO_MODE` is switched on from the git-ignored `staging.env` into the generated staging configuration only. No committed file contains it; both Workers refuse it when `APP_ENV=production`; `npm run demo -- audit` fails if production ever holds a simulated row;
- the three sending switches stay `false`, the team area stays dark, and the preview sign-in does not exist.

## Consequences
- The staging database now holds simulated rows until `npm run demo -- staging-remove --yes` is run; the factual dataset is untouched and a pre-load backup exists.
- The full hosted lifecycle (share, review, approve) is still blocked on Cloudflare Access and the staff list (B-20, B-02).
- Staging no longer proves "the database holds only real data": that guarantee now belongs to production, and `audit` checks it.
