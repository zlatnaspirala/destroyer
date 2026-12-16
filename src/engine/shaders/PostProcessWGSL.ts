/**
 * Destroyer Engine - WebGPU HDR Post-Processing Shaders
 * Stack:
 * 1. Horizontal Z-Buffer Reflection (SSR across ground plane using depth buffer raymarching)
 * 2. HDR Bloom Extract (4-tap box downsample + soft-knee luminance threshold)
 * 3. Separable Gaussian Blur (ping-pong H/V bloom halo)
 * 4. Velocity Motion Blur (camera prevViewProj reprojection + rotational angular blur) + ACES Tone Mapping
 * 5. FXAA 3.11 Edge Anti-Aliasing
 */

const FULLSCREEN_VS = /* wgsl */ `
struct FullscreenOut {
  @builtin(position) pos: vec4<f32>,
  @location(0) uv: vec2<f32>,
};

@vertex
fn vs_fullscreen(@builtin(vertex_index) vid: u32) -> FullscreenOut {
  let x = f32((vid << 1u) & 2u);
  let y = f32(vid & 2u);
  var out: FullscreenOut;
  out.pos = vec4<f32>(x * 2.0 - 1.0, 1.0 - y * 2.0, 0.0, 1.0);
  out.uv = vec2<f32>(x, y);
  return out;
}
`;

const POST_PARAMS_STRUCT = /* wgsl */ `
struct PostParams {
  invViewProj: mat4x4<f32>,
  prevViewProj: mat4x4<f32>,
  viewProj: mat4x4<f32>,
  camPos: vec4<f32>,       // xyz = camera world pos, w = cube center Y
  texelInfo: vec4<f32>,    // x = 1/w, y = 1/h, z = time, w = exposure
  effectFlags: vec4<f32>,  // x = ssrOn, y = bloomOn, z = motionBlurOn, w = motionBlurStrength
  extraParams: vec4<f32>,  // x = fxaaOn, y = cubeSpinSpeedY, z = ssrIntensity, w = bloomIntensity
};

fn reconstructWorldPos(uv: vec2<f32>, depth: f32, invVP: mat4x4<f32>) -> vec3<f32> {
  let ndc = vec4<f32>(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, depth, 1.0);
  let worldH = invVP * ndc;
  let invW = 1.0 / max(abs(worldH.w), 1e-6);
  return worldH.xyz * sign(worldH.w) * invW;
}

fn worldToUVDepth(worldPos: vec3<f32>, vp: mat4x4<f32>) -> vec3<f32> {
  let clip = vp * vec4<f32>(worldPos, 1.0);
  let invW = 1.0 / max(clip.w, 1e-5);
  let ndc = clip.xyz * invW;
  return vec3<f32>(ndc.x * 0.5 + 0.5, 0.5 - ndc.y * 0.5, ndc.z);
}
`;

