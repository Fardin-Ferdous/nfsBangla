import * as THREE from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import type { Lamp } from './city'
import { NOISE } from './road'

const MAX_LAMPS = 8
const VERT = 'varying vec2 v; void main() { v = uv; gl_Position = vec4(position.xy, 0., 1.); }'

export interface PostQuality { samples: number; fogSteps: number; beam: number; lamps: number; taps: number }

/** Scene -> volumetric fog -> bloom -> motion blur, grade and tone map. */
export class Post {
  scene: THREE.WebGLRenderTarget
  private lit: THREE.WebGLRenderTarget
  private fog: THREE.ShaderMaterial
  private grade: THREE.ShaderMaterial
  private bloom: UnrealBloomPass
  private quad = new FullScreenQuad()
  private viewProj = new THREE.Matrix4()
  private started = false

  constructor(q: PostQuality) {
    const depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType)
    this.scene = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: q.samples, depthTexture })
    this.lit = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false })
    this.bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.5, 0.55, 0.8)
    this.bloom.renderToScreen = false
    const depth = /* glsl */ `
      uniform sampler2D tDepth; uniform mat4 invViewProj;
      vec3 worldAt(vec2 uv, float z) { vec4 p = invViewProj * vec4(vec3(uv, z) * 2. - 1., 1.); return p.xyz / p.w; }`
    this.fog = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false,
      defines: { BEAM: q.beam, STEPS: q.fogSteps, LAMPS: Math.min(MAX_LAMPS, q.lamps) },
      uniforms: {
        tScene: { value: this.scene.texture }, tDepth: { value: depthTexture }, invViewProj: { value: new THREE.Matrix4() }, eye: { value: new THREE.Vector3() }, time: { value: 0 },
        lampPos: { value: Array.from({ length: MAX_LAMPS }, () => new THREE.Vector3()) }, lampColor: { value: Array.from({ length: MAX_LAMPS }, () => new THREE.Color()) },
        flash: { value: new THREE.Color() }, flashPos: { value: new THREE.Vector3() }, head: { value: new THREE.Vector3() }, headDir: { value: new THREE.Vector3() },
      },
      vertexShader: VERT,
      fragmentShader: /* glsl */ `
        uniform sampler2D tScene; uniform vec3 eye, flash, flashPos, head, headDir; uniform float time; uniform vec3 lampPos[8]; uniform vec3 lampColor[8]; varying vec2 v;
        ${depth} ${NOISE}
        // light a point source scatters towards the eye along the ray, in closed form
        float glow(vec3 dir, float t, vec3 p) {
          vec3 q = eye - p; float b = dot(dir, q), s = inversesqrt(max(.35, dot(q, q) - b * b));
          return s * (atan((t + b) * s) - atan(b * s));
        }
        void main() {
          vec3 col = min(texture2D(tScene, v).rgb, vec3(4.)); // one glinting pixel must not flood the bloom
          float z = texture2D(tDepth, v).r;
          vec3 to = worldAt(v, z) - eye; float d = min(length(to), 700.); vec3 dir = normalize(to);
          bool sky = z > .99999;
          vec3 haze = vec3(.04, .033, .028);
          if (!sky) col = mix(haze, col, exp(-d * d * .0000115));
          #if STEPS > 0
            // low mist drifting through the street
            float reach = min(d, 110.), ds = reach / float(STEPS), sum = 0.;
            float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
            for (int i = 0; i < STEPS; i++) {
              vec3 p = eye + dir * ds * (float(i) + jitter);
              float n = noise3(p * vec3(.09, .22, .09) + vec3(time * .25, -time * .05, time * .12));
              sum += smoothstep(.3, .85, n) * exp(-max(p.y, 0.) * .42) * ds;
            }
            float mist = 1. - exp(-sum * .02);
            col = mix(col, haze * 2.1, mist);
          #endif
          #if BEAM > 0
            // the player's headlights cutting through the wet air
            float from = max(0., dot(head - eye, dir) - 3.), step1 = max(0., min(d, from + 26.) - from) / float(BEAM), shine = 0.;
            float j1 = fract(52.9829189 * fract(dot(gl_FragCoord.xy + 31., vec2(.06711056, .00583715))));
            for (int i = 0; i < BEAM; i++) {
              vec3 p = eye + dir * (from + step1 * (float(i) + j1)) - head;
              float a = dot(p, headDir); if (a < .1) continue;
              vec3 side = vec3(-headDir.z, 0., headDir.x);
              float w = .22 + a * .15; vec2 o = vec2(abs(dot(p, side)) - .62, p.y + a * .015);
              shine += exp(-dot(o, o) / (w * w)) / (1. + a * a * .03) * (.55 + .9 * noise3((p + head) * 1.3 + vec3(0., -time * 2., 0.))) * step1;
            }
            col += vec3(1., .92, .78) * shine * .05;
          #endif
          float t = min(d, 260.); vec3 light = vec3(0.);
          for (int i = 0; i < LAMPS; i++) light += lampColor[i] * glow(dir, t, lampPos[i]);
          col += light * .009 + flash * glow(dir, t, flashPos) * .014;
          gl_FragColor = vec4(col, 1.);
        }`,
    })
    this.grade = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false,
      defines: { TAPS: q.taps },
      uniforms: {
        tLit: { value: this.lit.texture }, tDepth: { value: depthTexture }, invViewProj: { value: new THREE.Matrix4() }, before: { value: new THREE.Matrix4() },
        car: { value: new THREE.Vector3() }, carDir: { value: new THREE.Vector3(0, 0, 1) }, blur: { value: 0 }, time: { value: 0 }, boost: { value: 0 }, dim: { value: 0 },
      },
      vertexShader: VERT,
      fragmentShader: /* glsl */ `
        uniform sampler2D tLit; uniform mat4 before; uniform vec3 car, carDir; uniform float blur, time, boost, dim; varying vec2 v;
        ${depth}
        vec3 aces(vec3 x) { return clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.); }
        void main() {
          // where was this pixel a frame ago? the player's car moves with the camera, so it stays sharp
          float z = texture2D(tDepth, v).r; vec3 w = worldAt(v, z); vec3 rel = w - car;
          float along = dot(rel, carDir), side = dot(rel, vec3(-carDir.z, 0., carDir.x));
          float still = step(abs(along), 2.9) * step(abs(side), 1.5) * step(rel.y, 1.9) * step(.06, rel.y);
          vec4 p = before * vec4(w, 1.); vec2 vel = (v - (p.xy / p.w * .5 + .5)) * blur * (1. - still);
          vel *= min(1., .045 / max(length(vel), 1e-5));
          vec2 c = v - .5; float edge = dot(c, c);
          vel += c * edge * boost * .12 * (1. - still);
          float j = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233)) + time) * 43758.5453);
          vec3 col = vec3(0.);
          for (int i = 0; i < TAPS; i++) col += texture2D(tLit, v - vel * ((float(i) + j) / float(TAPS) - .5)).rgb;
          col /= float(TAPS);
          // grade: teal in the shadows, amber in the lights
          col *= 1.25;
          float l = dot(col, vec3(.2126, .7152, .0722));
          col *= mix(vec3(.86, 1.02, 1.12), vec3(1.07, 1., .91), smoothstep(.02, .55, l));
          col = max(vec3(0.), mix(vec3(l), col, 1.14));
          col *= 1. - edge * 1.15;
          col = aces(col);
          col = mix(col, vec3(dot(col, vec3(.33))) * .55, dim);
          col = pow(col, vec3(1. / 2.2));
          gl_FragColor = vec4(col + (j - .5) * .018, 1.);
        }`,
    })
  }

  setSize(w: number, h: number) {
    this.scene.setSize(w, h)
    this.lit.setSize(w, h)
    this.bloom.setSize(w / 3, h / 3)
    this.started = false
  }

  setLamps(lamps: Lamp[]) {
    const u = this.fog.uniforms
    lamps.slice(0, MAX_LAMPS).forEach((l, i) => {
      u.lampPos.value[i].set(l.x, l.y, l.z)
      u.lampColor.value[i].copy(l.color)
    })
  }

  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, o: { time: number; dt: number; blur: number; boost: number; dim: number; car: THREE.Vector3; heading: number; flash: THREE.Color; flashPos: THREE.Vector3; beam: THREE.Vector3 }) {
    renderer.setRenderTarget(this.scene)
    renderer.render(scene, camera)

    const f = this.fog.uniforms, g = this.grade.uniforms
    g.before.value.copy(this.viewProj)
    this.viewProj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    if (!this.started) g.before.value.copy(this.viewProj)
    this.started = true
    f.invViewProj.value.copy(this.viewProj).invert()
    g.invViewProj.value.copy(f.invViewProj.value)
    f.eye.value.copy(camera.position)
    f.time.value = o.time
    f.flash.value.copy(o.flash)
    f.flashPos.value.copy(o.flashPos)
    f.head.value.copy(o.beam)
    f.headDir.value.set(Math.sin(o.heading), 0, Math.cos(o.heading))
    g.time.value = o.time % 10
    // same smear per second whatever the frame rate
    g.blur.value = o.blur * Math.min(1.6, 0.012 / Math.max(0.004, o.dt))
    g.boost.value = o.boost
    g.dim.value = o.dim
    g.car.value.copy(o.car)
    g.carDir.value.set(Math.sin(o.heading), 0, Math.cos(o.heading))

    this.quad.material = this.fog
    renderer.setRenderTarget(this.lit)
    this.quad.render(renderer)
    this.bloom.render(renderer, this.lit, this.lit, 0, false)
    this.quad.material = this.grade
    renderer.setRenderTarget(null)
    this.quad.render(renderer)
  }

  dispose() {
    this.scene.depthTexture?.dispose()
    this.scene.dispose()
    this.lit.dispose()
    this.bloom.dispose()
    this.fog.dispose()
    this.grade.dispose()
    this.quad.dispose()
  }
}
