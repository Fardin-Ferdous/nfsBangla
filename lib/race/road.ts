import * as THREE from 'three'

export const NOISE = /* glsl */ `
  float hash13(vec3 p) { p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
  float noise3(vec3 p) {
    vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(mix(hash13(i), hash13(i + vec3(1,0,0)), f.x), mix(hash13(i + vec3(0,1,0)), hash13(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(hash13(i + vec3(0,0,1)), hash13(i + vec3(1,0,1)), f.x), mix(hash13(i + vec3(0,1,1)), hash13(i + vec3(1,1,1)), f.x), f.y), f.z);
  }`

/** Wet asphalt over a planar reflection: sharp in the puddles, smeared where the surface is rough. */
export const roadShader = (map: THREE.Texture) => ({
  name: 'WetRoad',
  uniforms: {
    color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null },
    map: { value: map }, time: { value: 0 },
    headPos: { value: new THREE.Vector3() }, headDir: { value: new THREE.Vector3(0, 0, 1) },
  },
  vertexShader: /* glsl */ `
    uniform mat4 textureMatrix; varying vec2 vUv; varying vec4 vP; varying vec3 vW;
    void main() {
      vUv = uv; vP = textureMatrix * vec4(position, 1.); vW = (modelMatrix * vec4(position, 1.)).xyz;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
    }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse, map; uniform float time; uniform vec3 headPos, headDir, color;
    varying vec2 vUv; varying vec4 vP; varying vec3 vW;
    ${NOISE}
    vec3 mirror(vec2 uv) { return min(texture2D(tDiffuse, uv).rgb, vec3(6.)); }
    void main() {
      vec4 a = texture2D(map, vUv);
      float puddle = smoothstep(.8, .5, a.a);
      vec3 toEye = cameraPosition - vW; float dist = length(toEye);
      float graze = pow(1. - toEye.y / dist, 4.);
      float close = exp(-dist * .03);
      vec3 q = vec3(vW.xz * 5., time * 1.4);
      vec2 n = vec2(noise3(q), noise3(q + 19.7)) - .5;
      vec2 uv = vP.xy / vP.w + n * mix(.012, .006, puddle) * (.25 + close);
      float smear = mix(.05, .007, puddle);
      vec3 r = mirror(uv) * .34 + mirror(uv + vec2(0, smear * .3)) * .2 + mirror(uv - vec2(0, smear * .3)) * .2
             + mirror(uv + vec2(0, smear)) * .13 + mirror(uv - vec2(0, smear)) * .13;
      vec3 ahead = vW - headPos; float l = length(ahead.xz) + .01;
      float beam = smoothstep(.8, .98, dot(ahead.xz / l, headDir.xz)) * smoothstep(1., 6., l) / (1. + l * l * .0022);
      vec3 col = a.rgb * (vec3(.2, .24, .28) + vec3(1., .93, .8) * beam * 2.6);
      col += r * mix(.3, .95, puddle) * (.1 + .9 * graze);
      gl_FragColor = vec4(col, 1.);
    }`,
})
