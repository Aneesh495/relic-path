# Reproduction and recovery

## Prepare a clean revision

Check out the release tag in a clean directory. Use Node 22 or newer, Make, Git, and tar. Chrome is required for browser evidence. Use `make doctor` to inspect the runtime prerequisites. Keep each campaign in a new output directory and check available disk space. On macOS, include APFS snapshots and other volumes in the machine-wide size check.

## Generate and verify

```sh
make play
# In another terminal
make browser
make acceptance
make verify BUNDLE=.evidence/acceptance
make verify-run TRACE=.evidence/expedition-demo.json
```

Evidence generation stores results and can exit with a failure after writing completed rows. Verification reads existing traces, reconciles manifest entries and reruns the independent oracle. Bootstrap scripts never fetch a third-party game. A dirty checkout emits a diagnostic source identity and cannot generate certified campaign or soak results.

## Recover a browser recording

Pause or reload the game in the same browser profile. A valid local checkpoint opens in Paused state. Continue from that position or export the trace. Restore, pause, resume, player mode changes and disconnect are visible audit events. Browser storage is bounded to one recent checkpoint. Export a large trace before closing the tab. Replays remain portable and may be opened without overwriting that checkpoint.

Run `make verify-run TRACE=/path/to/trace.json` against its source. Browser replay accepts compatible schema versions and checks physics regardless of the current checked-out revision. For archived local diagnosis, `node tools/verify.mjs --allowForeign TRACE` opts out of exact local revision comparison.

## Inspect a failed long run

Each [soak](../tools/soak.mjs) writes a separate status record, and on a controlled failure includes the exact recorded controls accumulated so far as a diagnostic. Preserve both files before another attempt. Inspect clock continuity, suspended processes, terminal cause, policy state, and exact source. A failed process cannot restart a single certified interval. Start a new run in a different output file after identifying the cause. Pass a unique output path with `make soak SOAK_OUT=.evidence/frame-avoid-attempt-2.json`. Each attempt reserves its identity and retains the actual clock sample when continuity fails.
