/**
 * Destroyer Engine - Ultimate Flat PBR Render Pipeline WGSL
 * Features:
 * - Real-Time Directional Shadow Mapping (9-Tap PCF Filtering)
 * - Hardware 4x MSAA Anti-Aliasing with Retina DPR scaling
 * - Multi-part high-detail PBR Shading (Metals, Visor Glow, Titanium Floor)
 * - Calibrated Cinematic Directional Lighting + Hemispherical Sky Ambient
 * - Dual Vertex Animation: Skeletal Skinning + GPU Morph Targets
 * - ACES Filmic Tone Mapping Curve
 */

export const RENDER_PIPELINE_WGSL = /* wgsl */ `
struct CameraUniforms {
  viewProj: mat4x4<f32>,
  view: mat4x4<f32>,
  proj: mat4x4<f32>,
  lightViewProj: mat4x4<f32>,
  camPos: vec4<f32>,
  frustumPlanes: array<vec4<f32>, 6>,
  cullingEnabled: u32,
  totalEntities: u32,
  cullDistance: f32,
  pad1: u32,
};

struct EntityData {
  worldMatrix: mat4x4<f32>,
  sphereCenter: vec4<f32>,
  meshId: u32,
  materialId: u32,
  flags: u32,
  animOffset: u32,
};

struct MaterialData {
  baseColor: vec4<f32>,
  emissiveColor: vec4<f32>,
  roughness: f32,
  metallic: f32,
  ao: f32,
  alphaCutoff: f32,
  flags: u32,
  pad1: f32,
  pad2: f32,
  pad3: f32,
};

struct EngineParams {
  time: f32,
  debugMode: u32,
  waveFactor: f32,
  morphWeight0: f32,
  morphWeight1: f32,
  morphWeight2: f32,
  bloomEnabled: f32,
  ssrEnabled: f32,
  lightDir: vec4<f32>,       // w component is volumetricEnabled
  lightColor: vec4<f32>,     // a component is lightIntensity
  ambientColor: vec4<f32>,   // a component is ambientIntensity
  skyHorizonColor: vec4<f32>,// rgb is linear sky fog color, a is nightEmissiveBoost
  exposure: f32,
  shadowStrength: f32,
  fogDensity: f32,
  trafficGridOverlay: f32,
};

@group(0) @binding(0) var<uniform> camera: CameraUniforms;
@group(0) @binding(1) var<uniform> engine: EngineParams;
@group(0) @binding(2) var<storage, read> entities: array<EntityData>;
@group(0) @binding(3) var<storage, read> materials: array<MaterialData>;
@group(0) @binding(4) var<storage, read> visibleIndices: array<u32>;
@group(0) @binding(5) var<storage, read> jointMatrices: array<mat4x4<f32>>;
@group(0) @binding(6) var t_diffuse: texture_2d<f32>;
@group(0) @binding(7) var s_diffuse: sampler;
@group(0) @binding(8) var shadowMap: texture_depth_2d;
@group(0) @binding(9) var shadowSampler: sampler_comparison;

struct VertexInput {
  @location(0) position: vec3<f32>,
  @location(1) normal: vec3<f32>,
  @location(2) uv: vec2<f32>,
  @location(3) joints: vec4<u32>,
  @location(4) weights: vec4<f32>,
  @location(5) morphPos0: vec3<f32>,
  @location(6) morphPos1: vec3<f32>,
  @builtin(instance_index) instanceIndex: u32,
};

struct VertexOutput {
  @builtin(position) clipPos: vec4<f32>,
  @location(0) worldPos: vec3<f32>,
  @location(1) worldNormal: vec3<f32>,
  @location(2) uv: vec2<f32>,
  @location(3) @interpolate(flat) materialId: u32,
  @location(4) @interpolate(flat) entityIndex: u32,
  @location(5) skinWeightDebug: vec3<f32>,
  @location(6) @interpolate(flat) primaryJoint: u32,
  @location(7) localPos: vec3<f32>,
};

@vertex
fn vs_main(in: VertexInput) -> VertexOutput {
  var out: VertexOutput;

  let visibleOffset = in.instanceIndex;
  var entityIdx = 0u;
  if (visibleOffset < arrayLength(&visibleIndices)) {
    entityIdx = visibleIndices[visibleOffset];
  }
  let entity = entities[entityIdx];
  out.materialId = entity.materialId;
  out.entityIndex = entityIdx;
  out.uv = in.uv;
  out.primaryJoint = in.joints.x;
  out.localPos = in.position;

  var localPos = in.position;
  var localNormal = in.normal;

  if (engine.morphWeight0 > 0.001) {
    localPos += in.morphPos0 * engine.morphWeight0;
  }
  if (engine.morphWeight1 > 0.001) {
    localPos += in.morphPos1 * engine.morphWeight1;
  }

  if (engine.waveFactor > 0.001) {
    let wave1 = sin(localPos.x * 2.5 + engine.time * 3.0) * cos(localPos.z * 2.5 + engine.time * 2.5);
    let wave2 = sin((localPos.x + localPos.z) * 4.0 + engine.time * 4.0) * 0.35;
    localPos.y += (wave1 + wave2) * engine.waveFactor * 0.4;
  }

  let totalWeight = in.weights.x + in.weights.y + in.weights.z + in.weights.w;
  var modelPos = localPos;
  var modelNormal = localNormal;
  out.skinWeightDebug = in.weights.xyz;

  if (totalWeight > 0.001) {
    let jointOffset = entity.animOffset;
    let m0 = jointMatrices[jointOffset + in.joints.x];
    let m1 = jointMatrices[jointOffset + in.joints.y];
    let m2 = jointMatrices[jointOffset + in.joints.z];
    let m3 = jointMatrices[jointOffset + in.joints.w];

    let skinMat = m0 * in.weights.x +
                  m1 * in.weights.y +
                  m2 * in.weights.z +
                  m3 * in.weights.w;

    modelPos = (skinMat * vec4<f32>(localPos, 1.0)).xyz;
    modelNormal = normalize((skinMat * vec4<f32>(localNormal, 0.0)).xyz);
  }

  let worldPos4 = entity.worldMatrix * vec4<f32>(modelPos, 1.0);
  out.worldPos = worldPos4.xyz;

  let normalMat = mat3x3<f32>(
    entity.worldMatrix[0].xyz,
    entity.worldMatrix[1].xyz,
    entity.worldMatrix[2].xyz
  );
  out.worldNormal = normalize(normalMat * modelNormal);
  out.clipPos = camera.viewProj * worldPos4;

  return out;
}

const PI: f32 = 3.14159265359;

fn distributionGGX(N: vec3<f32>, H: vec3<f32>, roughness: f32) -> f32 {
  let a = roughness * roughness;
  let a2 = a * a;
  let NdotH = max(dot(N, H), 0.0);
  let NdotH2 = NdotH * NdotH;
  let denom = (NdotH2 * (a2 - 1.0) + 1.0);
  return a2 / (PI * denom * denom + 0.00001);
}

fn geometrySchlickGGX(NdotV: f32, roughness: f32) -> f32 {
  let r = roughness + 1.0;
  let k = (r * r) / 8.0;
  return NdotV / (NdotV * (1.0 - k) + k + 0.00001);
}

fn geometrySmith(N: vec3<f32>, V: vec3<f32>, L: vec3<f32>, roughness: f32) -> f32 {
  let NdotV = max(dot(N, V), 0.0);
  let NdotL = max(dot(N, L), 0.0);
  let ggx2 = geometrySchlickGGX(NdotV, roughness);
  let ggx1 = geometrySchlickGGX(NdotL, roughness);
  return ggx1 * ggx2;
}

fn fresnelSchlick(cosTheta: f32, F0: vec3<f32>) -> vec3<f32> {
  return F0 + (1.0 - F0) * pow(clamp(1.0 - cosTheta, 0.0, 1.0), 5.0);
}

fn safeNormalize(v: vec3<f32>) -> vec3<f32> {
  let len = length(v);
  if (len < 0.0001) {
    return vec3<f32>(0.0, 1.0, 0.0);
  }
  return v / len;
}

fn calculateShadow(worldPos: vec3<f32>, normal: vec3<f32>) -> f32 {
  let lightClip = camera.lightViewProj * vec4<f32>(worldPos, 1.0);
  let w = select(lightClip.w, 1.0, abs(lightClip.w) < 0.0001);
  let projCoords = lightClip.xyz / w;
  let shadowUV = vec2<f32>(projCoords.x * 0.5 + 0.5, -projCoords.y * 0.5 + 0.5);
  let currentDepth = projCoords.z;

  let inBounds = shadowUV.x >= 0.002 && shadowUV.x <= 0.998 &&
                 shadowUV.y >= 0.002 && shadowUV.y <= 0.998 &&
                 currentDepth > 0.0 && currentDepth < 1.0 &&
                 abs(lightClip.w) >= 0.0001;

  if (!inBounds) {
    return 1.0;
  }

  let cosTheta = max(dot(normal, -safeNormalize(engine.lightDir.xyz)), 0.0);
  let bias = max(0.0035 * (1.0 - cosTheta), 0.001);
  let clampedUV = clamp(shadowUV, vec2<f32>(0.001), vec2<f32>(0.999));
  let sampleDepth = clamp(currentDepth - bias, 0.0, 1.0);

  // Mobile fast path: single hardware-filtered shadow sample instead of 9-tap PCF
  if ((camera.pad1 & 1u) != 0u) {
    return textureSampleCompareLevel(shadowMap, shadowSampler, clampedUV, sampleDepth);
  }

  var shadow = 0.0;
  let texelSize = vec2<f32>(1.0 / 1024.0, 1.0 / 1024.0);

  for (var x = -1; x <= 1; x++) {
    for (var y = -1; y <= 1; y++) {
      let offset = vec2<f32>(f32(x), f32(y)) * texelSize;
      shadow += textureSampleCompareLevel(shadowMap, shadowSampler, clampedUV + offset, sampleDepth);
    }
  }
  return shadow / 9.0;
}

fn sampleStaticLaneArrow(fwd: f32, lat: f32) -> f32 {
  if (abs(fwd) > 1.35 || abs(lat) > 0.65) {
    return 0.0;
  }
  let inShaft = 1.0 - smoothstep(0.0, 0.035, max(abs(fwd + 0.45) - 0.70, abs(lat) - 0.11));
  var inHead = 0.0;
  if (fwd > 0.15 && fwd < 1.12) {
    let halfW = (1.08 - fwd) * 0.54;
    inHead = (1.0 - smoothstep(0.0, 0.035, abs(lat) - halfW)) * smoothstep(0.15, 0.21, fwd) * (1.0 - smoothstep(1.05, 1.11, fwd));
  }
  return clamp(max(inShaft, inHead), 0.0, 1.0);
}

fn evaluateMandatoryRoadArrow(worldXZ: vec2<f32>, camDist: f32) -> f32 {
  let maxFadeDist = select(145.0, 72.0, (camera.pad1 & 1u) != 0u);
  let fade = clamp(1.0 - camDist / maxFadeDist, 0.0, 1.0);
  if (fade <= 0.01) {
    return 0.0;
  }

  var ewAves = array<f32, 7>(-174.0, -104.0, -34.0, 34.0, 104.0, 174.0, 244.0);
  var nsStreets = array<f32, 9>(-224.0, -160.0, -96.0, -32.0, 30.0, 96.0, 160.0, 224.0, 288.0);

  var minAvDist = 999.0;
  var nearestAv = 0.0;
  for (var i = 0; i < 7; i++) {
    let d = abs(worldXZ.y - ewAves[i]);
    if (d < minAvDist) {
      minAvDist = d;
      nearestAv = ewAves[i];
    }
  }

  var minStDist = 999.0;
  var nearestSt = 0.0;
  for (var j = 0; j < 9; j++) {
    let d = abs(worldXZ.x - nsStreets[j]);
    if (d < minStDist) {
      minStDist = d;
      nearestSt = nsStreets[j];
    }
  }

  var arrowMask = 0.0;
  let onEW = (minAvDist < 5.5) && (worldXZ.x >= -240.0) && (worldXZ.x <= 304.0);
  let onNS = (minStDist < 5.5) && (worldXZ.y >= -202.0) && (worldXZ.y <= 254.0);

  // Subtle static "Obavezan Smer" painted white lane arrows 13.5m upstream of intersections
  if (onEW) {
    if (nearestSt > -223.0) {
      arrowMask = max(arrowMask, sampleStaticLaneArrow(worldXZ.x - (nearestSt - 13.5), worldXZ.y - (nearestAv + 2.7)));
    }
    if (nearestSt < 287.0) {
      arrowMask = max(arrowMask, sampleStaticLaneArrow((nearestSt + 13.5) - worldXZ.x, worldXZ.y - (nearestAv - 2.7)));
    }
  }

  if (onNS) {
    if (nearestAv > -173.0 || abs(nearestSt + 32.0) < 0.5) {
      arrowMask = max(arrowMask, sampleStaticLaneArrow(worldXZ.y - (nearestAv - 13.5), worldXZ.x - (nearestSt - 2.7)));
    }
    if (nearestAv < 243.0) {
      arrowMask = max(arrowMask, sampleStaticLaneArrow((nearestAv + 13.5) - worldXZ.y, worldXZ.x - (nearestSt + 2.7)));
    }
  }

  return arrowMask * fade;
}

@fragment
fn fs_main(in: VertexOutput) -> @location(0) vec4<f32> {
  let mat = materials[in.materialId];

  // Debug visualizer modes
  if (engine.debugMode == 1u) {
    return vec4<f32>(in.worldNormal * 0.5 + 0.5, 1.0);
  }
  if (engine.debugMode == 2u) {
    return vec4<f32>(fract(in.uv.x), fract(in.uv.y), 0.5, 1.0);
  }
  if (engine.debugMode == 3u) {
    return vec4<f32>(in.skinWeightDebug, 1.0);
  }
  if (engine.debugMode == 4u) {
    let hash = sin(f32(in.entityIndex) * 12.9898 + 78.233) * 43758.5453;
    let r = fract(hash);
    let g = fract(hash * 1.345);
    let b = fract(hash * 2.789);
    return vec4<f32>(r * 0.7 + 0.3, g * 0.7 + 0.3, b * 0.7 + 0.3, 1.0);
  }
  if (engine.debugMode == 5u) {
    return vec4<f32>(vec3<f32>(mat.roughness), 1.0);
  }

  let fastMode = (camera.pad1 & 1u) != 0u;
  let camVec = camera.camPos.xyz - in.worldPos;
  let camDist = length(camVec);
  let N = safeNormalize(in.worldNormal);
  let V = select(vec3<f32>(0.0, 1.0, 0.0), camVec / camDist, camDist >= 0.0001);
  let L = safeNormalize(-engine.lightDir.xyz);
  let H = safeNormalize(V + L);
  let NdotL = max(dot(N, L), 0.0);

  // Dynamic Multi-part PBR Shading with diffuse texture atlas sampling
  let wrappedUV = fract(in.uv);
  let hasTex = (mat.flags & 2u) != 0u;
  let sampleUV = select(in.uv, vec2<f32>(mat.pad1, mat.pad2) + wrappedUV * mat.pad3, hasTex);
  let rawTexColor = textureSample(t_diffuse, s_diffuse, sampleUV);
  if (hasTex && mat.alphaCutoff > 0.01 && rawTexColor.a < mat.alphaCutoff) {
    discard;
  }
  let texColor = select(vec4<f32>(1.0), rawTexColor, hasTex);

  var albedo = mat.baseColor.rgb * texColor.rgb;
  var roughness = clamp(mat.roughness, 0.08, 1.0);
  var metallic = clamp(mat.metallic, 0.0, 1.0);
  let emissiveBoost = clamp(engine.skyHorizonColor.a, 0.5, 3.2);
  var emissive = mat.emissiveColor.rgb * clamp(mat.emissiveColor.a, 0.0, 4.0) * emissiveBoost;

  let isSkinnedVertex = (in.skinWeightDebug.x + in.skinWeightDebug.y + in.skinWeightDebug.z) > 0.01;
  let isGroundGrid = !isSkinnedVertex && (mat.flags & 4u) != 0u && abs(N.y) > 0.65;
  let isAsphaltRoad = !isSkinnedVertex && (mat.flags & 8u) != 0u && abs(N.y) > 0.65;

  if (isGroundGrid) {
    // 1. Urban Ground & Subtle Modular District Grid
    let floorCoord = in.worldPos.xz * 0.25;
    let fade = clamp(1.0 - camDist / 140.0, 0.0, 1.0);

    let tileF = fract(floorCoord);
    let tileEdge = min(min(tileF.x, 1.0 - tileF.x), min(tileF.y, 1.0 - tileF.y));
    let isGroove = (1.0 - smoothstep(0.01, 0.05, tileEdge)) * fade;

    let tileId = floor(floorCoord);
    let tileHash = fract(sin(tileId.x * 37.1 + tileId.y * 53.7) * 43758.5453);
    let tileTint = mix(vec3<f32>(0.15, 0.17, 0.16), vec3<f32>(0.19, 0.21, 0.19), tileHash * 0.45);

    albedo = mix(tileTint, vec3<f32>(0.10, 0.12, 0.12), isGroove * 0.6);
    roughness = 0.88;
    metallic = 0.05;
  } else if (isAsphaltRoad) {
    // 1b. Crisp Granular Urban Asphalt Street Surface (skip distant noise on mobile)
    var roadGrain = 0.5;
    if (!fastMode || camDist <= 45.0) {
      roadGrain = fract(sin(floor(in.worldPos.x * 18.0) * 12.9898 + floor(in.worldPos.z * 18.0) * 78.233) * 43758.5453);
    }
    let speckle = (roadGrain - 0.5) * 0.03;
    albedo = clamp(mat.baseColor.rgb + vec3<f32>(speckle), vec3<f32>(0.03), vec3<f32>(0.25));
    roughness = clamp(mat.roughness + speckle * 0.4, 0.75, 0.96);
    metallic = 0.02;

    if (engine.trafficGridOverlay > 0.5) {
      let arrowMask = evaluateMandatoryRoadArrow(in.worldPos.xz, camDist);
      if (arrowMask > 0.005) {
        let paintColor = vec3<f32>(0.78, 0.79, 0.76) * (0.90 + roadGrain * 0.18);
        albedo = mix(albedo, paintColor, arrowMask * 0.76);
        roughness = mix(roughness, 0.82, arrowMask * 0.76);
      }
    }
  } else if ((mat.flags & 1u) != 0u && in.skinWeightDebug.x > 0.01) {
    // 2. Skinned Combat Mech Custom High-Detail PBR Finish
    let j = in.primaryJoint;
    if (j == 0u) {
      // Pelvis & Legs: Structural tungsten steel & carbon hydraulics
      albedo = vec3<f32>(0.14, 0.15, 0.18);
      metallic = 0.9;
      roughness = 0.32;
    } else if (j == 1u) {
      // Cockpit & Torso armor: Primary colored plating with panel edge wear
      albedo = mat.baseColor.rgb;
      metallic = 0.78;
      roughness = 0.28;

      // Illuminated cyber visor
      if (in.localPos.y > 1.58 && in.localPos.y < 1.78 && in.localPos.z > 0.72) {
        albedo = vec3<f32>(0.05, 0.2, 0.3);
        emissive = vec3<f32>(0.1, 0.92, 1.0) * 3.2; // Glowing cyber visor
      }
      // Rear exhaust thrusters
      if (in.localPos.y > 1.4 && in.localPos.z < -0.65) {
        albedo = vec3<f32>(0.05, 0.05, 0.08);
        emissive = vec3<f32>(0.15, 0.7, 1.0) * 2.8; // Blue ion thrusters
      }
    } else if (j == 2u) {
      // Left Heavy Vulcan: Blackened carbon alloy
      albedo = vec3<f32>(0.12, 0.13, 0.15);
      metallic = 0.92;
      roughness = 0.25;
      if (in.localPos.z > 1.2) {
        emissive = vec3<f32>(0.9, 0.4, 0.05) * 1.6; // Muzzle heat
      }
    } else if (j == 3u) {
      // Right Railgun: Dark titanium chassis with cyan plasma rails
      albedo = vec3<f32>(0.16, 0.18, 0.22);
      metallic = 0.95;
      roughness = 0.22;
      if (in.localPos.z > 1.1) {
        emissive = vec3<f32>(0.05, 0.85, 1.0) * 2.4; // Plasma particle rail
      }
    }
  }

  let isSkyCloud = !isSkinnedVertex && (mat.flags & 16u) != 0u;
  var color = vec3<f32>(0.0);
  if (isSkyCloud) {
    // Soft sunlit / moonlit 3D atmospheric cloud shading (warm top, gentle cool underbelly)
    let cloudTop = clamp(N.y * 0.5 + 0.5, 0.0, 1.0);
    let sunWrap = clamp(dot(N, L) * 0.45 + 0.55, 0.0, 1.0);
    let sunTint = mix(engine.ambientColor.rgb * 0.9 + vec3<f32>(0.18), engine.lightColor.rgb, 0.55);
    let skyGlow = engine.skyHorizonColor.rgb * 0.55 + vec3<f32>(0.22);
    let cloudLit = mix(skyGlow, sunTint * clamp(engine.lightColor.a * 0.52, 0.32, 1.25), cloudTop * 0.65 + sunWrap * 0.35);
    color = albedo * max(cloudLit, vec3<f32>(0.16, 0.20, 0.30));
  } else {
    var F0 = vec3<f32>(0.04);
    F0 = mix(F0, albedo, metallic);

    let NDF = distributionGGX(N, H, roughness);
    let G = geometrySmith(N, V, L, roughness);
    let F = fresnelSchlick(max(dot(H, V), 0.0), F0);

    let numerator = NDF * G * F;
    let denominator = 4.0 * max(dot(N, V), 0.0) * NdotL + 0.0001;
    let specular = numerator / denominator;

    let kS = F;
    var kD = vec3<f32>(1.0) - kS;
    kD *= (1.0 - metallic);

    // Directional Light with soft PCF shadow & dynamic day/night shadow strength
    let shadow = calculateShadow(in.worldPos, N);
    let shadowAmt = clamp(engine.shadowStrength, 0.15, 0.85);
    let shadowFactor = mix(1.0 - shadowAmt, 1.0, shadow);

    // Calibrated Direct Sunlight / Moonlight Radiance with Cast Shadows
    let lightIntensity = clamp(engine.lightColor.a, 0.08, 4.0);
    let radiance = engine.lightColor.rgb * lightIntensity;
    let Lo = (kD * albedo / PI + specular) * radiance * NdotL * shadowFactor;

    // Rich Hemispheric Sky & Ground Ambient Light
    let skyLight = engine.ambientColor.rgb * (clamp(N.y * 0.5 + 0.5, 0.0, 1.0) * engine.ambientColor.a * 0.65);
    let groundBounce = engine.ambientColor.rgb * 0.35 * (clamp(-N.y * 0.5 + 0.5, 0.0, 1.0) * 0.25);
    let ambient = (skyLight + groundBounce) * albedo * clamp(mat.ao, 0.1, 1.0);

    color = ambient + Lo + emissive;

    let hdrLinearPass = (camera.pad1 & 2u) != 0u;

    // 1. Procedural HDR Bloom Glow (fallback when multi-pass HDR post-process is off)
    if (!hdrLinearPass && engine.bloomEnabled > 0.5) {
      let luminance = dot(color, vec3<f32>(0.2126, 0.7152, 0.0722));
      if (luminance > 1.0) {
        let bloomAmt = min(0.6, (luminance - 1.0) * 0.25);
        color += (emissive + vec3<f32>(0.08, 0.12, 0.18)) * bloomAmt;
      }
    }

    // 2. Volumetric Scattering Light Shafts (God Rays)
    let volumetricActive = engine.lightDir.w;
    if (volumetricActive > 0.5) {
      let dotLV = max(dot(L, V), 0.0);
      let shafts = pow(dotLV, 16.0) * 0.18;
      color += engine.lightColor.rgb * shafts;
    }

    // 3. Legacy Analytical Ground Tint Fallback (disabled when real Z-buffer SSR pass runs)
    if (!hdrLinearPass && engine.ssrEnabled > 0.5 && N.y > 0.7) {
      let reflectVec = reflect(-V, N);
      let refColor = albedo * 0.25 + engine.skyHorizonColor.rgb * 0.45 * max(0.0, reflectVec.y);
      color = mix(color, refColor, 0.3 * (1.0 - roughness) * metallic);
    }
  }

  let hdrLinearMode = (camera.pad1 & 2u) != 0u;

  // 4. Crisp Light Atmospheric Distance Fog (starts far out at 95m..320m; gentle on high clouds)
  let fogDensity = clamp(engine.fogDensity, 0.0, 0.02);
  let fogAmt = clamp((1.0 - exp(-camDist * fogDensity)) * smoothstep(95.0, 320.0, camDist), 0.0, 0.34);
  color = mix(color, engine.skyHorizonColor.rgb, select(fogAmt, fogAmt * 0.30, isSkyCloud));

  let exposure = clamp(engine.exposure, 0.2, 3.0);
  color = max(color * exposure, vec3<f32>(0.0));

  if (hdrLinearMode) {
    return vec4<f32>(color, 1.0);
  }

  // ACES Filmic Tone Mapping Curve (Cinematic contrast, deep shadow blacks, pristine highlights)
  let a = 2.51;
  let b = 0.03;
  let c = 2.43;
  let d = 0.59;
  let e = 0.14;
  color = clamp((color * (a * color + b)) / (color * (c * color + d) + e), vec3<f32>(0.0), vec3<f32>(1.0));

  // Gamma correction
  color = pow(color, vec3<f32>(1.0 / 2.2));

  return vec4<f32>(clamp(color, vec3<f32>(0.0), vec3<f32>(1.0)), 1.0);
}

@fragment
fn fs_volumetric(in: VertexOutput) -> @location(0) vec4<f32> {
  let mat = materials[in.materialId];
  let camVec = camera.camPos.xyz - in.worldPos;
  let camDist = length(camVec);
  let V = select(vec3<f32>(0.0, 1.0, 0.0), camVec / camDist, camDist >= 0.0001);
  let N = safeNormalize(in.worldNormal);

  // Soft view-dependent Fresnel edge attenuation so the light cone has smooth feathered boundaries
  let edgeFade = pow(clamp(abs(dot(N, V)), 0.0, 1.0), 1.65);

  // Smooth axial falloff from upper emitter (uv.y = 0) down toward ground base (uv.y = 1)
  let vCoord = clamp(in.uv.y, 0.0, 1.0);
  let axialFade = pow(1.0 - vCoord, 1.35) * smoothstep(0.0, 0.06, vCoord);

  // Subtle animated volumetric light shafts / dust shimmer
  let rayAngle = in.uv.x * 6.2831853;
  let rayWave = 0.82 + 0.18 * sin(rayAngle * 5.0 + engine.time * 0.9) * cos(rayAngle * 3.0 - engine.time * 0.6);
  let dustWave = 0.90 + 0.10 * sin(in.worldPos.y * 1.4 - engine.time * 1.3 + rayAngle * 2.0);

  let intensity = clamp(mat.emissiveColor.a, 0.25, 4.0) * (0.45 + 0.55 * clamp(engine.lightColor.a, 0.2, 2.5));
  let beamAlpha = clamp(edgeFade * axialFade * rayWave * dustWave * 0.34, 0.0, 0.62);
  let beamColor = mat.emissiveColor.rgb * intensity;

  return vec4<f32>(beamColor, beamAlpha);
}
`;

