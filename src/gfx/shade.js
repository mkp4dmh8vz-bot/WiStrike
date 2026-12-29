// Gemeinsames Licht und Material. Zwei Dinge:
// 1. Lichtzonen: Quader, in denen es dunkler oder farbiger ist (Regalgassen, unter der Bühne). Gilt für alle
//    Standardmaterialien der Szene, also auch für Figuren.
// 2. Das Sammelmaterial der Map: ein Material für alles, die Oberfläche steht in den Eckpunkten.
import * as THREE from 'three';

const ZN = 10;
export const shared = {
  uZoneN: { value: 0 },
  uZoneMin: { value: Array.from({ length: ZN }, () => new THREE.Vector3()) },
  uZoneMax: { value: Array.from({ length: ZN }, () => new THREE.Vector3()) },
  uZoneCol: { value: Array.from({ length: ZN }, () => new THREE.Vector4(1, 1, 1, 1)) },
  uTime: { value: 0 },            // Zeit für laufende Gurte, modulo 32 s
};
let zones = [];

// zones: [{ min, max, col: [r, g, b], soft }]
export function setZones(list) {
  zones = list.slice(0, ZN);
  shared.uZoneN.value = zones.length;
  zones.forEach((z, i) => {
    shared.uZoneMin.value[i].fromArray(z.min); shared.uZoneMax.value[i].fromArray(z.max);
    shared.uZoneCol.value[i].set(...z.col, z.soft ?? 2);
  });
}
export const zoneCount = () => zones.length;

// Lichtfaktor an einer Stelle, für Hände und Waffe
export function zoneAt(x, y, z, out) {
  out.setRGB(1, 1, 1);
  for (const q of zones) {
    const d = Math.hypot(Math.max(q.min[0] - x, x - q.max[0], 0), Math.max(q.min[1] - y, y - q.max[1], 0), Math.max(q.min[2] - z, z - q.max[2], 0));
    let k = Math.min(Math.max(d / (q.soft ?? 2), 0), 1); k = 1 - k * k * (3 - 2 * k);
    out.r *= 1 + (q.col[0] - 1) * k; out.g *= 1 + (q.col[1] - 1) * k; out.b *= 1 + (q.col[2] - 1) * k;
  }
  return out;
}

