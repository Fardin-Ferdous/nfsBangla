# Monster fan concept

An unofficial, scroll-driven 3D site for eight Monster flavours. Made for practice: not affiliated with Monster Energy Company, and the logo, can designs and names belong to them.

    npm install
    npm run dev      # http://localhost:3210
    npm run build    # static files in out/

| Where | What |
|---|---|
| `lib/drinks.ts` | Flavours: names, copy, colours, caffeine and calories |
| `lib/stage.ts` | The 3D can, fruit, ice, droplets and spray |
| `lib/rip.ts` | The three-claw tear used between flavours and sections |
| `components/Experience.tsx` | Page sections, scroll loop, can poses |
| `components/Cooler.tsx`, `lib/tank.ts` | Cooler wall and the ice tank (matter-js physics); the tank always mirrors the cart |
| `scripts/bake-labels.mjs` | Turns `assets-src/*.png` into wrap-around can labels |
| `public/logo/` | Logo with the background removed (`logo.png`, `claw.svg`) |

## Raat Race (`/race`)

A 3D night street race with police, built with Three.js. Open http://localhost:3210/race.
Three laps, three rivals, traffic, roadblocks and people in the road. Everything is made in code except the Lamborghini Terzo Millennio (`public/race/terzo.glb`), converted from a
downloaded Blender file with `scripts/car/`. That file came without a licence, so check its terms before making this public.

WASD or arrows drive, Space drifts, Shift or N is nitro, C camera, R reset, M mute, Esc pause. Phones get touch buttons.

| Where | What |
|---|---|
| `lib/race/sim.ts`, `track.ts` | Rules and physics, with no graphics in them |
| `lib/race/city.ts`, `models.ts`, `people.ts` | Procedural, instanced city, cars and crowd |
| `lib/race/road.ts`, `sky.ts` | Planar reflections; atmospheric scattering and volumetric clouds |
| `lib/race/post.ts`, `particles.ts` | Volumetric fog, bloom, motion blur, colour grading; GPU particles |
| `lib/race/view.ts` | Camera, graphics levels, automatic resolution |
| `components/race/` | Garage, HUD, results |

    npm run test:race    # checks the rules without a browser
