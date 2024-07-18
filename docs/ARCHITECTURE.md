# Architecture

The game advances in fixed logical ticks. [Course generation](../src/course.mjs) freezes each segment as a function of the input seed, segment index and choice history. [Runner](../src/engine.mjs) owns mutable physics. [Observation](../src/observation.mjs) derives the visible facts and instruments from it. Both controller modes emit the same player input bitfield. Browser simulation, input capture, and frame perception close the loop on the client.

[Architecture overview](diagrams/01-system.svg) ([editable DOT](diagrams/01-system.dot)).

The browser [drawing code](../src/world.mjs) renders a perspective view with separate camera and heading. The [instrument renderer](../src/instrument.mjs) draws an inspectable RGB frame. The browser frame pilot reads those pixels back through Canvas. The headless frame runner uses the same RGB raster directly. The scenic view and its lighting do not enter the frame controller.

[Oracle](../src/oracle.mjs) implements the integer recurrence and route generation independently using the declarative profile constants. It reconstructs the decisive rule outcomes from packed player controls. [Pilot conformance](../tools/pilot-verify.mjs) is a separate claim that reexecutes the frozen controller to check whether it emitted those controls. [Bundle verification](../tools/bundle.mjs) checks identity, counts and completeness against the trusted plan.

| Topic | Render | Editable |
| --- | --- | --- |
| System | [SVG](diagrams/01-system.svg) | [DOT](diagrams/01-system.dot) |
| Course graph | [SVG](diagrams/02-course.svg) | [DOT](diagrams/02-course.dot) |
| Tick pipeline | [SVG](diagrams/03-tick.svg) | [DOT](diagrams/03-tick.dot) |
| Transport | [SVG](diagrams/04-transport.svg) | [DOT](diagrams/04-transport.dot) |
| Camera and motion | [SVG](diagrams/05-camera.svg) | [DOT](diagrams/05-camera.dot) |
| Raster agent | [SVG](diagrams/06-sensor.svg) | [DOT](diagrams/06-sensor.dot) |
| Coin sweep | [SVG](diagrams/07-coin.svg) | [DOT](diagrams/07-coin.dot) |
| Lifecycle and restore | [SVG](diagrams/08-lifecycle.svg) | [DOT](diagrams/08-lifecycle.dot) |
| Independent replay | [SVG](diagrams/09-replay.svg) | [DOT](diagrams/09-replay.dot) |
| Frozen campaign | [SVG](diagrams/10-campaign.svg) | [DOT](diagrams/10-campaign.dot) |
| Soak wall clock | [SVG](diagrams/11-clock.svg) | [DOT](diagrams/11-clock.dot) |
| Hosted release | [SVG](diagrams/12-release.svg) | [DOT](diagrams/12-release.dot) |

[Decision records](DECISIONS.md) describe the selected constraints and tradeoffs.
