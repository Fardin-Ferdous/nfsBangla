# Night race + police: design

## Intent
A browser 3D arcade racer in the spirit of NFS Underground / Most Wanted, at `/race`.
Assumed purpose (not confirmed by the user): to play and to show friends.
The user chose "Race + police", accepting fewer cars in the first version.

## Goals
- Garage: the player always drives the Lamborghini Terzo Millennio (model supplied by the user); paint colours.
- Race: 3 laps, 3 AI rivals, 3-2-1 countdown, some civilian traffic.
- Arcade driving: drift fills nitro, collisions cost speed.
- Police: join during lap 1 and chase the player. Heat 1-3 rises with time in
  pursuit and with rammed police cars; more heat means more cars and, from heat 2,
  roadblocks with a gap to drive through.
- Busted: nearly stopped with police close for 3 seconds ends the race.
- Escape: staying far from every police car fills an evade meter; heat then resets
  and police return after a pause.
- HUD: speed, gear, nitro, position, lap and lap time, minimap, heat, bust/evade meter.
- Results with best time saved in the browser.
- Controls: WASD/arrows, Space drift, Shift nitro, C camera, R reset, Esc pause;
  touch buttons on phones.
- Synthesised engine, tyre, nitro and siren sound, with mute.
- Added by the user while building: people in the road who can be hit (no gore; it raises
  police heat), and ten named graphics features: instancing, PBR, planar reflections,
  emissive light, volumetric fog, motion blur + grading, procedural geometry,
  atmospheric scattering, volumetric clouds, GPU particles.
- Must run smoothly on a Ryzen 5 5500U with integrated Radeon graphics.

## Non-goals
Multiplayer, open world, real car brands, NFS logos or assets, photorealism.

## Constraints
- The existing fan site stays unchanged.
- No new dependencies; Three.js is already installed.
- Original procedural car models and city.

## Approaches
- **Three.js with own arcade physics (picked):** runs in the browser, full control of drift feel.
- Physics engine: realistic crashes, but drift is hard to tune.
- Unity/Unreal: better graphics, but needs separate software.

## Left to the builder
Track shape, tuning numbers, colours and HUD styling.
