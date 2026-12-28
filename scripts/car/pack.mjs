// Triangles from export.py -> a small GLB: welded, simplified, smooth-shaded, compactly stored.
import { readFileSync, writeFileSync } from 'node:fs'
import * as THREE from 'three'
import { MeshoptSimplifier as S } from 'three/addons/libs/meshopt_simplifier.module.js'
import { mergeVertices, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js'

await S.ready
const { parts, hubs } = JSON.parse(readFileSync(process.argv[2], 'utf8'))
// share of triangles to aim for, and the largest shift allowed as a share of the part's size
const KEEP = { paint: [0.75, 0.0012], trim: [0.42, 0.004], glass: [0.7, 0.002], wheel_in: [0.05, 0.05], wheelF: [0.5, 0.008], wheelR: [0.5, 0.008], glowF: [0.4, 0.01], glowR: [0.4, 0.01], neon: [0.6, 0.004] }

const chunks = [], json = { asset: { version: '2.0' }, extensionsUsed: ['KHR_mesh_quantization'], extensionsRequired: ['KHR_mesh_quantization'], scene: 0, scenes: [{ nodes: [], extras: { hubs } }], nodes: [], meshes: [], accessors: [], bufferViews: [], buffers: [] }
let size = 0
const add = (array, itemSize, stride, extra, target) => {
  const bytes = Buffer.from(array.buffer, array.byteOffset, array.byteLength), pad = Buffer.alloc((4 - (bytes.length % 4)) % 4)
  json.bufferViews.push({ buffer: 0, byteOffset: size, byteLength: bytes.length, ...(stride && { byteStride: stride }), target })
  chunks.push(bytes, pad)
  size += bytes.length + pad.length
  json.accessors.push({ bufferView: json.bufferViews.length - 1, type: ['SCALAR', '', 'VEC3', 'VEC4'][itemSize - 1], ...extra })
  return json.accessors.length - 1
}

const merged = {}
for (const [key, byColor] of Object.entries(parts)) for (const [color, soup] of Object.entries(byColor)) {
  let g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(soup, 3))
  g = mergeVertices(g, 1e-4)
  const [ratio, error] = KEEP[key] ?? [1, 0.001]
  const index = new Uint32Array(g.index.array), pos = g.attributes.position.array
  const [out] = index.length > 300 ? S.simplify(index, pos, 3, Math.floor((index.length / 3) * ratio) * 3, error, ['LockBorder']) : [index]
  g.setIndex([...out])
  // keep only real triangles; slivers give broken normals
  const flat = toCreasedNormals(g, key === 'paint' || key === 'glass' ? 0.62 : 0.7), p = flat.attributes.position, n = flat.attributes.normal
  const m = (merged[key === 'wheel_in' ? 'trim' : key] ??= { pos: [], normal: [], color: [] })
  const c = color.split(',').map(Number)
  const [a, b, d] = [0, 1, 2].map(() => new THREE.Vector3())
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); d.fromBufferAttribute(p, i + 2)
    if (b.sub(a).cross(d.sub(a)).length() < 1e-8) continue
    for (let k = i; k < i + 3; k++) {
      m.pos.push(p.getX(k), p.getY(k), p.getZ(k))
      m.normal.push(n.getX(k) || 0, n.getY(k) || 0, n.getZ(k) || 0)
      m.color.push(...c)
    }
  }
}
const report = {}
for (const [key, m] of Object.entries(merged)) {
  const hub = /[FR]$/.test(key) && hubs[key.at(-1)]
  let g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(m.pos, 3))
  if (hub) g.translate(-hub.x, -hub.y, -hub.z)
  g.setAttribute('normal', new THREE.Float32BufferAttribute(m.normal, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(m.color, 3))
  g = mergeVertices(g, 1e-4)
  g.computeBoundingBox()
  const count = g.attributes.position.count, box = g.boundingBox
  const normal = new Int8Array(count * 4), color = new Float32Array(g.attributes.color.array)
  for (let i = 0; i < count; i++) for (let k = 0; k < 3; k++) normal[i * 4 + k] = Math.round(g.attributes.normal.array[i * 3 + k] * 127)
  const attributes = {
    POSITION: add(new Float32Array(g.attributes.position.array), 3, 0, { componentType: 5126, count, min: box.min.toArray(), max: box.max.toArray() }, 34962),
    NORMAL: add(normal, 3, 4, { componentType: 5120, normalized: true, count }, 34962),
    // lamps are brighter than 1, so colours stay floats there; elsewhere two bytes are plenty
    COLOR_0: Math.max(...m.color.slice(0, 3)) > 1
      ? add(color, 3, 0, { componentType: 5126, count }, 34962)
      : add(Uint16Array.from({ length: count * 4 }, (_, i) => (i % 4 === 3 ? 0 : color[(i >> 2) * 3 + (i % 4)] * 65535)), 3, 8, { componentType: 5123, normalized: true, count }, 34962),
  }
  const index = new Uint32Array(g.index.array)
  json.meshes.push({ name: key, primitives: [{ attributes, indices: add(index, 1, 0, { componentType: 5125, count: index.length }, 34963) }] })
  json.nodes.push({ name: key, mesh: json.meshes.length - 1 })
  json.scenes[0].nodes.push(json.nodes.length - 1)
  report[key] = { triangles: index.length / 3, box: [...box.min.toArray(), ...box.max.toArray()].map((v) => +v.toFixed(2)) }
}
json.buffers.push({ byteLength: size })
let head = Buffer.from(JSON.stringify(json))
head = Buffer.concat([head, Buffer.alloc((4 - (head.length % 4)) % 4, 0x20)])
const u32 = (...v) => Buffer.from(Uint32Array.from(v).buffer)
writeFileSync(process.argv[3], Buffer.concat([u32(0x46546c67, 2, 12 + 8 + head.length + 8 + size), u32(head.length, 0x4e4f534a), head, u32(size, 0x004e4942), ...chunks]))
console.table(report)