export const POST_SSR_WGSL = /* wgsl */ `
${FULLSCREEN_VS}
${POST_PARAMS_STRUCT}

@group(0) @binding(0) var<uniform> params: PostParams;
@group(0) @binding(1) var hdrTex: texture_2d<f32>;
@group(0) @binding(2) var depthTex: texture_depth_2d;
@group(0) @binding(3) var linSampler: sampler;

@fragment
fn fs_ssr(in: FullscreenOut) -> @location(0) vec4<f32> {
  let uv = in.uv;
  let baseColor = textureSampleLevel(hdrTex, linSampler, uv, 0.0).rgb;

  let dims = vec2<f32>(textureDimensions(depthTex));
  let pixelCoord = vec2<i32>(clamp(uv * dims, vec2<f32>(0.0), dims - vec2<f32>(1.0)));
  let depth = textureLoad(depthTex, pixelCoord, 0);

  // Reconstruct world position and derivatives in uniform control flow
  let worldPos = reconstructWorldPos(uv, depth, params.invViewProj);
  let dPdx = dpdx(worldPos);
  let dPdy = dpdy(worldPos);

  if (params.effectFlags.x < 0.5 || depth >= 0.99985) {
    return vec4<f32>(baseColor, 1.0);
  }

  let screenN = normalize(cross(dPdy, dPdx) + vec3<f32>(0.0, 1e-5, 0.0));
  let isHorizontalPlane = abs(worldPos.y) < 0.14 && abs(screenN.y) > 0.72;
  if (!isHorizontalPlane) {
    return vec4<f32>(baseColor, 1.0);
  }

  // Incoming view direction and horizontal reflection vector across Y-up floor
  let viewVec = normalize(worldPos - params.camPos.xyz);
  let N = vec3<f32>(0.0, 1.0, 0.0);
  let R = normalize(reflect(viewVec, N));
  if (R.y <= 0.01) {
    return vec4<f32>(baseColor, 1.0);
  }

  // Screen-space dithering jitter to eliminate stepping bands
  let hash = fract(sin(dot(uv * dims, vec2<f32>(12.9898, 78.233))) * 43758.5453);

  var hitFound = false;
  var hitUV = vec2<f32>(0.0);
  var prevT = 0.05;
  var curT = 0.08 + hash * 0.08;

  // March reflected ray against scene Z-buffer
  for (var i = 0; i < 42; i = i + 1) {
    let samplePos = worldPos + R * curT;
    let proj = worldToUVDepth(samplePos, params.viewProj);

    if (proj.x < 0.0 || proj.x > 1.0 || proj.y < 0.0 || proj.y > 1.0 || proj.z <= 0.0 || proj.z >= 1.0) {
      break;
    }

    let sCoord = vec2<i32>(clamp(proj.xy * dims, vec2<f32>(0.0), dims - vec2<f32>(1.0)));
    let sceneDepth = textureLoad(depthTex, sCoord, 0);

    if (sceneDepth < 0.99985 && proj.z > sceneDepth) {
      let sceneWorld = reconstructWorldPos(proj.xy, sceneDepth, params.invViewProj);
      let hitGap = length(sceneWorld - samplePos);
      // Avoid floor self-intersection and reject huge depth jumps behind silhouettes
      if (sceneWorld.y > 0.08 && hitGap < 1.35) {
        // Binary refinement (5 steps) between prevT and curT for razor-sharp contact reflections
        var lo = prevT;
        var hi = curT;
        for (var b = 0; b < 5; b = b + 1) {
          let mid = 0.5 * (lo + hi);
          let midPos = worldPos + R * mid;
          let midProj = worldToUVDepth(midPos, params.viewProj);
          let mCoord = vec2<i32>(clamp(midProj.xy * dims, vec2<f32>(0.0), dims - vec2<f32>(1.0)));
          let mDepth = textureLoad(depthTex, mCoord, 0);
          if (midProj.z > mDepth) {
            hi = mid;
            hitUV = midProj.xy;
          } else {
            lo = mid;
          }
        }
        hitFound = true;
        break;
      }
    }

    prevT = curT;
    curT = curT + (0.14 + f32(i) * 0.028);
  }

  var reflColor = vec3<f32>(0.0);
  var reflMask = 0.0;

  if (hitFound) {
    // 5-tap subtle brushed-obsidian blur on reflected surface
    let px = params.texelInfo.xy * 1.35;
    let c0 = textureSampleLevel(hdrTex, linSampler, hitUV, 0.0).rgb;
    let c1 = textureSampleLevel(hdrTex, linSampler, clamp(hitUV + vec2<f32>(px.x, 0.0), vec2<f32>(0.0), vec2<f32>(1.0)), 0.0).rgb;
    let c2 = textureSampleLevel(hdrTex, linSampler, clamp(hitUV - vec2<f32>(px.x, 0.0), vec2<f32>(0.0), vec2<f32>(1.0)), 0.0).rgb;
    let c3 = textureSampleLevel(hdrTex, linSampler, clamp(hitUV + vec2<f32>(0.0, px.y), vec2<f32>(0.0), vec2<f32>(1.0)), 0.0).rgb;
    let c4 = textureSampleLevel(hdrTex, linSampler, clamp(hitUV - vec2<f32>(0.0, px.y), vec2<f32>(0.0), vec2<f32>(1.0)), 0.0).rgb;
    reflColor = c0 * 0.44 + (c1 + c2 + c3 + c4) * 0.14;

    let edgeFade = smoothstep(0.0, 0.09, hitUV.x) * smoothstep(1.0, 0.91, hitUV.x) *
                   smoothstep(0.0, 0.09, hitUV.y) * smoothstep(1.0, 0.91, hitUV.y);
    reflMask = edgeFade;
  } else {
    // Capture reflected volumetric light shaft radiance above floor even where additive beam writes no Z-depth
    let virtualMirrorPos = vec3<f32>(worldPos.x, 0.0, worldPos.z) + R * 5.2;
    let vProj = worldToUVDepth(virtualMirrorPos, params.viewProj);
    if (vProj.x > 0.01 && vProj.x < 0.99 && vProj.y > 0.01 && vProj.y < 0.99 && vProj.z > 0.0 && vProj.z < 1.0) {
      let vCoord = vec2<i32>(clamp(vProj.xy * dims, vec2<f32>(0.0), dims - vec2<f32>(1.0)));
      let vDepth = textureLoad(depthTex, vCoord, 0);
      if (vDepth >= 0.999) {
        let skyGlow = textureSampleLevel(hdrTex, linSampler, vProj.xy, 0.0).rgb;
        let luma = dot(skyGlow, vec3<f32>(0.2126, 0.7152, 0.0722));
        reflColor = skyGlow * smoothstep(0.18, 0.85, luma);
        reflMask = 0.42;
      }
    }
  }

  let NdotV = clamp(abs(dot(N, -viewVec)), 0.0, 1.0);
  let fresnel = 0.18 + 0.72 * pow(1.0 - NdotV, 3.0);
  let floorDistFade = 1.0 - smoothstep(10.0, 24.0, length(worldPos.xz));
  let blendAmt = clamp(fresnel * reflMask * floorDistFade * params.extraParams.z, 0.0, 0.85);

  let finalHDR = mix(baseColor, baseColor * 0.52 + reflColor, blendAmt);
  return vec4<f32>(finalHDR, 1.0);
}
`;

