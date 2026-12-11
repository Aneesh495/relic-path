# Relic Path

Relic Path is an original branching endless runner and a research bench for testing player-limited controllers against independent physics replay.

## Play

Run with Node.js 22 or newer and a current desktop or mobile browser.

```sh
make bootstrap
make play
```

Open [the local expedition console](http://127.0.0.1:4173/). Select one of ten starting trails, a pilot, pace, seed and coin policy. Use **Expedition** to travel between biomes or **Single biome** to stay on one profile. The pilot can switch during play. The instrument panel shows the observed state, mode changes, and frame confidence.

| Player control | Input |
| --- | --- |
| Left or right drift | A or D |
| Jump or slide | Up or Down |
| Commit a corner or fork | Left or Right when the turn cue appears |
| Pause or resume | Escape |
| Touch | On-screen drift, turn, jump, and slide controls |

Five turns earn a relic. The explorer journal banks completed manual runs and unlocks keepsakes locally. The display counts reached coin marks as opportunities. Collect and Avoid describe the agent's objective. Manual runs can be inspected under either policy after recording.

Download a trace and open it in **Replay** to check the complete input and event stream before playback. Closing the browser can save an active run. A successful reload recovers it in a paused state and marks the trace as segmented.

## Reproduce

```sh
make test
make routes
make demo verify-run
make bench
make map-matrix
```

`make routes` generates and verifies 100,000 structured route witnesses, with separate frame, occlusion, baseline and impossible-route cases. The trace bundles retain the failed diagnostic cases and reproducible input sequences. The browser matrix requires locally installed Chrome. In another terminal with the server running, call `make browser`.

Each GitHub prerelease carries the runnable kit, a release note, acceptance evidence, the verified source commit and asset digests. Preview limitations and current gates are in the [release notes](docs/RELEASE.md) and [evidence index](docs/EVIDENCE.md).

## Design

- [Architecture and editable diagrams](docs/ARCHITECTURE.md)
- [Motion, course generation and action encoding](docs/DOMAIN.md)
- [Freeze plan and experimental limits](docs/EXPERIMENTS.md)
- [Dependencies, art, and sound](docs/INVENTORY.md)
- [Recovery, reproduction and verification](docs/RUNBOOK.md)
- [Source-linked walkthroughs](docs/WALKTHROUGHS.md)
- [Publisher title and map evidence](docs/TARGETS.md)
