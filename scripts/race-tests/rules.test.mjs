import { HALF, at, gap, IDLE, EDGE, T, DT, start, alone, run, assert, test } from './helper.mjs'

test('the road keeps clear of itself and has no impossible corner', () => {
  let near = Infinity, tight = Infinity
  for (let i = 0; i < T.n; i++) {
    tight = Math.min(tight, 1 / Math.abs(T.k[i]))
    for (let j = 0; j < T.n; j += 3) {
      if (Math.abs(gap(T, i * T.step, j * T.step)) > 200) near = Math.min(near, Math.hypot(T.x[i] - T.x[j], T.z[i] - T.z[j]))
    }
  }
  console.log({ length: Math.round(T.length), tightest: Math.round(tight), nearest: Math.round(near) })
  assert.ok(near > 70)
  assert.ok(tight > HALF * 3)
})

test('reversing over the line does not count a lap', () => {
  const s = alone(start())
  run(s, 25, { ...IDLE, brake: 1 })
  run(s, 14, (s) => s.autopilot())
  assert.equal(s.lap, 1)
  assert.ok(s.player.total < T.length)
})

test('random driving and long frames never break the car', () => {
  const s = start(11)
  let seed = 5
  const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  let input = IDLE
  for (let i = 0; i < 9000; i++) {
    if (i % 20 === 0) input = { throttle: +(r() > 0.2), brake: +(r() > 0.85), steer: r() * 2 - 1, drift: r() > 0.6, nitro: r() > 0.5, reset: r() > 0.97 }
    if (s.phase !== 'racing') s.phase = 'racing'
    s.advance(r() > 0.98 ? 3 : DT, input)
    for (const c of [s.player, ...s.npcs]) {
      assert.ok(Number.isFinite(c.x + c.z + c.heading + c.total))
      assert.ok(Math.abs(c.lat) <= EDGE + 0.6, `on the road: ${c.lat}`)
    }
    const p = at(T, s.player.total, s.player.lat)
    assert.ok(Math.hypot(p.x - s.player.x, p.z - s.player.z) < 1.5)
  }
})

test('drifting fills nitro; nitro drains and is faster', () => {
  const s = alone(start())
  run(s, 6, (s) => s.autopilot())
  s.player.nitro = 0
  run(s, 1.2, { ...IDLE, throttle: 1, steer: 1, drift: true })
  assert.ok(s.player.nitro > 0.08, `filled to ${s.player.nitro}`)
  const plain = alone(start()), boost = alone(start())
  run(plain, 4, (s) => s.autopilot())
  boost.player.nitro = 1
  run(boost, 4, (s) => ({ ...s.autopilot(), nitro: true, throttle: 1, brake: 0 }))
  assert.ok(boost.player.speed > plain.player.speed + 5)
  assert.ok(boost.player.nitro < 0.05)
})

test('stopping near police is a bust, driving on is not', () => {
  const s = start()
  run(s, 5, (s) => s.autopilot())
  s.startPursuit()
  run(s, 1.5, (s) => s.autopilot())
  assert.equal(s.bust, 0)
  run(s, 25, (s) => ({ ...IDLE, brake: s.player.speed > 0.5 ? 1 : 0 }))
  assert.equal(s.phase, 'busted')
})

test('losing the police ends the pursuit, and they come back', () => {
  const s = start()
  s.startPursuit()
  run(s, 8, (s) => {
    for (const n of s.npcs) if (n.kind === 'police') n.total = s.player.total - 400
    return s.autopilot()
  })
  assert.equal(s.pursuit, false)
  assert.equal(s.heat, 0)
  run(s, 25, (s) => s.autopilot())
  assert.equal(s.pursuit, true)
})

test('roadblocks start at heat 2 and leave a gap', () => {
  let seen = 0
  for (let seed = 1; seed < 9; seed++) {
    const s = start(seed)
    s.startPursuit()
    for (let t = 0; t < 110 && s.phase === 'racing'; t += DT) {
      s.advance(DT, s.autopilot())
      if (s.events.splice(0).some((e) => e.type === 'roadblock')) {
        seen++
        assert.ok(s.heat >= 2)
        const cars = s.npcs.filter((n) => n.kind === 'block')
        for (const c of cars) if (Math.abs(gap(T, c.total, s.blockGap.total)) < 5) assert.ok(Math.abs(c.lat - s.blockGap.lat) - 2.3 > 1.4)
      }
    }
  }
  console.log({ roadblocks: seen })
  assert.ok(seen > 0)
})

test('hitting someone knocks them down, counts once and calls the police', () => {
  const s = alone(start())
  s.policeWait = 100
  const other = start()
  const w = other.peds.find((p) => Math.abs(p.home) < HALF)
  run(s, 3, (s) => s.autopilot())
  Object.assign(w, { total: s.player.total + 12, lat: s.player.lat, latV: 0, v: 0, nerve: 1 })
  s.peds = [w]
  run(s, 1, { ...IDLE, throttle: 1 })
  assert.equal(s.knocked, 1)
  assert.notEqual(w.state, 'walk')
  run(s, 2, (s) => s.autopilot())
  assert.equal(s.knocked, 1)
  assert.equal(s.pursuit, true)
})

test('people shout now and then, never on top of each other', () => {
  const s = start(5)
  const times = []
  for (let t = 0; t < 60; t += DT) {
    s.advance(DT, s.autopilot())
    for (const e of s.events.splice(0)) if (e.type === 'shout') { times.push(s.time); assert.ok(s.peds[e.ped]) }
  }
  console.log({ shoutsPerMinute: times.length })
  assert.ok(times.length >= 5 && times.length <= 15)
  times.reduce((a, b) => { assert.ok(b - a > 3.9); return b })
})

test('nitro works on its own, without the throttle', () => {
  const s = alone(start())
  run(s, 3, { ...IDLE, throttle: 1 })
  const before = s.player.speed
  run(s, 0.8, { ...IDLE, nitro: true })
  assert.ok(s.player.speed > before + 5)
})

test('people on the pavement are never hit', () => {
  const s = start(3)
  for (let t = 0; t < 60; t += DT) {
    s.advance(DT, s.autopilot())
    for (const w of s.peds) if (Math.abs(w.home) > HALF) assert.equal(w.state, 'walk')
  }
})
