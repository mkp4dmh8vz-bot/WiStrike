// Gemeinsames Material aller Modelle. Statt vieler Texturen je Waffe gibt es:
//  - eine Werkstofftabelle (palette.js), jede Ecke trägt nur die Nummer ihres Werkstoffs
//  - kachelnde Feinstruktur (Metallkorn, Kunststoff, Holz, Gewebe) und ein Bruchmuster für abgestoßene Kanten
//  - je Waffe eine kleine Maske: Rot = Kanten, Grün = Eckenverdunklung, Blau = enge Fugen
import * as THREE from 'three';
import { paletteData } from './palette.js';

const base = (f) => new URL('../../../assets/models/weapons/' + f, import.meta.url).href;
const loader = new THREE.TextureLoader();

export function loadTexture(url, { srgb = false, repeat = false, flipY = false, aniso = 4 } = {}) {
  return new Promise((ok) => {
    loader.load(url, (t) => {
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.flipY = flipY; t.anisotropy = aniso; t.needsUpdate = true; ok(t);
    }, undefined, () => { console.warn('Textur fehlt:', url); ok(null); });
  });
}

let shared = null;
// Lädt die gemeinsamen Texturen einmal
export async function loadShared() {
  if (shared) return shared;
  const [detail, wear, decals] = await Promise.all([
    loadTexture(base('detail.webp'), { repeat: true }), loadTexture(base('wear.webp'), { repeat: true }), loadTexture(base('decals.webp'), { srgb: true })]);
  const p = paletteData(), pal = new THREE.DataTexture(p.data, p.width, p.height, THREE.RGBAFormat, THREE.FloatType);
  pal.needsUpdate = true;
  const white = new THREE.DataTexture(new Uint8Array([0, 255, 255, 255]), 1, 1); white.needsUpdate = true;
  shared = { detail, wear, decals, pal, white };
  shared.decal = new THREE.MeshStandardMaterial({ name: 'decal', map: decals, transparent: true, depthWrite: false, roughness: 0.55, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  shared.glow = new THREE.MeshBasicMaterial({ name: 'glow', map: decals, transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  shared.world = surfaceMaterial({ simple: true });
  return shared;
}

const VERT_HEAD = `
attribute vec4 _mat;
uniform highp sampler2D uPal;
flat varying vec4 vPa; flat varying vec4 vPb; flat varying vec3 vPc;
varying vec3 vOP; varying vec3 vON; varying vec2 vMUv; varying float vVAo;
#include <common>`;
const VERT_MAIN = `#include <begin_vertex>
int wsM = int(_mat.x + 0.5);
vPa = texelFetch(uPal, ivec2(wsM, 0), 0); vPb = texelFetch(uPal, ivec2(wsM, 1), 0);
vPc = vec3(texelFetch(uPal, ivec2(wsM, 2), 0).xy, _mat.z / 255.0);
vOP = position; vON = normal; vMUv = uv; vVAo = _mat.y / 255.0;`;

const FRAG_HEAD = `
uniform sampler2D uDetail; uniform sampler2D uWear; uniform sampler2D uMask;
flat varying vec4 vPa; flat varying vec4 vPb; flat varying vec3 vPc;
varying vec3 vOP; varying vec3 vON; varying vec2 vMUv; varying float vVAo;
#include <common>
// Höhenänderung (Meter je Bildpunkt) in eine gekippte Normale umrechnen
vec3 wsBump(vec3 N, vec3 p, vec2 dh) {
  vec3 sx = dFdx(p), sy = dFdy(p), r1 = cross(sy, N), r2 = cross(N, sx); float det = dot(sx, r1);
  return normalize(abs(det) * N - sign(det) * (dh.x * r1 + dh.y * r2));
}`;
const FRAG_COLOR = `#include <color_fragment>
vec3 wsN = abs(vON), wsDx = dFdx(vOP), wsDy = dFdy(vOP); vec2 wsUv, wsGx, wsGy;
if (wsN.x >= wsN.y && wsN.x >= wsN.z) { wsUv = vOP.yz; wsGx = wsDx.yz; wsGy = wsDy.yz; }
else if (wsN.y >= wsN.z) { wsUv = vOP.xz; wsGx = wsDx.xz; wsGy = wsDy.xz; }
else { wsUv = vOP.xy; wsGx = wsDx.xy; wsGy = wsDy.xy; }
float wsRough = vPa.w, wsMetal = vPb.x, wsKind = vPb.w, wsAmt = vPc.x, wsAo = vVAo, wsEdge = 0.0;
vec3 wsCol = vPa.rgb * (0.93 + 0.14 * vPc.z);
#ifdef WS_MASK
  vec3 wsMask = texture2D(uMask, vMUv).rgb; wsEdge = wsMask.r; wsAo *= wsMask.g;
#endif
vec2 wsDh = vec2(0.0);
#ifndef WS_SIMPLE
  float wsT = vPb.y;
  if (wsT > 0.5) {
    float sc = wsT < 1.5 ? 11.0 : wsT < 2.5 ? 14.0 : wsT < 3.5 ? 5.0 : 13.0;
    float hs = wsT < 1.5 ? 0.000030 : wsT < 2.5 ? 0.000085 : wsT < 3.5 ? 0.00020 : 0.00016;
    vec4 sel = vec4(wsT < 1.5, wsT > 1.5 && wsT < 2.5, wsT > 2.5 && wsT < 3.5, wsT > 3.5);
    vec2 gx = wsGx * sc, gy = wsGy * sc, du = wsUv * sc;
    float h0 = dot(textureGrad(uDetail, du, gx, gy), sel), hx = dot(textureGrad(uDetail, du + gx, gx, gy), sel), hy = dot(textureGrad(uDetail, du + gy, gx, gy), sel);
    wsDh = vec2(hx - h0, hy - h0) * hs * vPb.z;
    if (wsT > 2.5 && wsT < 3.5) { wsCol *= mix(0.42, 1.16, h0); wsRough += (0.5 - h0) * 0.2; }
    else if (wsT > 1.5) wsCol *= 0.80 + 0.40 * h0;
    else wsRough += (0.5 - h0) * 0.10;
  }
  vec3 wsW = textureGrad(uWear, wsUv * 6.3, wsGx * 6.3, wsGy * 6.3).rgb;
  if (wsKind > 0.5) {
    float chip = smoothstep(0.50, 0.66, wsEdge * 0.98 + (wsW.r - 0.5) * 0.85 + (wsAmt - 0.6) * 0.45) * step(0.04, wsEdge);
    float scr = wsW.g * wsAmt * smoothstep(0.35, 0.8, wsW.b + wsEdge * 0.4);
    if (wsKind < 1.5) {
      float k = clamp(chip + scr * 0.55, 0.0, 1.0);
      wsCol = mix(wsCol, vec3(0.46, 0.45, 0.43), k); wsMetal = mix(wsMetal, 1.0, k); wsRough = mix(wsRough, 0.33, k);
    } else if (wsKind < 2.5) { wsCol = mix(wsCol, wsCol * 1.7 + 0.018, clamp(chip * 0.7 + scr * 0.35, 0.0, 1.0)); wsRough -= chip * 0.12; }
    else { wsCol = mix(wsCol, vec3(0.42, 0.27, 0.14), clamp(chip * 0.6 + scr * 0.3, 0.0, 1.0)); }
  }
  wsRough += (wsW.b - 0.5) * 0.09; wsCol *= 0.965 + 0.07 * wsW.b;
#endif
wsCol *= 0.55 + 0.45 * smoothstep(0.0, 0.75, wsAo);
diffuseColor.rgb = wsCol;`;
const FRAG_AO = `
{
  float dotNV = saturate(dot(geometryNormal, geometryViewDir)), so = computeSpecularOcclusion(dotNV, wsAo, material.roughness);
  reflectedLight.indirectDiffuse *= wsAo; reflectedLight.indirectSpecular *= so;
  reflectedLight.directDiffuse *= 0.4 + 0.6 * wsAo; reflectedLight.directSpecular *= 0.25 + 0.75 * wsAo;
}`;

// mask: Texturmaske der Waffe, simple: billige Fassung ohne Feinstruktur für die Welt
export function surfaceMaterial({ mask = null, simple = false } = {}) {
  const m = new THREE.MeshStandardMaterial({ name: 'surface', color: 0xffffff, roughness: 1, metalness: 1 });
  m.userData.uniforms = { uPal: { value: shared?.pal }, uDetail: { value: shared?.detail }, uWear: { value: shared?.wear }, uMask: { value: mask } };
  m.defines = { ...m.defines }; if (mask) m.defines.WS_MASK = ''; if (simple) m.defines.WS_SIMPLE = '';
  m.onBeforeCompile = (s) => {
    if (shared) { m.userData.uniforms.uPal.value = shared.pal; m.userData.uniforms.uDetail.value = shared.detail; m.userData.uniforms.uWear.value = shared.wear; }
    Object.assign(s.uniforms, m.userData.uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', VERT_HEAD).replace('#include <begin_vertex>', VERT_MAIN);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', FRAG_HEAD).replace('#include <color_fragment>', FRAG_COLOR)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(wsRough, 0.045, 1.0);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = wsMetal;')
      .replace('#include <normal_fragment_maps>', simple ? '' : 'normal = wsBump(normal, -vViewPosition, wsDh);')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vPa.rgb * vPc.y;')
      .replace('#include <aomap_fragment>', FRAG_AO);
  };
  m.customProgramCacheKey = () => 'ws' + (mask ? 'm' : '') + (simple ? 's' : '');
  return m;
}
export const getShared = () => shared;
