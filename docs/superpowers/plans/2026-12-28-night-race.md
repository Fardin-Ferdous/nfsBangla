# Night race + police: implementation plan

**Goal:** a playable 3D street race with a police pursuit at `/race`.
**Spec:** `docs/superpowers/specs/2026-12-28-night-race-design.md`
**Execution:** natively, in one session. The folder is not a git repository, so no commits.

## Architecture
The rules are a pure, headless simulation; rendering, sound and UI only read it.
The road is a flat closed ribbon. The player drives freely in world space; every other
car lives in road space (distance along, offset across), so it can never get lost.

| File | Responsibility |
|---|---|
| `lib/race/track.ts` | Centreline, projection, corner speeds |
| `lib/race/sim.ts` | Player physics, rivals, traffic, police, race state, autopilot |
| `lib/race/models.ts` | Procedural cars |
| `lib/race/city.ts` | Road, buildings, signs, lamps, sky |
| `lib/race/view.ts` | Renderer, camera, effects |
| `lib/race/audio.ts` | Synthesised sound |
| `components/race/Race.tsx` + `race.module.css` | Garage, HUD, input, results |
| `app/race/page.tsx` | Route |
| `scripts/race-tests/` | Headless tests (`npm run test:race`) |

## Constraints
No new dependencies. Fan site files unchanged. Original art, except the player's car.

## Tasks
- [x] Track + simulation, with tests for each rule below
- [x] City, cars, camera, effects
- [x] Garage, HUD, input, sound, results
- [x] Typecheck, production build, play-test on desktop and phone size

## Rules pinned by tests
- The road never comes near itself; no corner is tighter than the road allows.
- Autopilot finishes 3 laps, with position and time recorded.
- Going backwards over the line does not count a lap.
- The car can never leave the road or produce NaN, even with random input or long frames.
- Drifting fills nitro; nitro drains and raises speed.
- Stopping near police for 3 seconds means busted; driving on does not.
- Losing the police resets heat, and they return later.
- Roadblocks appear only from heat 2 and always leave a gap wider than a car.
