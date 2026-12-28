import * as THREE from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import { NOISE } from './road'

const MOON = new THREE.Vector3(-0.42, 0.34, 0.84).normalize()

/**
 * Atmospheric scattering and ray-marched clouds are too dear to draw every frame, so the sky is
 * painted into a panorama a thin slice at a time, and the dome cross-fades between the last two.
 */
export class Sky {
  dome: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>
  private targets: THREE.WebGLRenderTarget[]
  private quad: FullScreenQuad
  private paint: THREE.ShaderMaterial
  private slice = 0
  private back = 0
  private slices = 48

  constructor(private renderer: THREE.WebGLRenderer, width: number) {
    const make = () => new THREE.WebGLRenderTarget(width, width / 4, { type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping })
    this.targets = [make(), make(), make()]
    this.paint = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false,
      uniforms: { time: { value: 0 }, moon: { value: MOON } },
      vertexShader: 'varying vec2 v; void main() { v = uv; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: /* glsl */ `
        uniform float time; uniform vec3 moon; varying vec2 v;
        ${NOISE}
        const float GROUND = 6360e3, TOP = 6420e3;
        const vec3 RAY = vec3(5.8e-6, 13.5e-6, 33.1e-6); const float MIE = 9e-6;
        float shell(vec3 o, vec3 d, float r) { float b = dot(o, d); return -b + sqrt(max(0., b * b - dot(o, o) + r * r)); }
        // single scattering: moonlight through air (Rayleigh) and haze (Mie)
        vec3 air(vec3 d) {
          vec3 o = vec3(0., GROUND + 60., 0.);
          float len = shell(o, d, TOP) / 10., mu = dot(d, moon);
          float pr = .0597 * (1. + mu * mu), pm = .0796 * (1. - .64) / pow(1.64 - 1.6 * mu, 1.5);
          vec2 depth = vec2(0.); vec3 sumR = vec3(0.), sumM = vec3(0.);
          for (int i = 0; i < 10; i++) {
            vec3 p = o + d * len * (float(i) + .5);
            float h = length(p) - GROUND;
            vec2 rho = exp(-h / vec2(8000., 1200.)) * len; depth += rho;
            float up = shell(p, moon, TOP); vec3 m = p + moon * up * .3; float hm = length(m) - GROUND;
            vec2 toMoon = exp(-hm / vec2(8000., 1200.)) * up * .6;
            vec3 dim = exp(-(RAY * (depth.x + toMoon.x) + MIE * 1.1 * (depth.y + toMoon.y)));
            sumR += rho.x * dim; sumM += rho.y * dim;
          }
          return (sumR * RAY * pr + sumM * MIE * pm) * vec3(.62, .78, 1.) * .55;
        }
        float cloud(vec3 p) {
          float h = (p.y - 900.) / 1300.;
          vec3 q = p * .00105 + vec3(time * .012, 0., time * .006);
          float n = noise3(q) * .52 + noise3(q * 2.1) * .27 + noise3(q * 4.4) * .14 + noise3(q * 9.1) * .07;
          return smoothstep(.47, .72, n) * smoothstep(0., .18, h) * smoothstep(1., .5, h);
        }
        void main() {
          float az = v.x * 6.28318, el = v.y * v.y * 1.5708;
          vec3 d = vec3(sin(az) * cos(el), sin(el), cos(az) * cos(el));
          vec3 col = air(d) + vec3(.075, .04, .017) * exp(-d.y * 7.) + vec3(.004, .008, .012);
          float mu = dot(d, moon);
          col += vec3(.9, .95, 1.) * smoothstep(.99955, .9997, mu) * (.8 + .5 * noise3(d * 90.)) * 1.6;
          vec2 st = floor(gl_FragCoord.xy); col += step(.9988, hash13(vec3(st, 3.))) * smoothstep(.1, .5, d.y) * .16;
          float y = max(d.y, .02), t0 = 900. / y, t1 = min(2200. / y, t0 + 9000.), dt = (t1 - t0) / 22.;
          float through = 1.; vec3 lit = vec3(0.);
          float phase = .25 + 1.1 * pow(max(mu, 0.), 10.);
          for (int i = 0; i < 22; i++) {
            vec3 p = d * (t0 + dt * (float(i) + hash13(vec3(gl_FragCoord.xy, 1.))));
            float c = cloud(p); if (c < .01) continue;
            float shade = cloud(p + moon * 180.) + cloud(p + moon * 420.);
            float low = 1. - clamp((p.y - 900.) / 1300., 0., 1.);
            vec3 light = vec3(.34, .43, .56) * phase * exp(-shade * 1.5) + vec3(.13, .068, .028) * low * low + .012;
            float a = 1. - exp(-c * min(dt, 260.) * .009);
            lit += through * a * light; through *= 1. - a;
          }
          float away = smoothstep(.03, .2, d.y);
          col = mix(col, col * through + lit, away);
          gl_FragColor = vec4(col, 1.);
        }`,
    })
    this.quad = new FullScreenQuad(this.paint)
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(900, 24, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false,
      uniforms: { a: { value: null }, b: { value: null }, f: { value: 0 } },
      vertexShader: 'varying vec3 d; void main() { d = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.); gl_Position = p.xyww; }',
      fragmentShader: /* glsl */ `
        uniform sampler2D a, b; uniform float f; varying vec3 d;
        void main() {
          vec3 n = normalize(d);
          vec2 uv = vec2(atan(n.x, n.z) / 6.28318, sqrt(asin(clamp(abs(n.y), 0., 1.)) / 1.5708));
          gl_FragColor = vec4(mix(texture2D(a, uv).rgb, texture2D(b, uv).rgb, f), 1.);
        }`,
    }))
    this.dome.frustumCulled = false
    this.dome.renderOrder = -10
    for (const i of [0, 1]) {
      this.paint.uniforms.time.value = i * 3
      this.draw(this.targets[i], 0, 1)
    }
    this.back = 2
    this.show()
  }

  private show() {
    const u = this.dome.material.uniforms
    u.a.value = this.targets[(this.back + 1) % 3].texture
    u.b.value = this.targets[(this.back + 2) % 3].texture
  }

  private draw(t: THREE.WebGLRenderTarget, from: number, to: number) {
    const r = this.renderer, old = r.getRenderTarget(), auto = r.autoClear
    r.autoClear = false
    t.scissorTest = true
    const x = Math.floor(from * t.width)
    t.scissor.set(x, 0, Math.ceil(to * t.width) - x, t.height)
    r.setRenderTarget(t)
    this.quad.render(r)
    r.setRenderTarget(old)
    r.autoClear = auto
  }

  update(time: number) {
    if (this.slice === 0) this.paint.uniforms.time.value = time + 6
    this.draw(this.targets[this.back], this.slice / this.slices, (this.slice + 1) / this.slices)
    this.slice++
    this.dome.material.uniforms.f.value = this.slice / this.slices
    if (this.slice === this.slices) {
      this.slice = 0
      this.back = (this.back + 1) % 3
      this.dome.material.uniforms.f.value = 0
      this.show()
    }
  }

  dispose() {
    this.targets.forEach((t) => t.dispose())
    this.paint.dispose()
    this.quad.dispose()
  }
}
