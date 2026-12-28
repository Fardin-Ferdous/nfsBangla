import type { Sim } from './sim'

/** Every sound is synthesised, so there is nothing to download or license. */
export class Sound {
  private ctx = new AudioContext()
  private master: GainNode
  private noise: AudioBuffer
  private engine: { a: OscillatorNode; b: OscillatorNode; sub: OscillatorNode; filter: BiquadFilterNode; gain: GainNode }
  private tyre: GainNode
  private wind: GainNode
  private jet: GainNode
  private siren: { osc: OscillatorNode; gain: GainNode }
  private gear = 1
  private shift = 0
  muted = false

  constructor() {
    const c = this.ctx
    this.master = c.createGain()
    this.master.gain.value = 0
    const squash = c.createDynamicsCompressor()
    this.master.connect(squash).connect(c.destination)
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate)
    const d = this.noise.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1

    const osc = (type: OscillatorType, to: AudioNode, level: number) => {
      const o = c.createOscillator(), g = c.createGain()
      o.type = type
      g.gain.value = level
      o.connect(g).connect(to)
      o.start()
      return o
    }
    const filter = c.createBiquadFilter(), gain = c.createGain()
    filter.type = 'lowpass'
    filter.Q.value = 3
    gain.gain.value = 0
    filter.connect(gain).connect(this.master)
    this.engine = { a: osc('sawtooth', filter, 0.5), b: osc('sawtooth', filter, 0.35), sub: osc('square', filter, 0.3), filter, gain }

    this.tyre = this.hiss(1500, 5)
    this.wind = this.hiss(420, 0.6)
    this.jet = this.hiss(2600, 0.7)

    const s = c.createGain()
    s.gain.value = 0
    s.connect(this.master)
    const wail = osc('triangle', s, 0.6), lfo = c.createOscillator(), depth = c.createGain()
    wail.frequency.value = 950
    lfo.type = 'sine'
    lfo.frequency.value = 0.42
    depth.gain.value = 330
    lfo.connect(depth).connect(wail.frequency)
    lfo.start()
    this.siren = { osc: wail, gain: s }
  }

  private hiss(freq: number, q: number) {
    const src = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain()
    src.buffer = this.noise
    src.loop = true
    f.type = 'bandpass'
    f.frequency.value = freq
    f.Q.value = q
    g.gain.value = 0
    src.connect(f).connect(g).connect(this.master)
    src.start()
    return g
  }

  private set(p: AudioParam, v: number, t = 0.06) {
    p.setTargetAtTime(v, this.ctx.currentTime, t)
  }

  resume() { void this.ctx.resume() }

  /** Quiet when paused, muted or back in the garage. */
  level(on: boolean) { this.set(this.master.gain, on && !this.muted ? 0.55 : 0, 0.08) }

  private burst(freq: number, level: number, time: number, type: BiquadFilterType = 'lowpass') {
    const c = this.ctx, src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain()
    src.buffer = this.noise
    f.type = type
    f.frequency.value = freq
    g.gain.setValueAtTime(level, c.currentTime)
    g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + time)
    src.connect(f).connect(g).connect(this.master)
    src.start(0, Math.random())
    src.stop(c.currentTime + time)
  }

  private beep(freq: number, time: number, level = 0.3) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain()
    o.type = 'square'
    o.frequency.value = freq
    g.gain.setValueAtTime(level * 0.5, c.currentTime)
    g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + time)
    o.connect(g).connect(this.master)
    o.start()
    o.stop(c.currentTime + time)
  }

  update(sim: Sim, dt: number, throttle: number) {
    const p = sim.player, { gear, revs } = gearbox(p.speed, sim.spec.top)
    if (gear > this.gear && p.speed > 5) {
      this.shift = 0.12
      this.burst(900, 0.12, 0.09, 'bandpass')
    }
    this.gear = gear
    this.shift = Math.max(0, this.shift - dt)
    const idle = sim.phase === 'countdown' ? throttle * 0.75 : 0
    const hz = 42 + Math.max(revs, idle) * 128 + (p.boosting ? 12 : 0)
    const e = this.engine
    this.set(e.a.frequency, hz, 0.03)
    this.set(e.b.frequency, hz * 1.503, 0.03)
    this.set(e.sub.frequency, hz * 0.5, 0.03)
    this.set(e.filter.frequency, 260 + Math.max(revs, idle) * 1500 + throttle * 900)
    this.set(e.gain.gain, this.shift ? 0.04 : 0.1 + throttle * 0.12)
    this.set(this.tyre.gain, p.drifting ? Math.min(0.5, Math.abs(p.slip) * 0.035) : p.braking && p.speed > 15 ? 0.1 : 0)
    this.set(this.wind.gain, Math.min(0.4, (p.speed / 90) ** 2 * 0.4))
    this.set(this.jet.gain, p.boosting ? 0.32 : 0)
    const d = sim.pursuit ? sim.policeDistance() : Infinity
    this.set(this.siren.gain.gain, d === Infinity ? 0 : 0.2 / (1 + (d / 26) ** 2) + 0.012, 0.2)

    for (const ev of sim.events) {
      if (ev.type === 'count') this.beep(440, 0.25)
      else if (ev.type === 'go') this.beep(880, 0.6)
      else if (ev.type === 'lap') this.beep(1180, 0.3, 0.2)
      else if (ev.type === 'nearmiss') this.burst(1800, 0.3, 0.3, 'bandpass')
      else if (ev.type === 'wall' || ev.type === 'hit') this.burst(700 + ev.power * 70, Math.min(0.9, ev.power * 0.07), 0.35)
      else if (ev.type === 'wrecked') this.burst(500, 1, 1.1)
      else if (ev.type === 'ped') this.burst(260, 0.8, 0.22)
      else if (ev.type === 'police' || ev.type === 'heat') { this.beep(620, 0.12, 0.2); this.burst(2400, 0.2, 0.35, 'bandpass') }
    }
  }

  dispose() { void this.ctx.close() }
}

export function gearbox(speed: number, top: number) {
  const u = Math.max(0, speed) / (top * 1.02), edges = [0, 0.16, 0.31, 0.48, 0.66, 0.84, 1.3]
  let gear = 1
  while (gear < 6 && u > edges[gear]) gear++
  const from = edges[gear - 1], to = gear === 6 ? 1.06 : edges[gear]
  return { gear, revs: Math.min(1, (gear === 1 ? 0.1 : 0.42) + ((u - from) / (to - from)) * (gear === 1 ? 0.9 : 0.58)) }
}