export const SHADOW_PIPELINE_WGSL = /* wgsl */ `
struct CameraUniforms {
  viewProj: mat4x4<f32>,
  view: mat4x4<f32>,
  proj: mat4x4<f32>,
  lightViewProj: mat4x4<f32>,
  camPos: vec4<f32>,
  frustumPlanes: array<vec4<f32>, 6>,
  cullingEnabled: u32,
  totalEntities: u32,
  cullDistance: f32,
  pad1: u32,
};

struct EntityData {
  worldMatrix: mat4x4<f32>,
  sphereCenter: vec4<f32>,
  meshId: u32,
  materialId: u32,
  flags: u32,
  animOffset: u32,
};

@group(0) @binding(0) var<uniform> camera: CameraUniforms;
@group(0) @binding(1) var<storage, read> entities: array<EntityData>;
@group(0) @binding(2) var<storage, read> visibleIndices: array<u32>;
@group(0) @binding(3) var<storage, read> jointMatrices: array<mat4x4<f32>>;

struct VertexInput {
  @location(0) position: vec3<f32>,
  @location(1) normal: vec3<f32>,
  @location(2) uv: vec2<f32>,
  @location(3) joints: vec4<u32>,
  @location(4) weights: vec4<f32>,
  @location(5) morphPos0: vec3<f32>,
  @location(6) morphPos1: vec3<f32>,
  @builtin(instance_index) instanceIndex: u32,
};

@vertex
fn vs_shadow(in: VertexInput) -> @builtin(position) vec4<f32> {
  let visibleOffset = in.instanceIndex;
  var entityIdx = 0u;
  if (visibleOffset < arrayLength(&visibleIndices)) {
    entityIdx = visibleIndices[visibleOffset];
  }
  let entity = entities[entityIdx];

  var modelPos = in.position;
  let totalWeight = in.weights.x + in.weights.y + in.weights.z + in.weights.w;
  if (totalWeight > 0.001) {
    let jointOffset = entity.animOffset;
    let m0 = jointMatrices[jointOffset + in.joints.x];
    let m1 = jointMatrices[jointOffset + in.joints.y];
    let m2 = jointMatrices[jointOffset + in.joints.z];
    let m3 = jointMatrices[jointOffset + in.joints.w];
    let skinMat = m0 * in.weights.x + m1 * in.weights.y + m2 * in.weights.z + m3 * in.weights.w;
    modelPos = (skinMat * vec4<f32>(in.position, 1.0)).xyz;
  }

  let worldPos4 = entity.worldMatrix * vec4<f32>(modelPos, 1.0);
  return camera.lightViewProj * worldPos4;
}
`;