export const POST_BLOOM_EXTRACT_WGSL = /* wgsl */ `
${FULLSCREEN_VS}
${POST_PARAMS_STRUCT}

@group(0) @binding(0) var<uniform> params: PostParams;
@group(0) @binding(1) var hdrTex: texture_2d<f32>;
@group(0) @binding(2) var linSampler: sampler;

@fragment
fn fs_bloom_extract(in: FullscreenOut) -> @location(0) vec4<f32> {
  if (params.effectFlags.y < 0.5) {
    return vec4<f32>(0.0, 0.0, 0.0, 1.0);
  }

  // 4-tap anti-firefly box downsample
  let px = params.texelInfo.xy;
  let c0 = textureSampleLevel(hdrTex, linSampler, in.uv + vec2<f32>(-px.x, -px.y), 0.0).rgb;
  let c1 = textureSampleLevel(hdrTex, linSampler, in.uv + vec2<f32>( px.x, -px.y), 0.0).rgb;
  let c2 = textureSampleLevel(hdrTex, linSampler, in.uv + vec2<f32>(-px.x,  px.y), 0.0).rgb;
  let c3 = textureSampleLevel(hdrTex, linSampler, in.uv + vec2<f32>( px.x,  px.y), 0.0).rgb;
  let hdr = max((c0 + c1 + c2 + c3) * 0.25, vec3<f32>(0.0));

  // Soft-knee HDR threshold
  let threshold = 0.72;
  let knee = 0.35;
  let brightness = max(hdr.r, max(hdr.g, hdr.b));
  var soft = brightness - threshold + knee;
  soft = clamp(soft, 0.0, 2.0 * knee);
  soft = (soft * soft) / (4.0 * knee + 1e-5);
  let contribution = max(soft, brightness - threshold) / max(brightness, 1e-5);

  return vec4<f32>(hdr * max(contribution, 0.0), 1.0);
}
`;

export const POST_BLOOM_BLUR_WGSL = /* wgsl */ `
${FULLSCREEN_VS}

struct BlurParams {
  direction: vec4<f32>, // xy = step in UV space
};

@group(0) @binding(0) var<uniform> blur: BlurParams;
@group(0) @binding(1) var srcTex: texture_2d<f32>;
@group(0) @binding(2) var linSampler: sampler;

@fragment
fn fs_bloom_blur(in: FullscreenOut) -> @location(0) vec4<f32> {
  let step = blur.direction.xy;
  var acc = textureSampleLevel(srcTex, linSampler, in.uv, 0.0).rgb * 0.227027;

  acc += textureSampleLevel(srcTex, linSampler, clamp(in.uv + step * 1.384615, vec2<f32>(0.0), vec2<f32>(1.0)), 0.0).rgb * 0.316216;
  acc += textureSampleLevel(srcTex, linSampler, clamp(in.uv - step * 1.384615, vec2<f32>(0.0), vec2<f32>(1.0)), 0.0).rgb * 0.316216;

  acc += textureSampleLevel(srcTex, linSampler, clamp(in.uv + step * 3.230769, vec2<f32>(0.0), vec2<f32>(1.0)), 0.0).rgb * 0.070270;
  acc += textureSampleLevel(srcTex, linSampler, clamp(in.uv - step * 3.230769, vec2<f32>(0.0), vec2<f32>(1.0)), 0.0).rgb * 0.070270;

  return vec4<f32>(acc, 1.0);
}
`;

