import * as THREE from 'three'
import type { Ped } from './sim'

const CLOTHES = [0xb8452f, 0x2f6f5e, 0xd9b24a, 0x3a4f86, 0xd8d2c2, 0x7d3a5a, 0x4a7f9c, 0x8a8f55].map((c) => new THREE.Color(c))
const LEGS = [0x23262b, 0x3b3f4a, 0x5a4a3a, 0x6b6f63].map((c) => new THREE.Color(c))
const SKIN = [0x8a5a3c, 0x6f452c, 0xa06d48].map((c) => new THREE.Color(c))
/** x, joint height, length, thickness, swing */
const LIMBS = [
  [0, 0.82, 0.62, 0.19, 0], // torso, grows up
  [-0.09, 0.84, -0.8, 0.075, 0.6], [0.09, 0.84, -0.8, 0.075, -0.6],
  [-0.24, 1.38, -0.58, 0.05, -0.5], [0.24, 1.38, -0.58, 0.05, 0.5],
] as const

/** The whole crowd in three draw calls. */
export class People {
  group = new THREE.Group()
  private limbs: THREE.InstancedMesh
  private heads: THREE.InstancedMesh
  private umbrellas: THREE.InstancedMesh
  private base = new THREE.Matrix4()
  private m = new THREE.Matrix4()
  private t = new THREE.Matrix4()

  constructor(count: number) {
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.8, envMapIntensity: 0.9 })
    // unit limb: hangs from its joint at the origin up to y = 1
    this.limbs = new THREE.InstancedMesh(new THREE.CapsuleGeometry(1, 1, 3, 8).scale(1, 1 / 3, 1).translate(0, 0.5, 0), mat, count * LIMBS.length)
    this.heads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.125, 12, 10).scale(0.9, 1.15, 1), mat, count)
    this.umbrellas = new THREE.InstancedMesh(new THREE.SphereGeometry(0.62, 10, 4, 0, Math.PI * 2, 0, 1.15), new THREE.MeshStandardMaterial({ roughness: 0.35, side: THREE.DoubleSide }), count)
    for (const i of [this.limbs, this.heads, this.umbrellas]) {
      i.frustumCulled = false
      this.group.add(i)
    }
  }

  update(peds: Ped[]) {
    const { base, m, t } = this
    peds.forEach((p, i) => {
      const size = 0.92 + p.look * 0.14, fly = p.state === 'fly'
      // tumble about the hips; someone lying down rests a little above the ground
      const lift = p.state === 'walk' ? 0 : 0.2
      base.makeTranslation(p.x, p.y + lift, p.z)
      base.multiply(m.makeRotationY(p.heading))
      if (p.state !== 'walk') {
        const upright = Math.abs(Math.cos(p.tumble)) * 0.8
        base.multiply(m.makeTranslation(0, upright, 0)).multiply(m.makeRotationX(p.tumble)).multiply(m.makeTranslation(0, -0.9, 0))
      }
      base.multiply(m.makeScale(size, size, size))
      const pick = (list: THREE.Color[], k: number) => list[Math.floor(p.look * k) % list.length]
      LIMBS.forEach(([x, y, len, r, swing], j) => {
        const a = fly ? Math.sin(p.tumble * 1.7 + j * 2) * 1.5 : p.state === 'down' ? Math.sin(p.look * 40 + j * 2.3) * 0.7 : Math.sin(p.gait) * swing
        const side = p.state === 'walk' || !j ? 0 : Math.sin(p.look * 60 + j) * 0.7
        m.copy(base).multiply(t.makeTranslation(x, y, 0)).multiply(t.makeRotationZ(side)).multiply(t.makeRotationX(j ? a : 0)).multiply(t.makeScale(r, len, j ? r : r * 0.62))
        this.limbs.setMatrixAt(i * LIMBS.length + j, m)
        this.limbs.setColorAt(i * LIMBS.length + j, j === 1 || j === 2 ? pick(LEGS, 53) : pick(CLOTHES, 97))
      })
      this.heads.setMatrixAt(i, m.copy(base).multiply(t.makeTranslation(0, 1.6, 0.01)))
      this.heads.setColorAt(i, pick(SKIN, 31))
      const u = p.state === 'walk' && p.look * 10 % 1 < 0.4 ? 1 : 0
      this.umbrellas.setMatrixAt(i, m.copy(base).multiply(t.makeTranslation(0.1, 1.42, 0.12)).multiply(t.makeScale(u, u, u)))
      this.umbrellas.setColorAt(i, pick(CLOTHES, 41))
    })
    for (const i of [this.limbs, this.heads, this.umbrellas]) {
      i.instanceMatrix.needsUpdate = true
      if (i.instanceColor) i.instanceColor.needsUpdate = true
    }
  }
}
