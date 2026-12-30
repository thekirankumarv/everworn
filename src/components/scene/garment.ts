import * as THREE from 'three';

const vertex = /* glsl */ `
  uniform float uSway;
  uniform float uTwist;
  uniform float uTime;
  uniform float uLoose;
  varying vec2 vUv;
  varying vec3 vNormal2;
  varying vec3 vPos;

  vec3 drape(vec2 uv, vec3 p) {
    float hang = clamp(1.0 - uv.y, 0.0, 1.0);
    float free = pow(hang, 1.6) * uLoose;
    p.x += uSway * free * 0.9;
    p.z += uTwist * free * (uv.x - 0.5) * 1.4;
    p.z += sin(uv.x * 7.0 + uTime * 1.1) * 0.018 * free;
    p.z += sin(uv.x * 11.0 - uSway * 9.0 + hang * 3.0) * abs(uSway) * 0.16 * free;
    p.z += (0.25 - (uv.x - 0.5) * (uv.x - 0.5)) * 0.34;
    return p;
  }

  void main() {
    vUv = uv;
    float e = 0.01;
    vec2 size = vec2(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz));
    vec3 p = drape(uv, position);
    vec3 px = drape(uv + vec2(e, 0.0), position + vec3(e, 0.0, 0.0));
    vec3 py = drape(uv + vec2(0.0, e), position + vec3(0.0, e, 0.0));
    vNormal2 = normalize(normalMatrix * cross((px - p) * vec3(size, 1.0), (py - p) * vec3(size, 1.0)));
    vec4 view = modelViewMatrix * vec4(p, 1.0);
    vPos = view.xyz;
    gl_Position = projectionMatrix * view;
  }
`;

const fragment = /* glsl */ `
  uniform sampler2D uMap;
  uniform vec2 uTexel;
  uniform vec3 uLight;
  uniform float uRelief;
  uniform float uGloss;
  uniform float uDim;
  varying vec2 vUv;
  varying vec3 vNormal2;
  varying vec3 vPos;

  float lum(vec2 uv) { return dot(texture2D(uMap, uv).rgb, vec3(0.3, 0.59, 0.11)); }

  void main() {
    vec4 c = texture2D(uMap, vUv);
    if (c.a < 0.02) discard;
    vec2 t = uTexel * 1.5;
    vec2 g = vec2(lum(vUv - vec2(t.x, 0.0)) - lum(vUv + vec2(t.x, 0.0)), lum(vUv - vec2(0.0, t.y)) - lum(vUv + vec2(0.0, t.y)));
    vec3 n = normalize(gl_FrontFacing ? vNormal2 : -vNormal2);
    n = normalize(n + vec3(g * uRelief, 0.0));
    vec3 l = normalize(uLight - vPos);
    vec3 v = normalize(-vPos);
    float diff = max(dot(n, l), 0.0);
    float spec = pow(max(dot(n, normalize(l + v)), 0.0), mix(12.0, 60.0, uGloss)) * uGloss;
    vec3 col = c.rgb * (0.7 + 0.38 * diff) + spec * 0.3;
    col *= 1.0 - uDim;
    gl_FragColor = vec4(col, c.a);
    #include <colorspace_fragment>
  }
`;

const shadowFragment = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uOpacity;
  uniform float uBlur;
  uniform vec3 uTint;
  varying vec2 vUv;

  float soft(vec2 uv) {
    vec2 q = (uv - 0.5) * 1.35 + 0.5;
    if (q.x < 0.0 || q.y < 0.0 || q.x > 1.0 || q.y > 1.0) return 0.0;
    return texture2D(uMap, q, uBlur).a;
  }

  void main() {
    float a = 0.0;
    for (int i = 0; i < 16; i++) {
      float k = float(i);
      a += soft(vUv + vec2(cos(k * 2.4), sin(k * 2.4)) * sqrt(k / 16.0) * 0.07);
    }
    gl_FragColor = vec4(uTint, a / 16.0 * uOpacity);
    #include <colorspace_fragment>
  }
`;

const shadowVertex = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;

const GLOSS: Record<string, number> = { leather: 0.75, satin: 0.8, silk: 0.7, nylon: 0.45, crystal: 1, metal: 1 };

export function garmentMaterial(map: THREE.Texture, fabric: string) {
  const { width, height } = map.image as { width: number; height: number };
  return new THREE.ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: fragment,
    transparent: true,
    side: THREE.DoubleSide,
    uniforms: {
      uMap: { value: map },
      uTexel: { value: new THREE.Vector2(1 / width, 1 / height) },
      uLight: { value: new THREE.Vector3(-1.5, 2.5, 1) },
      uRelief: { value: 0.9 },
      uGloss: { value: GLOSS[fabric.toLowerCase()] ?? 0.12 },
      uDim: { value: 0 },
      uSway: { value: 0 },
      uTwist: { value: 0 },
      uTime: { value: 0 },
      uLoose: { value: 1 },
    },
  });
}

export function shadowMaterial(map: THREE.Texture) {
  return new THREE.ShaderMaterial({
    vertexShader: shadowVertex,
    fragmentShader: shadowFragment,
    transparent: true,
    depthWrite: false,
    uniforms: {
      uMap: { value: map },
      uOpacity: { value: 0.3 },
      uBlur: { value: 3.5 },
      uTint: { value: new THREE.Color('#1a1838') },
    },
  });
}

const loader = new THREE.TextureLoader();
const cache = new Map<string, Promise<THREE.Texture>>();

export function loadTexture(url: string) {
  const cached = cache.get(url);
  if (cached) return cached;
  const loading = loader.loadAsync(url).then((texture) => {
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    texture.generateMipmaps = true;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    return texture;
  });
  loading.catch(() => cache.delete(url));
  cache.set(url, loading);
  return loading;
}
