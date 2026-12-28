import * as THREE from 'three'

/** Smoke, spray, sparks and flame. The CPU writes a birth once; the GPU moves it from then on. */
export class Particles {
  points: THREE.Points
  private next = 0
  private a: Record<'position' | 'velocity' | 'birth' | 'tint', THREE.BufferAttribute>
  private u = { time: { value: 0 }, scale: { value: 500 }, map: { value: null as THREE.Texture | null } }

  constructor(private count: number, map: THREE.Texture) {
    const g = new THREE.BufferGeometry()
    const make = (n: number) => new THREE.BufferAttribute(new Float32Array(count * n), n).setUsage(THREE.DynamicDrawUsage)
    this.a = { position: make(3), velocity: make(4), birth: make(4), tint: make(3) }
    for (const [k, v] of Object.entries(this.a)) g.setAttribute(k, v)
    this.a.birth.array.fill(-99)
    this.u.map.value = map
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: this.u,
      vertexShader: /* glsl */ `
        attribute vec4 velocity; // xyz, gravity
        attribute vec4 birth; // time, life, size, growth
        attribute vec3 tint; uniform float time, scale; varying vec3 c;
        void main() {
          float age = time - birth.x, u = age / birth.y;
          vec3 p = position + velocity.xyz * (1. - exp(-age * 2.4)) / 2.4;
          p.y = max(.04, p.y - .5 * velocity.w * age * age);
          vec4 mv = viewMatrix * vec4(p, 1.);
          gl_Position = projectionMatrix * mv;
          float alive = step(0., u) * step(u, 1.);
          gl_PointSize = alive * (birth.z + birth.w * age) * scale / max(.5, -mv.z);
          c = tint * (1. - u) * (1. - u) * alive;
        }`,
      fragmentShader: 'uniform sampler2D map; varying vec3 c; void main() { gl_FragColor = vec4(c * texture2D(map, gl_PointCoord).a, 1.); }',
    }))
    this.points.frustumCulled = false
    this.points.layers.set(1)
  }

  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, gravity: number, life: number, size: number, growth: number, r: number, g: number, b: number) {
    const i = this.next
    this.next = (i + 1) % this.count
    this.a.position.setXYZ(i, x, y, z)
    this.a.velocity.setXYZW(i, vx, vy, vz, gravity)
    this.a.birth.setXYZW(i, this.u.time.value, life, size, growth)
    this.a.tint.setXYZ(i, r, g, b)
    for (const v of Object.values(this.a)) v.needsUpdate = true
  }

  update(time: number, height: number, fov: number) {
    this.u.time.value = time
    this.u.scale.value = height / (2 * Math.tan((fov * Math.PI) / 360))
  }
}

/** Rain lives in a box that follows the camera and wraps around in the vertex shader. */
export function makeRain(count: number) {
  const g = new THREE.BufferGeometry(), base: number[] = [], end: number[] = []
  for (let i = 0; i < count; i++) {
    const p = [Math.random(), Math.random(), Math.random()]
    base.push(...p, ...p)
    end.push(0, 1)
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(base, 3))
  g.setAttribute('end', new THREE.Float32BufferAttribute(end, 1))
  const uniforms = { time: { value: 0 }, eye: { value: new THREE.Vector3() }, move: { value: new THREE.Vector3() } }
  const lines = new THREE.LineSegments(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms,
    vertexShader: /* glsl */ `
      attribute float end; uniform float time; uniform vec3 eye, move; varying float a;
      void main() {
        const vec3 B = vec3(36., 18., 36.); vec3 fall = vec3(1.5, -19., .8);
        vec3 p = mod(position * B + fall * time - eye, B) - B * .5;
        a = (1. - end) * smoothstep(18., 6., length(p.xz)) * smoothstep(.8, 3., length(p));
        p += eye - (fall - move) * .02 * end;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
      }`,
    fragmentShader: 'varying float a; void main() { gl_FragColor = vec4(vec3(.36, .4, .44) * a * .55, 1.); }',
  }))
  lines.frustumCulled = false
  lines.layers.set(1)
  return { lines, uniforms }
}