export const POST_COMPOSITE_WGSL = /* wgsl */ `
${FULLSCREEN_VS}
${POST_PARAMS_STRUCT}

@group(0) @binding(0) var<uniform> params: PostParams;
@group(0) @binding(1) var hdrReflectTex: texture_2d<f32>;
@group(0) @binding(2) var bloomTex: texture_2d<f32>;
@group(0) @binding(3) var depthTex: texture_depth_2d;
@group(0) @binding(4) var linSampler: sampler;

fn acesFilmic(x: vec3<f32>) -> vec3<f32> {
  let a = 2.51;
  let b = 0.03;
  let c = 2.43;
  let d = 0.59;
  let e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), vec3<f32>(0.0), vec3<f32>(1.0));
}

@fragment
fn fs_composite(in: FullscreenOut) -> @location(0) vec4<f32> {
  let uv = in.uv;
  let dims = vec2<f32>(textureDimensions(depthTex));
  let pixelCoord = vec2<i32>(clamp(uv * dims, vec2<f32>(0.0), dims - vec2<f32>(1.0)));
  let depth = textureLoad(depthTex, pixelCoord, 0);

  var hdrColor = textureSampleLevel(hdrReflectTex, linSampler, uv, 0.0).rgb;

  // 1. Velocity Motion Blur (Camera PrevViewProj Reprojection + Spinning Cube Rotational Tangential Velocity)
  if (params.effectFlags.z > 0.5) {
    let worldPos = reconstructWorldPos(uv, depth, params.invViewProj);

    // Camera-based screen-space reprojection velocity
    let prevCamUVD = worldToUVDepth(worldPos, params.prevViewProj);
    var vel = (uv - prevCamUVD.xy) * 0.85;

    // Rotational object velocity for the spinning hero cube centered at [0, camPos.w, 0]
    let spinY = params.extraParams.y;
    let relPos = worldPos - vec3<f32>(0.0, params.camPos.w, 0.0);
    let onCube = depth < 0.99985 && worldPos.y > 0.18 && abs(worldPos.x) < 2.2 && abs(worldPos.z) < 2.2 && worldPos.y < 4.2;
    if (onCube && abs(spinY) > 0.001) {
      let tangentVel = vec3<f32>(relPos.z * spinY, 0.0, -relPos.x * spinY);
      let prevObjWorld = worldPos - tangentVel * 0.055;
      let prevObjUVD = worldToUVDepth(prevObjWorld, params.viewProj);
      vel += (uv - prevObjUVD.xy);
    }

    let strength = params.effectFlags.w;
    vel *= strength;

    let velLen = length(vel);
    if (velLen > 0.0004) {
      let maxSpeed = 0.032;
      if (velLen > maxSpeed) {
        vel *= maxSpeed / velLen;
      }

      var blurSum = hdrColor * 0.20;
      var weightSum = 0.20;
      for (var s = 1; s <= 8; s = s + 1) {
        let t = (f32(s) / 8.0 - 0.5) * 1.4;
        let sampleUV = clamp(uv + vel * t, vec2<f32>(0.001), vec2<f32>(0.999));
        let w = 1.0 - abs(f32(s) - 4.5) * 0.12;
        blurSum += textureSampleLevel(hdrReflectTex, linSampler, sampleUV, 0.0).rgb * w;
        weightSum += w;
      }
      hdrColor = blurSum / weightSum;
    }
  }

  // 2. Additive Multi-Pass HDR Bloom
  if (params.effectFlags.y > 0.5) {
    let bloom = textureSampleLevel(bloomTex, linSampler, uv, 0.0).rgb;
    hdrColor += bloom * params.extraParams.w;
  }

  // 3. Subtle Cinematic Lens Vignette (gentle framing on wide desktop canvas)
  let centered = uv - vec2<f32>(0.5, 0.5);
  let vig = 1.0 - dot(centered, centered) * 0.26;
  hdrColor *= clamp(vig, 0.72, 1.0);

  // 4. ACES Filmic Tone Mapping + Gamma 2.2 -> LDR (ready for FXAA)
  var mapped = acesFilmic(max(hdrColor, vec3<f32>(0.0)));
  mapped = pow(mapped, vec3<f32>(1.0 / 2.2));

  return vec4<f32>(clamp(mapped, vec3<f32>(0.0), vec3<f32>(1.0)), 1.0);
}
`;

