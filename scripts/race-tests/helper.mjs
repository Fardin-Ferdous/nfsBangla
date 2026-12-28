// Shared by the race tests. Each test file runs in its own process, so they run side by side.
import { registerHooks } from 'node:module'
import test from 'node:test'
import assert from 'node:assert/strict'

// the app imports without extensions; let Node find the .ts files
registerHooks({
  resolve: (id, ctx, next) => next(id.startsWith('./') && !/\.\w+$/.test(id) ? id + '.ts' : id, ctx),
})
const { buildTrack, HALF, at, gap } = await import('../../lib/race/track.ts')
const { Sim, CAR, IDLE, LAPS, EDGE } = await import('../../lib/race/sim.ts')

const T = buildTrack()
const DT = 1 / 60
const start = (seed = 7) => {
  const s = new Sim(CAR, seed, T)
  while (s.phase === 'countdown') s.advance(DT, IDLE)
  return s
}
const alone = (s) => { s.npcs = []; s.peds = []; s.policeWait = Infinity; return s }
const run = (s, seconds, input) => {
  for (let t = 0; t < seconds; t += DT) s.advance(DT, typeof input === 'function' ? input(s) : input)
}

export function autopilot(seeds) {
  test(`autopilot finishes the race, seeds ${seeds}`, () => {
    for (const seed of seeds) {
      const s = start(seed)
      const log = {}
      let maxHeat = 0
      for (let t = 0; t < 400 && s.phase === 'racing'; t += DT) {
        s.advance(DT, s.autopilot())
        maxHeat = Math.max(maxHeat, s.heat)
        for (const e of s.events.splice(0)) log[e.type] = (log[e.type] ?? 0) + 1
      }
      console.log('seed', seed, s.phase, s.time.toFixed(1), 'pos', s.position, 'heat', maxHeat, JSON.stringify(log))
      assert.ok(['finished', 'busted'].includes(s.phase))
      if (s.phase === 'finished') {
        assert.equal(log.lap, LAPS)
        run(s, 60, IDLE)
        assert.ok(s.standings().every((r) => r.time > 0), 'everyone gets a time')
      }
    }
  })
}

export { buildTrack, HALF, at, gap, Sim, CAR, IDLE, LAPS, EDGE, T, DT, start, alone, run, assert, test }
