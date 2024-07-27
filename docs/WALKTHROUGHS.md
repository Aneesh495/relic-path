# Walkthroughs

## 1. From movement to a turn

Start Ember Ridge and hold A for a short drift. Follow the jump or slide cue. A corner uses an arrow when it is in range. [Engine.step](../src/engine.mjs) advances longitudinal position, adjusts lateral motion, applies gesture timers, checks interactions, and then resolves the branch. Inspect the turn and new profile in the live instrument.

## 2. From cliff to transport

Run `make demo verify-run`. The starting Razor Bend segment turns into Twin Arches, then reaches a cable handoff and a sail later in the route. Open the saved JSON in Replay. Compare the event records against [the route graph](../src/course.mjs) and [the launch workload](../tools/demo.mjs).

## 3. A coin can invalidate avoidance

Run the bounded campaign and inspect `fixture-unavoidable.json`. The coin crosses every start lane by design. Removing its event but keeping the file hash consistent is caught by [oracle replay](../src/oracle.mjs) and [the mutation suite](../tools/negative.mjs). Compare this record against any successful Ember Ridge Avoid trace.

## 4. Inspect a restored run

Start a manual session and pause with Escape. Reload the browser. Resume from the paused checkpoint or save the trace. The record has the original pause plus a restore event and any later resume. [Browser restoration](../src/app.mjs) independently verifies the snapshot before resuming from its controls. [Soak clock certification](../src/trace.mjs) rejects a restore in a continuous interval.