export const POST_FXAA_WGSL = /* wgsl */ `
${FULLSCREEN_VS}
${POST_PARAMS_STRUCT}

@group(0) @binding(0) var<uniform> params: PostParams;
@group(0) @binding(1) var ldrTex: texture_2d<f32>;
@group(0) @binding(2) var linSampler: sampler;

fn rgbToLuma(c: vec3<f32>) -> f32 {
  return dot(c, vec3<f32>(0.299, 0.587, 0.114));
}

@fragment
fn fs_fxaa(in: FullscreenOut) -> @location(0) vec4<f32> {
  let uv = in.uv;
  let rgbM = textureSampleLevel(ldrTex, linSampler, uv, 0.0).rgb;

  if (params.extraParams.x < 0.5) {
    return vec4<f32>(rgbM, 1.0);
  }

  let px = params.texelInfo.xy;
  let rgbN = textureSampleLevel(ldrTex, linSampler, clamp(uv + vec2<f32>(0.0, -px.y), vec2<f32>(0.0), vec2<f32>(1.0)), 0.0).rgb;
  let rgbS = textureSampleLevel(ldrTex, linSampler, clamp(uv + vec2<f32>(0.0,  px.y), vec2<f32>(0.0), vec2<f32>(1.0)), 0.0).rgb;
  let rgbE = textureSampleLevel(ldrTex, linSampler, clamp(uv + vec2<f32>( px.x, 0.0), vec2<f32>(0.0), vec2<f32>(1.0)), 0.0).rgb;
  let rgbW = textureSampleLevel(ldrTex, linSampler, clamp(uv + vec2<f32>(-px.x, 0.0), vec2<f32>(0.0), vec2<f32>(1.0)), 0.0).rgb;

  let lumaM = rgbToLuma(rgbM);
  let lumaN = rgbToLuma(rgbN);
  let lumaS = rgbToLuma(rgbS);
  let lumaE = rgbToLuma(rgbE);
  let lumaW = rgbToLuma(rgbW);

  let rangeMin = min(lumaM, min(min(lumaN, lumaS), min(lumaE, lumaW)));
  let rangeMax = max(lumaM, max(max(lumaN, lumaS), max(lumaE, lumaW)));
  let range = rangeMax - rangeMin;

  if (range < max(0.0312, rangeMax * 0.125)) {
    return vec4<f32>(rgbM, 1.0);
  }

  let lumaNW = rgbToLuma(textureSampleLevel(ldrTex, linSampler, clamp(uv + vec2<f32>(-px.x, -px.y), vec2<f32>(0.0), vec2<f32>(1.0)), 0.0).rgb);
  let lumaNE = rgbToLuma(textureSampleLevel(ldrTex, linSampler, clamp(uv + vec2<f32>( px.x, -px.y), vec2<f32>(0.0), vec2<f32>(1.0)), 0.0).rgb);
  let lumaSW = rgbToLuma(textureSampleLevel(ldrTex, linSampler, clamp(uv + vec2<f32>(-px.x,  px.y), vec2<f32>(0.0), vec2<f32>(1.0)), 0.0).rgb);
  let lumaSE = rgbToLuma(textureSampleLevel(ldrTex, linSampler, clamp(uv + vec2<f32>( px.x,  px.y), vec2<f32>(0.0), vec2<f32>(1.0)), 0.0).rgb);

  let lumaNS = lumaN + lumaS;
  let lumaWE = lumaW + lumaE;
  let lumaCorners = (lumaNW + lumaNE + lumaSW + lumaSE);

  // Sub-pixel aliasing blend factor
  let subpixRcpRange = 1.0 / range;
  let subpixNSWE = lumaNS + lumaWE;
  let lumaAvg = (2.0 * subpixNSWE + lumaCorners) * (1.0 / 12.0);
  let subpixA = clamp(abs(lumaAvg - lumaM) * subpixRcpRange, 0.0, 1.0);
  let subpixB = (-2.0 * subpixA + 3.0) * subpixA * subpixA;
  let subpixBlend = subpixB * subpixB * 0.75;

  // Edge orientation detection (horizontal vs vertical)
  let edgeH = abs(-2.0 * lumaW + (lumaNW + lumaSW)) +
              abs(-2.0 * lumaM + lumaNS) * 2.0 +
              abs(-2.0 * lumaE + (lumaNE + lumaSE));
  let edgeV = abs(-2.0 * lumaN + (lumaNW + lumaNE)) +
              abs(-2.0 * lumaM + lumaWE) * 2.0 +
              abs(-2.0 * lumaS + (lumaSW + lumaSE));
  let isHorz = edgeH >= edgeV;

  let luma1 = select(lumaW, lumaN, isHorz);
  let luma2 = select(lumaE, lumaS, isHorz);
  let grad1 = luma1 - lumaM;
  let grad2 = luma2 - lumaM;
  let is1Steeper = abs(grad1) >= abs(grad2);

  let stepLength = select(px.x, px.y, isHorz) * select(1.0, -1.0, is1Steeper);
  let gradientScaled = 0.25 * max(abs(grad1), abs(grad2));
  let lumaLocalAvg = 0.5 * (select(luma2, luma1, is1Steeper) + lumaM);

  var posB = uv;
  if (isHorz) {
    posB.y += stepLength * 0.5;
  } else {
    posB.x += stepLength * 0.5;
  }

  let offNP = select(vec2<f32>(0.0, px.y), vec2<f32>(px.x, 0.0), isHorz);
  var posN = posB - offNP;
  var posP = posB + offNP;
  var lumaEndN = rgbToLuma(textureSampleLevel(ldrTex, linSampler, clamp(posN, vec2<f32>(0.0), vec2<f32>(1.0)), 0.0).rgb) - lumaLocalAvg;
  var lumaEndP = rgbToLuma(textureSampleLevel(ldrTex, linSampler, clamp(posP, vec2<f32>(0.0), vec2<f32>(1.0)), 0.0).rgb) - lumaLocalAvg;

  var doneN = abs(lumaEndN) >= gradientScaled;
  var doneP = abs(lumaEndP) >= gradientScaled;

  for (var i = 0; i < 4; i = i + 1) {
    if (!doneN) {
      posN -= offNP * 1.5;
      lumaEndN = rgbToLuma(textureSampleLevel(ldrTex, linSampler, clamp(posN, vec2<f32>(0.0), vec2<f32>(1.0)), 0.0).rgb) - lumaLocalAvg;
      doneN = abs(lumaEndN) >= gradientScaled;
    }
    if (!doneP) {
      posP += offNP * 1.5;
      lumaEndP = rgbToLuma(textureSampleLevel(ldrTex, linSampler, clamp(posP, vec2<f32>(0.0), vec2<f32>(1.0)), 0.0).rgb) - lumaLocalAvg;
      doneP = abs(lumaEndP) >= gradientScaled;
    }
  }

  let dstN = select(uv.y - posN.y, uv.x - posN.x, isHorz);
  let dstP = select(posP.y - uv.y, posP.x - uv.x, isHorz);
  let goodSpanN = (lumaEndN < 0.0) != ((lumaM - lumaLocalAvg) < 0.0);
  let goodSpanP = (lumaEndP < 0.0) != ((lumaM - lumaLocalAvg) < 0.0);
  let spanLength = max(dstN + dstP, 1e-5);
  let dstMin = min(dstN, dstP);
  let isDirN = dstN < dstP;
  let goodSpan = select(goodSpanP, goodSpanN, isDirN);

  let pixelOffset = select(0.0, 0.5 - dstMin / spanLength, goodSpan);
  let finalOffset = max(pixelOffset, subpixBlend);

  var finalUV = uv;
  if (isHorz) {
    finalUV.y += finalOffset * stepLength;
  } else {
    finalUV.x += finalOffset * stepLength;
  }

  let aaColor = textureSampleLevel(ldrTex, linSampler, clamp(finalUV, vec2<f32>(0.0), vec2<f32>(1.0)), 0.0).rgb;
  return vec4<f32>(aaColor, 1.0);
}
`;
