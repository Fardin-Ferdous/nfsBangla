/** Shared, mutable, never triggers React. The frame loop writes it, the 3D stage and the backdrop read it. */
export const rig = {
  y: 0, vw: 1, vh: 1, vel: 0, px: 0, py: 0, mobile: false, still: false,
  hero: 1, back: 0, taste: 0, tasteP: 0, cold: 0, coldP: 0, land: 0,
  holding: false, charge: 0, burstAt: -99,
  pose: { x: 0, y: 0, s: 0.7, rx: 0, ry: 0, rz: 0 },
}
export type Pose = typeof rig.pose

export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x))
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
export const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t) }
export const damp = (a: number, b: number, k: number, dt: number) => lerp(a, b, 1 - Math.exp(-k * dt))
export const mixPose = (a: Pose, b: Pose, t: number): Pose => ({
  x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), s: lerp(a.s, b.s, t),
  rx: lerp(a.rx, b.rx, t), ry: lerp(a.ry, b.ry, t), rz: lerp(a.rz, b.rz, t),
})
