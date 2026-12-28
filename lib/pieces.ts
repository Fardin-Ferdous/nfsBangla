import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { PieceKind } from './drinks'

const paint = (size: number, draw: (c: CanvasRenderingContext2D, s: number) => void) => {
  const cv = document.createElement('canvas'); cv.width = cv.height = size
  draw(cv.getContext('2d')!, size)
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4
  return t
}
const tint = (g: THREE.BufferGeometry, hex: string) => {
  const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3)
  g.setAttribute('color', new THREE.BufferAttribute(a, 3))
  return g
}

function citrus(rind: string, flesh: string, pale: string) {
  const face = paint(256, (c, s) => {
    const r = s / 2
    c.fillStyle = rind; c.fillRect(0, 0, s, s)
    c.translate(r, r)
    c.fillStyle = pale; c.beginPath(); c.arc(0, 0, r * 0.93, 0, 7); c.fill()
    for (let i = 0; i < 9; i++) {
      c.save(); c.rotate((i / 9) * Math.PI * 2)
      const g = c.createRadialGradient(0, 0, 4, 0, 0, r * 0.84); g.addColorStop(0, pale); g.addColorStop(0.35, flesh); g.addColorStop(1, flesh)
      c.fillStyle = g; c.beginPath(); c.moveTo(r * 0.07, 0); c.arc(0, 0, r * 0.82, -0.29, 0.29); c.closePath(); c.fill()
      c.strokeStyle = 'rgba(255,255,255,.35)'; c.lineWidth = 2
      for (let k = -2; k <= 2; k++) { c.beginPath(); c.moveTo(r * 0.3, k * 4); c.lineTo(r * 0.76, k * 17); c.stroke() }
      c.restore()
    }
  })
  const cap = new THREE.MeshPhysicalMaterial({ map: face, roughness: 0.3, clearcoat: 0.6 })
  const side = new THREE.MeshStandardMaterial({ color: rind, roughness: 0.5 })
  return { geometry: new THREE.CylinderGeometry(1, 1, 0.26, 40), material: [side, cap, cap] as THREE.Material[] }
}

export function makePiece(kind: PieceKind): { geometry: THREE.BufferGeometry; material: THREE.Material | THREE.Material[] } {
  switch (kind) {
    case 'lime': return citrus('#3f9a12', '#a6dc3c', '#eaf7c4')
    case 'lemon': return citrus('#f2c70d', '#ffe75a', '#fff9d9')
    case 'orange': return citrus('#f47a07', '#ffa62b', '#ffe7bd')
    case 'ice': {
      const g = new RoundedBoxGeometry(1.5, 1.5, 1.5, 3, 0.22)
      const p = g.attributes.position
      for (let i = 0; i < p.count; i++) { const k = 1 + 0.06 * Math.sin(p.getX(i) * 4 + p.getY(i) * 3) * Math.cos(p.getZ(i) * 5); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k) }
      g.computeVertexNormals()
      return { geometry: g, material: new THREE.MeshPhysicalMaterial({ color: '#dff3ff', roughness: 0.06, transparent: true, opacity: 0.46, clearcoat: 1, envMapIntensity: 1.6, depthWrite: false }) }
    }
    case 'leaf': {
      const s = new THREE.Shape(); s.moveTo(0, -1.3); s.quadraticCurveTo(0.95, -0.2, 0, 1.4); s.quadraticCurveTo(-0.95, -0.2, 0, -1.3)
      const g = new THREE.ShapeGeometry(s, 16), p = g.attributes.position
      for (let i = 0; i < p.count; i++) p.setZ(i, Math.abs(p.getX(i)) * 0.45 - p.getY(i) ** 2 * 0.16)
      g.computeVertexNormals()
      return { geometry: g, material: new THREE.MeshStandardMaterial({ color: '#4ba61d', roughness: 0.45, side: THREE.DoubleSide }) }
    }
    case 'bean': {
      const g = new THREE.SphereGeometry(1, 40, 28), p = g.attributes.position
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
        const groove = z > 0 ? Math.exp(-(((x - Math.sin(y * 2.4) * 0.1) / 0.1) ** 2)) * 0.34 : 0
        p.setXYZ(i, x * 0.72, y, (z > 0 ? z * 0.42 : z * 0.62) - groove)
      }
      g.computeVertexNormals()
      return { geometry: g, material: new THREE.MeshPhysicalMaterial({ color: '#4a2412', roughness: 0.36, clearcoat: 0.4 }) }
    }
    case 'choc': {
      const parts = [new RoundedBoxGeometry(2, 2, 0.4, 2, 0.06)]
      for (const x of [-0.5, 0.5]) for (const y of [-0.5, 0.5]) { const b = new RoundedBoxGeometry(0.86, 0.86, 0.3, 2, 0.1); b.translate(x, y, 0.27); parts.push(b) }
      return { geometry: mergeGeometries(parts)!, material: new THREE.MeshPhysicalMaterial({ color: '#4b2413', roughness: 0.34, clearcoat: 0.35 }) }
    }
    case 'pistachio': {
      const nut = new THREE.SphereGeometry(0.72, 24, 18); nut.scale(0.8, 1.2, 0.72)
      const half = (s: number) => { const h = new THREE.SphereGeometry(0.86, 24, 14, 0, Math.PI); h.scale(0.86, 1.22, 0.8); h.rotateY(s > 0 ? 0.42 : Math.PI - 0.42); h.translate(s * 0.1, 0, 0); return h }
      return { geometry: mergeGeometries([tint(nut, '#9cc53b'), tint(half(1), '#dcc08c'), tint(half(-1), '#dcc08c')])!, material: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, side: THREE.DoubleSide }) }
    }
    case 'mango': {
      const g = new RoundedBoxGeometry(1.35, 1.35, 1.35, 4, 0.26)
      return { geometry: g, material: new THREE.MeshPhysicalMaterial({ color: '#ff9a00', roughness: 0.34, clearcoat: 0.8, emissive: '#c25a00', emissiveIntensity: 0.18 }) }
    }
    case 'pod': {
      const c = new THREE.CatmullRomCurve3([new THREE.Vector3(-0.25, -2.1, 0), new THREE.Vector3(0.12, -0.8, 0.1), new THREE.Vector3(0.1, 0.8, 0), new THREE.Vector3(-0.35, 2.1, -0.1)])
      return { geometry: new THREE.TubeGeometry(c, 32, 0.12, 8), material: new THREE.MeshPhysicalMaterial({ color: '#2b160c', roughness: 0.42, clearcoat: 0.5 }) }
    }
    case 'shard': {
      // a small torn claw mark
      const s = new THREE.Shape(); s.moveTo(-0.35, 1.3); s.lineTo(0.3, 1.45); s.lineTo(0.22, 0.6); s.lineTo(0.34, 0.2); s.lineTo(0.12, -0.5); s.lineTo(0.16, -0.9); s.lineTo(-0.1, -1.7); s.lineTo(-0.12, -0.7); s.lineTo(-0.28, -0.2); s.lineTo(-0.14, 0.5); s.closePath()
      const g = new THREE.ExtrudeGeometry(s, { depth: 0.14, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 2 })
      g.translate(0, 0, -0.07)
      return { geometry: g, material: new THREE.MeshPhysicalMaterial({ color: '#141a10', roughness: 0.3, clearcoat: 0.8, metalness: 0.2 }) }
    }
  }
}