const ZONE_GLSL = `
uniform int uZoneN; uniform vec3 uZoneMin[${ZN}]; uniform vec3 uZoneMax[${ZN}]; uniform vec4 uZoneCol[${ZN}];
varying vec3 vZonePos;
vec3 zoneLight( vec3 p ) {
  vec3 f = vec3( 1.0 );
  for ( int i = 0; i < ${ZN}; i ++ ) {
    if ( i >= uZoneN ) break;
    vec3 d = max( max( uZoneMin[ i ] - p, p - uZoneMax[ i ] ), 0.0 );
    f *= mix( vec3( 1.0 ), uZoneCol[ i ].rgb, 1.0 - smoothstep( 0.0, uZoneCol[ i ].w, length( d ) ) );
  }
  return f;
}
`;
export function addZones(shader) {
  Object.assign(shader.uniforms, shared);
  shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vZonePos;')
    .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
  vec4 zonePos = vec4( transformed, 1.0 );
  #ifdef USE_BATCHING
    zonePos = batchingMatrix * zonePos;
  #endif
  #ifdef USE_INSTANCING
    zonePos = instanceMatrix * zonePos;
  #endif
  vZonePos = ( modelMatrix * zonePos ).xyz;`);
  shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>' + ZONE_GLSL)
    .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
  vec3 zoneTint = zoneLight( vZonePos );
  irradiance *= zoneTint; radiance *= zoneTint;`)
    .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
  reflectedLight.directDiffuse *= zoneTint; reflectedLight.directSpecular *= zoneTint;`);
}
// Alle Standardmaterialien bekommen die Lichtzonen, solange sie nichts Eigenes einbauen
THREE.MeshStandardMaterial.prototype.onBeforeCompile = function (shader) { addZones(shader); };

// ---------------------------------------------------------------- Texturen laden
const loadImage = (url) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('Bild fehlt: ' + url)); i.src = url; });
const asset = (name) => new URL('../../assets/textures/' + name, import.meta.url).href;

async function layerTexture(name, srgb, aniso) {
  const img = await loadImage(asset(name)), w = img.width, n = Math.round(img.height / w);
  const cv = document.createElement('canvas'); cv.width = w; cv.height = img.height;
  const cx = cv.getContext('2d', { willReadFrequently: true }); cx.drawImage(img, 0, 0);
  const tex = new THREE.DataArrayTexture(new Uint8Array(cx.getImageData(0, 0, w, img.height).data.buffer), w, w, n);
  tex.format = THREE.RGBAFormat; tex.type = THREE.UnsignedByteType; tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true; tex.anisotropy = aniso; tex.needsUpdate = true;
  return tex;
}
export async function loadSurfaces(renderer) {
  const an = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const [c, n, f] = await Promise.all([layerTexture('layers_c.webp', true, an), layerTexture('layers_n.webp', false, an), loadImage(asset('floor.webp'))]);
  const floor = new THREE.Texture(f); floor.wrapS = floor.wrapT = THREE.RepeatWrapping; floor.anisotropy = an; floor.needsUpdate = true;
  return { layC: c, layN: n, floor, aniso: an };
}

// ---------------------------------------------------------------- Sammelmaterial
// Eckpunktdaten: tint = Farbe (Wurzel aus linear) + Laufgeschwindigkeit, amat = Oberfläche, Rauheit, Metall, Leuchten
export function createUber(surf, atlas) {
  const mat = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 1 });
  const own = { uLayC: { value: surf.layC }, uLayN: { value: surf.layN }, uAtlas: { value: atlas }, uTime: shared.uTime };
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, own);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>
  attribute vec4 tint; attribute vec4 amat; uniform float uTime;
  varying vec3 vTint; varying vec4 vAmat; varying vec2 vUvA;`)
      .replace('#include <uv_vertex>', `#include <uv_vertex>
  vTint = tint.rgb * tint.rgb; vAmat = vec4( amat.x * 255.0, amat.yzw );
  vUvA = uv; vUvA.y += ( floor( tint.a * 255.0 + 0.5 ) - 128.0 ) / 32.0 * uTime;`);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
  precision highp sampler2DArray;
  uniform sampler2DArray uLayC; uniform sampler2DArray uLayN; uniform sampler2D uAtlas;
  varying vec3 vTint; varying vec4 vAmat; varying vec2 vUvA;`)
      .replace('#include <map_fragment>', `
  float layer = floor( vAmat.x + 0.5 );
  vec2 uvx = dFdx( vUvA ), uvy = dFdy( vUvA );
  vec3 surfC, surfN;
  if ( layer > 199.5 ) { surfC = textureGrad( uAtlas, vUvA, uvx, uvy ).rgb; surfN = vec3( 0.5, 0.5, 0.62 ); }
  else {
    float own = ( layer == 3.0 || layer == 4.0 || layer == 11.0 ) ? 1.0 : 1.55;
    surfC = textureGrad( uLayC, vec3( vUvA, layer ), uvx, uvy ).rgb * own; surfN = textureGrad( uLayN, vec3( vUvA, layer ), uvx, uvy ).rgb;
  }
  diffuseColor.rgb *= surfC * vTint;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp( surfN.b + vAmat.y - 0.5, 0.06, 1.0 );')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vAmat.z;')
      .replace('#include <normal_fragment_maps>', `{
    vec2 nxy = surfN.xy * 2.0 - 1.0;
    vec3 q0 = dFdx( - vViewPosition ), q1 = dFdy( - vViewPosition );
    vec3 a1 = cross( q1, normal ), a0 = cross( normal, q0 );
    vec3 T = a1 * uvx.x + a0 * uvy.x, B = a1 * uvx.y + a0 * uvy.y;
    float det = max( dot( T, T ), dot( B, B ) );
    normal = normalize( normal + ( T * nxy.x + B * nxy.y ) * ( det > 0.0 ? inversesqrt( det ) : 0.0 ) );
  }`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * vAmat.w * 8.0;');
    addZones(shader);
  };
  return mat;
}

// Hallenboden: Betontextur in zwei Maßstäben, Fugen, gebackene Bodenschatten aus einer Karte
export function createFloorMaterial(surf, shadowMap, rect) {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, metalness: 0 });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uFloor: { value: surf.floor }, uShade: { value: shadowMap }, uRect: { value: new THREE.Vector4(...rect) } });
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uFloor; uniform sampler2D uShade; uniform vec4 uRect;')
      .replace('#include <map_fragment>', `
  vec2 fp = vZonePos.xz;
  vec3 fa = texture2D( uFloor, fp / 6.0 ).rgb, fb = texture2D( uFloor, vec2( fp.y * 0.83 + fp.x * 0.21, fp.x * 0.83 - fp.y * 0.21 ) / 23.0 ).rgb;
  float shade = texture2D( uShade, ( fp - uRect.xy ) / uRect.zw ).r;
  vec2 g = abs( fract( fp / 6.0 + 0.5 ) - 0.5 ) * 6.0, aw = fwidth( fp ) + 0.0005;
  vec2 jl = 1.0 - smoothstep( vec2( 0.004 ), vec2( 0.004 ) + aw * 1.2, g );
  float joint = max( jl.x * min( 1.0, 0.012 / aw.x ), jl.y * min( 1.0, 0.012 / aw.y ) );
  float lum = fa.r * 0.55 + fb.r * 0.45;
  diffuseColor.rgb = pow( vec3( lum ) * vec3( 1.0, 1.0, 0.985 ), vec3( 2.2 ) ) * 0.74 * ( 1.0 - 0.55 * joint ) * mix( 0.24, 1.0, shade );`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp( ( fa.g * 0.6 + fb.g * 0.4 ) * 0.95 - 0.02 + joint * 0.4, 0.12, 0.95 );')
      .replace('#include <lights_fragment_end>', 'radiance *= mix( 0.25, 1.0, shade );\n#include <lights_fragment_end>');
    addZones(shader);
  };
  return mat;
}
