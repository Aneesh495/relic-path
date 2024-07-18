# Domain specification

## State and units

Logical ticks run at 20 Hz. The track uses integer units, with ten units per displayed meter. A segment is 960 units long. Standard speeds are 7 to 9 units per tick and High adds three. The left and right lane centers are ±92. Lateral position and velocity are integers. Longitudinal motion has a fixed segment pace independent of the point of view. Profile grade affects projection, and its listed pace represents that profile's simplified slope effect. Flight, cable, raft, and cart have explicit mode windows and grip. Sail changes the air-action duration. Water and sail add a deterministic crosswind or current.

The generator uses an unsigned 32-bit seed and mixes each segment with a branch-history digest. A segment's hazards are centered on marks 272, 482 and 692, with a deterministic -7 to +8 offset. Coin marks use independent bits from the same layout hash. Fork signs vary per segment and every third normal segment allows both directions. Expedition left steps one profile forward in the ordered atlas, and right steps two. Fixed mode retains the profile. Both retain longitudinal overshoot and lateral momentum across boundaries.

## Inputs

A player command occupies six bits. Bits 0 and 1 steer left or right. Bits 2 and 3 request jump or slide. Bits 4 and 5 latch a left or right turn. At most one bit per group is legal. Jump and slide begin when the previous action and cooldown expire. The terrain exerts bounded acceleration toward requested velocity. The track boundary clips position to ±136 and stops outwards velocity. The turn may be latched only in the final 120 units. A wrong forced choice kills immediately. A missed choice at the boundary ends the run.

## Interactions

Every event mark crossed on a tick is evaluated once. A gap checks airborne ticks. A beam checks remaining slide ticks. A transport gate requires a lane-centered window. An oscillating sweep alternates lanes with longitudinal phase. A wall is impassable. Gates and sweeps use the post-step lateral state with a branch lean. A coin tests the exact linearly interpolated crossing position, including the turn lean, against a 34-unit interaction radius. An unavoidable fixture places a cross-track coin. A replay must record it regardless of the pilot's policy.

Turn orientation advances in quarter turns; the camera smooths toward the profile baseline and the latched turn. Visual grade, character animation and weather never change the rule state. A death is terminal. There are no invulnerability, revive or score multiplier mechanics.

## Control model

The modal controller combines a brake estimate with a lateral target, absolute gesture lead and a separate corner latch. The frame mode uses public gauge bands with per-row color and tick distance. A masked observation extrapolates the previous hazard position with observed pace, and a missing frame defaults to no controls. The visible gauges are an original gameplay aid. No external visual layout is supported.
