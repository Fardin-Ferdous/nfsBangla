import * as THREE from 'three'
import { MeshSurfaceSampler } from 'three/addons/math/MeshSurfaceSampler.js'
import { NOISE } from './road'

/** What makes the player's car special: live reflections, flake paint, rain on the bodywork. */

/** The street, sky and clouds as seen from the car, refreshed one cube face per frame. */
export class LiveReflection {
  target: THREE.WebGLCubeRenderTarget
  private cube: THREE.CubeCamera
  private face = 0

  constructor(size: number) {
    this.target = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter })
    this.cube = new THREE.CubeCamera(0.5, 1200, this.target)
  }

  update(renderer: THREE.WebGLRenderer, scene: THREE.Scene, car: THREE.Object3D, all = false) {
    car.visible = false
    this.cube.position.copy(car.position).setY(0.9)
    this.cube.updateMatrixWorld()
    if (all) this.cube.update(renderer, scene)
    else {
      renderer.setRenderTarget(this.target, this.face)
      renderer.render(scene, this.cube.children[this.face] as THREE.PerspectiveCamera)
      renderer.setRenderTarget(null)
      this.face = (this.face + 1) % 6
    }
    car.visible = true
  }
}

/** Metal flakes, wet streaks and, when there is a live cube map, the real street in the lacquer. */
export function richPaint(m: THREE.MeshPhysicalMaterial, live: THREE.Texture | null) {
  m.defines = { ...m.defines, ...(live ? { LIVE: 1 } : {}) }
  // the live street does the reflecting, so the painted-on studio lights step back and the colour shows
  m.envMapIntensity = live ? 0.55 : 1
  m.metalness = 0.35
  m.customProgramCacheKey = () => `rich${!!live}`
  m.onBeforeCompile = (s) => {
    s.uniforms.live = { value: live }
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vObj;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position;')
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vObj; uniform samplerCube live;\n${NOISE}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        float wet = noise3(vObj * vec3(26., 5., 9.)); roughnessFactor = mix(roughnessFactor, .14, smoothstep(.5, .8, wet));`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        vec3 smoothN = normal; float fine = clamp(1.6 - length(vViewPosition) * .14, 0., 1.);
        vec3 cell = floor(vObj * 260.);
        normal = normalize(normal + (vec3(hash13(cell), hash13(cell + 7.), hash13(cell + 13.)) - .5) * .13 * fine);`)
      .replace('#include <opaque_fragment>', `
        #ifdef LIVE
          vec3 toEye = normalize(vViewPosition);
          vec3 bounce = inverseTransformDirection(reflect(-toEye, smoothN), viewMatrix);
          float rim = pow(1. - saturate(dot(toEye, smoothN)), 4.);
          outgoingLight += min(textureLod(live, bounce, 1. + 2. * (1. - wet)).rgb, vec3(3.)) * (.035 + .5 * rim);
        #endif
        #include <opaque_fragment>`)
  }
}

/** Beads of rain scattered over the bodywork: one instanced draw. */
export function rainBeads(surface: THREE.BufferGeometry, count: number) {
  const sampler = new MeshSurfaceSampler(new THREE.Mesh(surface)).build()
  const beads = new THREE.InstancedMesh(
    new THREE.SphereGeometry(1, 6, 5),
    new THREE.MeshStandardMaterial({ color: 0xdfe8ee, roughness: 0.02, metalness: 0.2, envMapIntensity: 1.6, transparent: true, opacity: 0.5, depthWrite: false }), count,
  )
  const p = new THREE.Vector3(), n = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion(), m = new THREE.Matrix4()
  for (let i = 0, tries = 0; i < count && tries < count * 20; tries++) {
    sampler.sample(p, n)
    if (n.y < 0.12 || p.y < 0.4) continue
    const r = 0.004 + Math.random() ** 2 * 0.011
    beads.setMatrixAt(i++, m.compose(p, q.setFromUnitVectors(up, n), new THREE.Vector3(r, r * 0.55, r * (1 + Math.random()))))
  }
  beads.frustumCulled = false
  return beads
}
