# Source contracts

## Personal data

The current collections live in localStorage. IndexedDB holds SHA-256 verification digests. A digest checks agreement with a previous write. It cannot establish identity, completeness or the correctness of an older backup.

Keep preferences separate from intentional collection writes. Recheck current evidence under the collection lock. The two stores cannot commit atomically. Distinguish a new collection and a verified empty list from failed reads, incompatible data and inconsistent evidence. Only a confirmed `saved` result may drive success, cache changes or publication. A transient error must preserve the initial evidence. A newer digest cannot authorize an older view.

For recovery, re-read the exact original and its evidence, verify a separate local copy, show the effect, request consent, then check again under the same lock as the write. Stop on a changed source. Never silently downgrade unknown data. Deleting the recovery copy requires separate consent after verified success.

## Derived state

A confirmed change to birth inputs invalidates the affected person's natal and birth-sky results, including pending computations. Confirm freshness and validate the engine, exact input fingerprint and chart geometry before reuse. Preserve unrelated entries.

Today follows real time. The simulation clock belongs to the planetarium. Keep civil dates separate from UTC instants and historical IANA conversions. Current sky uses Astronomy Engine. Swiss Ephemeris supplies Placidus geometry with a shared validation boundary. Reject unavailable geometry without manufacturing houses.

## Android

DailySnapshot feeds Today and a limited widget projection. Verify both source collections before publication. Preserve native ordering across process restarts and reject stale updates. Launcher callbacks can update calendar labels independently of fresh sky calculations.

Reconcile only managed reminder IDs against verified records and current preferences. Keep cancellation and scheduling ordered and recheck currency before each batch. Native work can finish late. Recovery from an interrupted plan requires reconciliation. Permission loss must preserve preferences. Already delivered notifications may remain visible.

[Owner map](CODEMAP.md) · [Verification](TEST-IMPACT.md) · [Privacy](../../PRIVACY.md)
