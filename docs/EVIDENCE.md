# Acceptance and evidence

The downloadable release evidence includes the frozen source, workload records, exact tool results, and a machine-readable `release-index.json`. The release index is generated only after the release-pack verification steps run.

| Requirement | Implementation and check | Preview delivery status |
| --- | --- | --- |
| Playable game, branches and ten routes | [Physics](../src/engine.mjs), [surface](../src/app.mjs), [browser script](../tools/browser.mjs) | Includes artifacts and browser report |
| Per-profile route evidence | [Campaign plan](../tools/plan.mjs), [oracle](../src/oracle.mjs), released `release-full/` | Witness and exception counts in the release index |
| Frame, occlusion and controls | [Raster](../src/instrument.mjs), [control](../src/control.mjs), [calibration](../tools/calibrate.mjs) | Visible-gauge scope with frozen and retuned baselines |
| Adversarial and corrupt evidence | [Verifier](../tools/bundle.mjs), [mutations](../tools/negative.mjs) | Raw verifier outputs in the evidence package |
| Publisher map catalog | [Matrix sources and access](TARGETS.md) | Listings audited within declared scope, no permitted third-party execution |
| Independent continuity | [Soak harness](../tools/soak.mjs), [clock checks](../src/trace.mjs) | Full 24-hour outcomes are open. The initial preview attempts stopped on host clock gaps with no in-game deaths. |
| Release integrity | [Staging script](../tools/release-pack.sh), [notes](RELEASE.md) | Tag and asset digests supplied by GitHub |
| Original source and history milestones | Source and commit history | Open at preview stage |

The coin denominator is reached pickup marks, with an upper bound on attainable coins. It does not claim an independently optimized maximum for every arbitrary layout. Diagnostic deaths are retained. Attempted versus completed profiles and all selected freeze seeds are included.
