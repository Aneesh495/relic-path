# Dependencies and source inventory

| Component | Version or path | Purpose | Rights and limits |
| --- | --- | --- | --- |
| Node | 22 or newer | Loopback HTTP, file tools, tests and trace verification | Node distribution license. Exact version in each evidence bundle. |
| Browser | Current ES-module browser, Chrome for captured checks | Canvas, Web Audio, Web Worker, local storage, browser input | Installed browser required for captured verification. Version recorded. |
| Git, Make, tar and shasum | System commands | Source identity, target orchestration, and release packaging | No runtime package installs. |
| Graphviz | `dot -V` identifies local build | SVG rendering from editable DOT | Optional for documentation regeneration. |
| GitHub Actions | Checkout v7.0.1, Setup Node v7.2.0 | Exact revision and Node setup for hosted gates | Pinned revisions in the workflows. |
| Physics, regions, journal, perception and verification | `src/` and `tools/` | Original implementation and experimental evidence tooling | No proprietary game binaries or extracted assets. |
| Ravine backdrop | [WebP](../public/art/ravine.webp) | Original environment concept for the scenic renderer | Built-in ImageGen output, locally encoded as WebP. |
| Explorer, vehicles, track and weather | [Canvas art](../src/world.mjs) | Original runtime silhouettes and scenery | Computed from original drawing primitives. |
| Sounds | [Sound synthesizer](../src/audio.mjs) | Original coin, turn, handoff, relic and death tones generated on the device | Synthesized tones and envelopes are dedicated under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). |
| Third-party title facts | [Publisher matrix](../public/catalog.json) | Traceable package and map metadata | Links identify source listings. No screenshots, binaries or audio pulled into this repository. |

The backdrop was generated from a wide dark fantasy archaeology concept. It specifies a basalt gate in a foggy mountain ravine at sunset, original ruins and architecture framing the scene, open space for the live road, and an absence of UI, text or characters.
