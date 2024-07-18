# Architecture decision records

## 01. Browser and command line share modules

The loopback server ships native ES modules, so the browser and Node execute the same engine and action code. Packaging stays dependency-free. Headless paths still identify which input and rendering adapter they actually exercised.

## 02. Pace and physics use integer ticks

Freeze pace per segment and keep overshoot during turns. A single player command represents one fixed logical step. This bounds collision and carry-over checks and lets a second implementation use the same declared units.

## 03. Branches follow explicit course edges

Branch history contributes to the next layout identity independently of the profile selected by the itinerary. Both open fork choices matter. Required corners fail on an incorrect choice. The graph remains regenerable without storing all future segments.

## 04. Drift and turn use separate controls

A/D affect immediate lateral target while arrows latch a turn within a defined distance band. Movement, heading and animated camera have independently inspectable fields. Invalid actions are rejected before the tick advances.

## 05. Mode handoffs preserve momentum

Foot, raft, sail, cable and cart each contribute physical modifiers. Entry and exit at a deterministic longitudinal boundary keep previous velocity. Transport checks therefore test accommodation rather than clearing player state.

## 06. A visible instrument supplies frame perception

Generate a canonical pixel grid of labeled gauges and decode it without structured observations. Browser tests read back actual Canvas pixels. The compromise is limited optical scope and no interpretation of the perspective scene.

## 07. Fixed search for the first calibration

Use a small preset grid and leave-biome-out selection on training seeds. Retain each candidate score and use three distinct held-out seeds for the decisive check. The method has no synthetic optimizer history or externally trained model.

## 08. Reconcile pickups with exact integer sweeps

Cross multiplication avoids divergent inclusive boundary rounding. A turn lean applies at the coin mark even when the next frame belongs to another orientation. The recorded opportunity denominator is the number of reached marks.

## 09. Replay uses an independent recurrence

Share public profile declarations only. Reimplement route hashing, mode entry, turn logic, physics, contacts and outcomes. Test semantically valid but false records after rehashing ordinary manifests.

## 10. Recovery always starts a new evidence segment

A browser reload replays from a verified local recording and stages it as paused with an explicit restore event. Soaks require a continuous dedicated process and fail on an audit lifecycle event.

## 11. Pin external scope to publisher evidence

A store listing identifies a package and scope. A verified compatibility row requires a permitted execution on the exact build and map. Keep storefront and cabinet variants distinct and retain missing or archived scopes.

## 12. Stage assets as a draft

Bind evidence and the runnable kit to the exact version-tag commit. Verify asset parity before publishing a prerelease. Keep exact release scope in the asset index and retain raw negative and baseline outcomes.
