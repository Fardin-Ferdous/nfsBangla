'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { gearbox, Sound } from '@/lib/race/audio'
import { loadTerzo } from '@/lib/race/models'
import { IDLE, LAPS, Sim, type Input, type Row } from '@/lib/race/sim'
import { pickShout, speak } from '@/lib/race/shouts'
import { at, buildTrack } from '@/lib/race/track'
import { PAINTS, View, type Quality } from '@/lib/race/view'
import css from './race.module.css'

type Screen = 'garage' | 'race' | 'result'
interface Saved { paint: number; quality: Quality; mute: boolean; best: number; lap: number }
interface Result { busted: boolean; place: number; time: number; lap: number; record: boolean; knocked: number; wrecks: number }

const KEY = 'raat-race'
const FRESH: Saved = { paint: 0, quality: 'medium', mute: false, best: 0, lap: 0 }
const load = (): Saved => {
  try { return { ...FRESH, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') } } catch { return FRESH }
}
const clock = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`
const ordinal = (n: number) => ['1st', '2nd', '3rd', '4th'][n - 1]

const KEYS: Record<string, keyof typeof HELD> = {
  KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
  Space: 'drift', KeyN: 'nitro', ShiftLeft: 'nitro', ShiftRight: 'nitro', KeyR: 'reset',
}
const HELD = { up: false, down: false, left: false, right: false, drift: false, nitro: false, reset: false }

const MAP = (() => {
  const T = buildTrack()
  let d = ''
  for (let i = 0; i < T.n; i += 8) d += `${i ? 'L' : 'M'}${-T.x[i].toFixed(0)} ${-T.z[i].toFixed(0)}`
  return { T, d: d + 'Z' }
})()

export default function Race() {
  const host = useRef<HTMLDivElement>(null)
  const hud = useRef<HTMLDivElement>(null)
  const game = useRef<{ view: View; sim: Sim | null; sound: Sound | null; held: typeof HELD; touch: boolean } | null>(null)
  const [ready, setReady] = useState(false)
  const [failed, setFailed] = useState(false)
  const [saved, setSaved] = useState<Saved>(FRESH)
  const [screen, setScreen] = useState<Screen>('garage')
  const [paused, setPaused] = useState(false)
  const [touch, setTouch] = useState(false)
  const [result, setResult] = useState<Result | null>(null)
  const [rows, setRows] = useState<Row[]>([])
  const live = useRef({ screen, paused, saved })
  live.current = { screen, paused, saved }

  const save = useCallback((part: Partial<Saved>) => setSaved((s) => {
    const next = { ...s, ...part }
    try { localStorage.setItem(KEY, JSON.stringify(next)) } catch { /* private window: keep it for this visit */ }
    return next
  }), [])

  useEffect(() => {
    setSaved(load())
    setTouch(matchMedia('(pointer: coarse)').matches)
  }, [])

  // the world is rebuilt only when the graphics level changes
  const [level, setLevel] = useState<Quality | null>(null)
  const [carReady, setCarReady] = useState(false)
  useEffect(() => { loadTerzo().then(() => setCarReady(true), (e) => { console.error(e); setFailed(true) }) }, [])
  useEffect(() => setLevel(load().quality), [])
  useEffect(() => {
    if (!level || !carReady || !host.current) return
    // a canvas keeps its first WebGL context for life, so each level gets its own
    const el = document.createElement('canvas')
    el.className = css.canvas
    host.current.append(el)
    let view: View
    try { view = new View(el, level) } catch (e) {
      console.error(e)
      el.remove()
      setFailed(true)
      return
    }
    const keep = game.current
    const g = (game.current = { view, sim: null as Sim | null, sound: keep?.sound ?? null, held: { ...HELD }, touch: matchMedia('(pointer: coarse)').matches })
    const s = load()
    view.setPlayer(s.paint)
    const calm = matchMedia('(prefers-reduced-motion: reduce)')
    view.calm = calm.matches
    setReady(true)

    let raf = 0, last = performance.now(), ended = 0, tick = 0
    const parts = Object.fromEntries([...hud.current!.querySelectorAll<HTMLElement | SVGElement>('[data-h]')].map((n) => [n.dataset.h!, n]))
    const text = (k: string, v: string) => { if (parts[k].textContent !== v) parts[k].textContent = v }
    let noteUntil = 0
    let shout: { ped: number; left: number } | null = null
    const bubble = parts.shout as HTMLElement
    const note = (v: string, tone = '', time = 1.6) => {
      parts.note.textContent = v
      parts.note.dataset.tone = tone
      parts.note.classList.remove(css.pop)
      void (parts.note as HTMLElement).offsetWidth
      parts.note.classList.add(css.pop)
      noteUntil = performance.now() + time * 1000
    }

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame)
      const dt = Math.max(0.001, (now - last) / 1000)
      // a still picture does not need the graphics chip at full tilt
      const idle = live.current.paused || !document.hasFocus()
      if (idle && dt < 0.2) return
      last = now
      step(dt)
    }
    const step = (dt: number) => {
      const { screen, paused } = live.current, sim = g.sim, h = g.held
      const input: Input = sim ? {
        throttle: h.up || (g.touch && !h.down) ? 1 : 0, brake: h.down ? 1 : 0, steer: +h.right - +h.left, drift: h.drift, nitro: h.nitro, reset: h.reset,
      } : IDLE
      const run = !!sim && screen !== 'garage' && !paused
      if (run) sim.advance(dt, input)
      if (run) g.sound?.update(sim, Math.min(dt, 0.1), sim.phase === 'finished' ? 0.7 : input.throttle)
      g.sound?.level(run && sim.phase !== 'busted')
      view.render(dt, sim, paused)
      if (!sim || !run) return

      for (const e of sim.events) {
        if (e.type === 'count') note(String(e.n), 'count', 1)
        else if (e.type === 'go') note('GO', 'count', 0.9)
        else if (e.type === 'lap' && sim.phase === 'racing') note(e.lap === LAPS - 1 ? `Final lap · ${clock(e.time)}` : `Lap ${e.lap} · ${clock(e.time)}`)
        else if (e.type === 'nearmiss') note('Near miss, nitro up', 'nitro', 1)
        else if (e.type === 'police') note('Police on your tail', 'police', 2)
        else if (e.type === 'heat' && e.heat > 1) note(`Heat ${e.heat}`, 'police', 2)
        else if (e.type === 'roadblock') note('Roadblock ahead: find the gap', 'police', 2.4)
        else if (e.type === 'wrecked') note('Police car wrecked', 'nitro')
        else if (e.type === 'escaped') note('You lost them', 'nitro', 2)
        else if (e.type === 'shout') {
          shout = { ped: e.ped, left: 2.4 }
          text('shout', pickShout(e.hurt))
          if (!live.current.saved.mute) speak(bubble.textContent!)
        } else if (e.type === 'ped') note('You hit someone', 'police')
        else if (e.type === 'finished' || e.type === 'busted') {
          ended = 0
          const s = live.current.saved, done = e.type === 'finished'
          const record = done && (!s.best || sim.finishTime < s.best)
          save({ best: record ? sim.finishTime : s.best, lap: sim.bestLap && (!s.lap || sim.bestLap < s.lap) ? sim.bestLap : s.lap })
          setResult({ busted: !done, place: sim.position, time: sim.finishTime, lap: sim.bestLap, record, knocked: sim.knocked, wrecks: sim.wrecksTotal })
          setRows(sim.standings())
          setScreen('result')
        }
      }
      sim.events.length = 0
      if (shout && (shout.left -= dt) <= 0) shout = null
      bubble.hidden = !shout || screen !== 'race'
      if (shout) {
        // over their head while they are in view, then at the edge they went past
        const w = sim.peds[shout.ped], at = view.place(w.x, w.y + 2.1, w.z)
        const x = at.behind ? (at.x > 0.5 ? 0 : 1) : at.x
        const half = bubble.offsetWidth / 2 + 14, W = el.clientWidth, H = el.clientHeight
        bubble.style.transform = `translate(-50%, -100%) translate(${Math.min(W - half, Math.max(half, x * W))}px, ${Math.min(H * 0.55, Math.max(H * 0.3, at.behind ? H * 0.5 : at.y * H))}px)`
      }
      // rivals still on the road keep arriving on the results sheet
      if (screen === 'result' && (ended += dt) > 0.5) { ended = 0; setRows(sim.standings()) }

      const p = sim.player, { gear, revs } = gearbox(p.speed, sim.spec.top)
      text('speed', String(Math.round(Math.abs(p.speed) * 3.6)))
      text('gear', p.speed < -0.5 ? 'R' : String(gear))
      parts.revs.style.setProperty('--v', revs.toFixed(3))
      parts.nitro.style.setProperty('--v', p.nitro.toFixed(3))
      parts.nitro.dataset.on = String(p.boosting)
      if (tick++ % 6) return
      text('place', String(sim.position))
      text('lap', `${sim.lap}/${LAPS}`)
      text('time', clock(sim.time))
      parts.hitrow.toggleAttribute('hidden', !sim.knocked)
      text('hits', String(sim.knocked))
      parts.heat.toggleAttribute('hidden', !sim.pursuit)
      text('stars', `Heat ${sim.heat}`)
      const bust = sim.bust > 0
      parts.meter.dataset.kind = bust ? 'bust' : sim.evade > 0 ? 'evade' : 'none'
      parts.meter.style.setProperty('--v', String(bust ? sim.bust : sim.evade))
      text('meterText', bust ? 'Getting busted: move!' : sim.evade > 0 ? 'Losing them' : 'Outrun them or wreck them')
      if (p.wrongWay) { text('note', 'Wrong way'); parts.note.dataset.tone = 'police'; noteUntil = performance.now() + 300 }
      if (performance.now() > noteUntil) text('note', '')
      const dot = (n: number, x: number, z: number) => parts['dot' + n].setAttribute('transform', `translate(${-x} ${-z})`)
      dot(0, p.x, p.z)
      sim.npcs.filter((n) => n.kind === 'rival').forEach((n, i) => dot(i + 1, n.x, n.z))
      const cops = sim.npcs.filter((n) => n.kind === 'police' && !n.wreck)
      for (let i = 0; i < 4; i++) cops[i] ? dot(4 + i, cops[i].x, cops[i].z) : dot(4 + i, 9999, 9999)
    }
    raf = requestAnimationFrame(frame)

    const key = (down: boolean) => (e: KeyboardEvent) => {
      if (live.current.screen !== 'race') return
      const k = KEYS[e.code]
      if (k) {
        g.held[k] = down
        if (!live.current.paused) e.preventDefault()
      }
      if (!down || e.repeat) return
      if (e.code === 'Escape' || e.code === 'KeyP') setPaused((v) => !v)
      if (e.code === 'KeyC') view.cam = (view.cam + 1) % 3
      if (e.code === 'KeyM') save({ mute: !live.current.saved.mute })
    }
    const kd = key(true), ku = key(false)
    const away = () => {
      Object.assign(g.held, HELD)
      if (live.current.screen === 'race') setPaused(true)
    }
    const hidden = () => document.hidden && away()
    const size = new ResizeObserver(() => view.resize())
    size.observe(el)
    addEventListener('keydown', kd)
    addEventListener('keyup', ku)
    addEventListener('blur', away)
    document.addEventListener('visibilitychange', hidden)
    if (process.env.NODE_ENV === 'development') Object.assign(window, { race: { g, step } })
    return () => {
      cancelAnimationFrame(raf)
      size.disconnect()
      removeEventListener('keydown', kd)
      removeEventListener('keyup', ku)
      removeEventListener('blur', away)
      document.removeEventListener('visibilitychange', hidden)
      view.dispose()
      el.remove()
    }
  }, [level, carReady, save])

  useEffect(() => () => { game.current?.sound?.dispose() }, [])
  useEffect(() => { if (game.current?.sound) game.current.sound.muted = saved.mute }, [saved.mute, screen])
  useEffect(() => { if (ready && screen === 'garage') game.current?.view.setPlayer(saved.paint) }, [ready, screen, saved.paint])

  const start = () => {
    const g = game.current
    if (!g) return
    if (!g.sound) try { g.sound = new Sound() } catch { /* no audio device */ }
    if (g.sound) { g.sound.muted = saved.mute; g.sound.resume() }
    Object.assign(g.held, HELD)
    g.touch = touch
    g.sim = new Sim()
    g.view.start()
    setResult(null)
    setPaused(false)
    setScreen('race')
    ;(document.activeElement as HTMLElement | null)?.blur()
  }
  const garage = () => {
    if (game.current) { game.current.sim = null; game.current.view.shot = 'garage' }
    setPaused(false)
    setScreen('garage')
  }
  const hold = (k: keyof typeof HELD) => {
    const set = (v: boolean) => (e: React.PointerEvent) => {
      if (v) e.currentTarget.setPointerCapture(e.pointerId)
      if (game.current) game.current.held[k] = v
    }
    return { onPointerDown: set(true), onPointerUp: set(false), onPointerCancel: set(false), onContextMenu: (e: React.MouseEvent) => e.preventDefault() }
  }

  const line = at(MAP.T, 0)

  return (
    <main className={css.root} data-screen={screen}>
      <div ref={host} />
      {failed && <p className={css.fail}>The game could not start. Check your connection and that hardware acceleration is on in the browser settings, then reload.</p>}
      {!ready && !failed && <p className={css.fail} role="status">Building the city…</p>}

      <div ref={hud} className={css.hud} hidden={screen !== 'race'}>
        <div className={css.place}>
          <p className={css.big}><span data-h="place">4</span><small>/4</small></p>
          <dl>
            <div><dt>Lap</dt><dd data-h="lap">1/3</dd></div>
            <div><dt>Time</dt><dd data-h="time">0:00.00</dd></div>
            <div data-h="hitrow" hidden><dt>People hit</dt><dd data-h="hits">0</dd></div>
          </dl>
        </div>
        <div className={css.heat} data-h="heat" hidden>
          <b data-h="stars">Heat 1</b>
          <div className={css.meter} data-h="meter" data-kind="none"><i /></div>
          <span data-h="meterText" />
        </div>
        <p className={css.shout} data-h="shout" lang="bn" hidden />
        <p className={css.note} data-h="note" aria-live="polite" />
        <svg className={css.map} viewBox="-500 -520 1020 890" aria-hidden="true">
          <path d={MAP.d} className={css.road} />
          <path d={MAP.d} className={css.lane} />
          <rect x={-line.x - 7} y={-line.z - 34} width="14" height="68" fill="#fff" />
          {[1, 2, 3].map((i) => <circle key={i} data-h={`dot${i}`} r="19" className={css.rival} />)}
          {[4, 5, 6, 7].map((i) => <circle key={i} data-h={`dot${i}`} r="19" className={css.cop} transform="translate(9999 9999)" />)}
          <circle data-h="dot0" r="26" className={css.you} />
        </svg>
        <div className={css.dash}>
          <div className={css.revs} data-h="revs"><i /></div>
          <p className={css.speed}><span data-h="speed">0</span><small>km/h<b data-h="gear">1</b></small></p>
          <div className={css.nitro} data-h="nitro"><i /><span>Nitro</span></div>
        </div>
        {touch && (
          <div className={css.pads}>
            <div><button {...hold('left')} aria-label="Steer left">◀</button><button {...hold('right')} aria-label="Steer right">▶</button></div>
            <div><button {...hold('down')}>Brake</button><button {...hold('drift')}>Drift</button><button {...hold('nitro')} className={css.hot}>Nitro</button></div>
          </div>
        )}
        <button className={css.pause} onClick={() => setPaused(true)} aria-label="Pause">II</button>
      </div>

      {ready && screen === 'garage' && (
        <section className={css.garage} aria-label="Garage">
          <header>
            <h1>Raat Race</h1>
            <p>Three laps through the wet city. Three rivals. The police turn up on lap one.</p>
          </header>
          <p className={css.car}>Lamborghini<b>Terzo Millennio</b></p>
          <div className={css.paints} role="radiogroup" aria-label="Paint">
            {PAINTS.map((p, i) => (
              <button key={p.name} role="radio" aria-checked={i === saved.paint} aria-label={p.name} title={p.name} style={{ background: p.color }} onClick={() => save({ paint: i })} />
            ))}
          </div>
          <button className={css.go} onClick={start}>Race</button>
          <footer>
            <label>Graphics
              <select value={saved.quality} onChange={(e) => { const quality = e.target.value as Quality; save({ quality }); setReady(false); setTimeout(() => setLevel(quality), 30) }}>
                <option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option>
              </select>
            </label>
            <button onClick={() => save({ mute: !saved.mute })} aria-pressed={saved.mute}>{saved.mute ? 'Sound off' : 'Sound on'}</button>
            {saved.best > 0 && <span>Best race {clock(saved.best)}</span>}
          </footer>
          {!touch && <p className={css.keys}><b>WASD</b> drive <b>Space</b> drift <b>Shift</b> or <b>N</b> nitro <b>C</b> camera <b>R</b> reset <b>Esc</b> pause</p>}
        </section>
      )}

      {paused && screen === 'race' && (
        <section className={css.sheet} role="dialog" aria-label="Paused">
          <h2>Paused</h2>
          <button autoFocus className={css.go} onClick={() => setPaused(false)}>Resume</button>
          <div className={css.row}>
            <button onClick={start}>Restart</button>
            <button onClick={garage}>Garage</button>
            <button onClick={() => save({ mute: !saved.mute })}>{saved.mute ? 'Sound off' : 'Sound on'}</button>
          </div>
        </section>
      )}

      {screen === 'result' && result && (
        <section className={css.sheet} role="dialog" aria-label="Race result" data-busted={result.busted}>
          <h2>{result.busted ? 'Busted' : `${ordinal(result.place)} place`}</h2>
          {result.busted
            ? <p>You stopped with the police beside you. Keep moving, or save some nitro to break out.</p>
            : <ol className={css.board}>
              {rows.map((r) => <li key={r.name} data-you={r.you}><span>{r.name}</span><span>{r.time ? clock(r.time) : 'still racing'}</span></li>)}
            </ol>}
          <p className={css.facts}>
            {result.record && <b>New best time</b>}
            {result.lap > 0 && <span>Best lap {clock(result.lap)}</span>}
            <span>Police wrecked {result.wrecks}</span>
            <span>People hit {result.knocked}</span>
          </p>
          <button autoFocus className={css.go} onClick={start}>Race again</button>
          <div className={css.row}><button onClick={garage}>Garage</button></div>
        </section>
      )}
    </main>
  )
}
