/**
 * Destroyer Engine - Modular Low-Poly Whole City Builder
 * Builds mobile-friendly instanced city districts surrounding the Business Towers:
 * - Asphalt Streets, Avenues, Concrete Sidewalks, Crosswalks, Road Stripes & Streetlamps
 * - Small Houses (cozy single-story cottages with pitched gable roofs & front porches)
 * - Living Houses (2-story enterable residential homes & balconies with furnished interiors)
 * - Gas Stations (forecourt canopy, 4 columns, 4 fuel pumps, neon totem, enterable mini-mart)
 * Every structural wall, roof, column, curb, pump, and furniture piece includes a 1:1 rotated AABB collider.
 */

import { FlatMaterial, MinimapLandmark } from '../core/Types';
import { ParsedGLBPrimitive } from './GLBLoader';
import { BuildingColliderSpec, ProceduralModels } from './ProceduralModels';

export interface CityMeshDef {
  key: string;
  prim: ParsedGLBPrimitive;
  defaultMaterial: FlatMaterial;
  boundingRadius: number;
}

export interface CityPlacement {
  meshKey: string;
  materialKey?: string;
  position: [number, number, number];
  rotationY: number;
  scale?: [number, number, number];
  name: string;
  sphereRadius: number;
  animTag?: 'ferris_wheel' | 'ferris_gondola' | 'carousel_deck' | 'drop_tower_car';
  animPivot?: [number, number, number];
  animPhase?: number;
}

export interface CityMaterialDef {
  key: string;
  material: FlatMaterial;
}

export interface CityCarSpawn {
  id: string;
  name: string;
  position: [number, number, number];
  rotationY: number;
  paintMat: string;
  sector?: 'NORTH' | 'SOUTH';
  alwaysPatrol?: boolean;
  isTraffic?: boolean;
  trafficAxis?: 'x' | 'z';
  trafficDir?: 1 | -1;
}

export interface CityCCTVCamSpawn {
  id: string;
  name: string;
  pos: [number, number, number];
  baseRotY: number;
  mountType: 'wall' | 'pole';
}

export interface CityCloudSpawn {
  meshKey: 'cloud_cluster_a' | 'cloud_cluster_b' | 'cloud_cluster_c';
  name: string;
  x: number;
  y: number;
  z: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  rotationY: number;
  speed: number;
  radius: number;
}

export interface CityBillboardSpawn {
  id: string;
  name: string;
  position: [number, number, number];
  rotationY: number;
}

export interface CityGarbageSpawn {
  id: string;
  name: string;
  kind: 'bag' | 'crate';
  position: [number, number, number];
  rotationY: number;
}

export interface CitySemaphoreSpawn {
  id: string;
  name: string;
  avIdx: number;
  stIdx: number;
  avZ: number;
  stX: number;
  phaseOffset: number;
  cycleSeconds: number;
}

export interface StadiumPlayerSpawn {
  homeX: number;
  homeZ: number;
  team: 'HOME' | 'AWAY';
  isKeeper: boolean;
}

export interface StadiumMatchData {
  center: [number, number, number];
  halfW: number;
  halfL: number;
  goalHalfW: number;
  northGoalZ: number;
  southGoalZ: number;
  ballStart: [number, number, number];
  players: StadiumPlayerSpawn[];
}

export interface CityWorldData {
  meshes: CityMeshDef[];
  materials: CityMaterialDef[];
  placements: CityPlacement[];
  colliders: BuildingColliderSpec[];
  cars: CityCarSpawn[];
  policeCars: CityCarSpawn[];
  cctvCameras: CityCCTVCamSpawn[];
  semaphores: CitySemaphoreSpawn[];
  billboards: CityBillboardSpawn[];
  garbageSpawns: CityGarbageSpawn[];
  clouds: CityCloudSpawn[];
  landmarks: MinimapLandmark[];
  stadiumMatch: StadiumMatchData;
  gunShopCounterPos: [number, number, number];
  policeJailCellPos: [number, number, number];
  maxPrisonCellPos: [number, number, number];
  propSpawns: {
    kind: 'crate' | 'barrel' | 'octacrate' | 'cone' | 'bin';
    name: string;
    pos: [number, number, number];
    mass: number;
    restitution: number;
  }[];
}

export class CityBuilder {
  private static createBoxMesh(
    name: string,
    center: [number, number, number],
    size: [number, number, number]
  ): ParsedGLBPrimitive {
    const prim = ProceduralModels.createBoxPrimitive(center, size, name);
    const rad =
      Math.hypot(
        Math.abs(center[0]) + size[0],
        Math.abs(center[1]) + size[1],
        Math.abs(center[2]) + size[2]
      ) + 0.5;
    return { ...prim, boundingRadius: rad };
  }

  private static createFerrisWheelRimMesh(name: string, radius: number, spokes = 12): ParsedGLBPrimitive {
    const boxes: { center: [number, number, number]; size: [number, number, number] }[] = [];
    // Dual Z rims + 12 perimeter ring chords + 12 radial spokes (XY plane rotated slightly or thin X=0.22 thickness on wheel Z-axis)
    // Wheel spins around X-axis? Or faces street along Z-axis (rotates in XY or YZ plane). Let's spin around Z-axis (so X-Y wheel plane!)
    const segs = spokes;
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      const midA = (a0 + a1) * 0.5;
      const rx = Math.cos(a0) * radius;
      const ry = Math.sin(a0) * radius;
      // Radial strut approximated with stacked boxes along spoke direction (two rings: inner + outer)
      boxes.push({ center: [rx * 0.5, ry * 0.5, -0.85], size: [0.16 + Math.abs(rx) * 0.45, 0.16 + Math.abs(ry) * 0.45, 0.08] });
      boxes.push({ center: [rx * 0.5, ry * 0.5, 0.85], size: [0.16 + Math.abs(rx) * 0.45, 0.16 + Math.abs(ry) * 0.45, 0.08] });
      // Rim chord segment nodes + crossbars
      const cx = Math.cos(midA) * radius;
      const cy = Math.sin(midA) * radius;
      boxes.push({ center: [cx, cy, -0.85], size: [1.5, 0.25, 0.14] });
      boxes.push({ center: [cx, cy, 0.85], size: [1.5, 0.25, 0.14] });
      boxes.push({ center: [rx, ry, 0], size: [0.14, 0.14, 0.92] }); // Gondola crossbar axle
    }
    // Central hub drum
    boxes.push({ center: [0, 0, 0], size: [1.1, 1.1, 1.15] });
    const prim = ProceduralModels.combineBoxes(boxes, name);
    return { ...prim, boundingRadius: radius + 2.5 };
  }

  private static createSoccerBallMesh(name: string, radius = 0.28): ParsedGLBPrimitive {
    const latSegs = 8;
    const lonSegs = 12;
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    for (let y = 0; y <= latSegs; y++) {
      const v = y / latSegs;
      const theta = v * Math.PI;
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);
      for (let x = 0; x <= lonSegs; x++) {
        const u = x / lonSegs;
        const phi = u * Math.PI * 2;
        const nx = sinT * Math.cos(phi);
        const ny = cosT;
        const nz = sinT * Math.sin(phi);
        positions.push(nx * radius, ny * radius, nz * radius);
        normals.push(nx, ny, nz);
        uvs.push(u, v);
      }
    }
    for (let y = 0; y < latSegs; y++) {
      for (let x = 0; x < lonSegs; x++) {
        const a = y * (lonSegs + 1) + x;
        const b = a + lonSegs + 1;
        indices.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    return {
      name,
      positions: new Float32Array(positions),
      normals: new Float32Array(normals),
      uvs: new Float32Array(uvs),
      indices: new Uint32Array(indices),
      boundingRadius: radius + 0.15,
    };
  }

  /**
   * Builds a double-sided billboard screen box with upright canvas-aligned UVs (v=0 at top, v=1 at bottom)
   * so dynamic WANTED posters & city ads render crisp and un-inverted.
   */
  private static createBillboardScreenMesh(
    name: string,
    centerY: number,
    halfW: number,
    halfH: number,
    halfD: number
  ): ParsedGLBPrimitive {
    const positions = new Float32Array([
      // Front (+Z): bottom-left, bottom-right, top-right, top-left
      -halfW, centerY - halfH, halfD,
       halfW, centerY - halfH, halfD,
       halfW, centerY + halfH, halfD,
      -halfW, centerY + halfH, halfD,
      // Back (-Z): bottom-right(-X?), looking from -Z: right=+X is left edge, left=-X is right edge
       halfW, centerY - halfH, -halfD,
      -halfW, centerY - halfH, -halfD,
      -halfW, centerY + halfH, -halfD,
       halfW, centerY + halfH, -halfD,
    ]);
    const normals = new Float32Array([
      0, 0, 1,  0, 0, 1,  0, 0, 1,  0, 0, 1,
      0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1,
    ]);
    // Canvas top is row 0 (v=0), canvas bottom is row H (v=1); inset slightly from 1.0 so WGSL fract() never wraps
    const uvs = new Float32Array([
      0.002, 0.998,  0.998, 0.998,  0.998, 0.002,  0.002, 0.002,
      0.002, 0.998,  0.998, 0.998,  0.998, 0.002,  0.002, 0.002,
    ]);
    const indices = new Uint32Array([
      0, 1, 2,  0, 2, 3,
      4, 5, 6,  4, 6, 7,
    ]);
    return {
      name,
      positions,
      normals,
      uvs,
      indices,
      boundingRadius: Math.hypot(halfW, halfH, halfD) + 1.0,
    };
  }

  /**
   * Builds a genuine low-poly 3D triangular gable roof prism centered around [centerX, baseY, centerZ]
   * with outward normals (24 triangles total).
   */
  private static createGableRoofMesh(
    name: string,
    halfWidthX: number,
    baseY: number,
    peakHeight: number,
    halfDepthZ: number
  ): ParsedGLBPrimitive {
    const hw = halfWidthX;
    const hd = halfDepthZ;
    const topY = baseY + peakHeight;

    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    const pushTri = (
      a: [number, number, number],
      b: [number, number, number],
      c: [number, number, number]
    ) => {
      const abx = b[0] - a[0], aby = b[1] - a[1], abz = b[2] - a[2];
      const acx = c[0] - a[0], acy = c[1] - a[1], acz = c[2] - a[2];
      let nx = aby * acz - abz * acy;
      let ny = abz * acx - abx * acz;
      let nz = abx * acy - aby * acx;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len; ny /= len; nz /= len;

      const baseIdx = positions.length / 3;
      positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
      normals.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
      uvs.push(0, 0, 1, 0, 0.5, 1);
      indices.push(baseIdx, baseIdx + 1, baseIdx + 2);
    };

    const fl: [number, number, number] = [-hw, baseY, hd];
    const fr: [number, number, number] = [hw, baseY, hd];
    const bl: [number, number, number] = [-hw, baseY, -hd];
    const br: [number, number, number] = [hw, baseY, -hd];
    const fp: [number, number, number] = [0, topY, hd];
    const bp: [number, number, number] = [0, topY, -hd];

    // Front & Back gable triangles
    pushTri(fl, fr, fp);
    pushTri(br, bl, bp);

    // Left slope (fl, fp, bp, bl)
    pushTri(fl, fp, bp);
    pushTri(fl, bp, bl);

    // Right slope (fr, br, bp, fp)
    pushTri(fr, br, bp);
    pushTri(fr, bp, fp);

    // Bottom soffit cap
    pushTri(fl, bl, br);
    pushTri(fl, br, fr);

    return {
      name,
      positions: new Float32Array(positions),
      normals: new Float32Array(normals),
      uvs: new Float32Array(uvs),
      indices: new Uint32Array(indices),
      boundingRadius: Math.hypot(hw, topY, hd) + 0.5,
    };
  }

  /**
   * Generates a 3D prism sloped wedge (e.g. car windshield / fastback rear window)
   */
  private static createSlopedBlock(
    name: string,
    cx: number,
    yBot: number,
    yTop: number,
    zBotBack: number,
    zBotFront: number,
    zTopBack: number,
    zTopFront: number,
    halfW: number
  ): ParsedGLBPrimitive {
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    const pushQuad = (
      a: [number, number, number],
      b: [number, number, number],
      c: [number, number, number],
      d: [number, number, number]
    ) => {
      const abx = b[0] - a[0], aby = b[1] - a[1], abz = b[2] - a[2];
      const acx = c[0] - a[0], acy = c[1] - a[1], acz = c[2] - a[2];
      let nx = aby * acz - abz * acy;
      let ny = abz * acx - abx * acz;
      let nz = abx * acy - aby * acx;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len; ny /= len; nz /= len;

      const base = positions.length / 3;
      positions.push(
        a[0], a[1], a[2],
        b[0], b[1], b[2],
        c[0], c[1], c[2],
        d[0], d[1], d[2]
      );
      normals.push(nx, ny, nz, nx, ny, nz, nx, ny, nz, nx, ny, nz);
      uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
      indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    };

    const flb: [number, number, number] = [cx - halfW, yBot, zBotFront];
    const frb: [number, number, number] = [cx + halfW, yBot, zBotFront];
    const blb: [number, number, number] = [cx - halfW, yBot, zBotBack];
    const brb: [number, number, number] = [cx + halfW, yBot, zBotBack];

    const flt: [number, number, number] = [cx - halfW, yTop, zTopFront];
    const frt: [number, number, number] = [cx + halfW, yTop, zTopFront];
    const blt: [number, number, number] = [cx - halfW, yTop, zTopBack];
    const brt: [number, number, number] = [cx + halfW, yTop, zTopBack];

    pushQuad(flt, frt, brt, blt); // Roof
    pushQuad(flb, frb, frt, flt); // Sloped Front Windshield
    pushQuad(brb, blb, blt, brt); // Sloped Rear Window
    pushQuad(blb, flb, flt, blt); // Left Side
    pushQuad(frb, brb, brt, frt); // Right Side
    pushQuad(blb, brb, frb, flb); // Bottom

    return {
      name,
      positions: new Float32Array(positions),
      normals: new Float32Array(normals),
      uvs: new Float32Array(uvs),
      indices: new Uint32Array(indices),
      boundingRadius: Math.hypot(halfW, yTop, Math.max(Math.abs(zBotFront), Math.abs(zBotBack))) + 0.3,
    };
  }

  /**
   * Generates a horizontal X-aligned wheel cylinder mesh at specified positions & radius/width
   */
  private static createWheelsMesh(
    name: string,
    wheelCenters: [number, number, number][],
    radius: number,
    halfWidthX: number,
    segments = 14
  ): ParsedGLBPrimitive {
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (const [cx, cy, cz] of wheelCenters) {
      const startBase = positions.length / 3;
      // Outer tread cylinder ring
      for (let i = 0; i <= segments; i++) {
        const a = (i / segments) * Math.PI * 2;
        const ny = Math.sin(a);
        const nz = Math.cos(a);
        const py = cy + ny * radius;
        const pz = cz + nz * radius;
        positions.push(cx - halfWidthX, py, pz, cx + halfWidthX, py, pz);
        normals.push(0, ny, nz, 0, ny, nz);
        uvs.push(i / segments, 0, i / segments, 1);
      }
      for (let i = 0; i < segments; i++) {
        const b0 = startBase + i * 2;
        const b1 = b0 + 1;
        const n0 = b0 + 2;
        const n1 = b0 + 3;
        indices.push(b0, b1, n0, n0, b1, n1);
      }

      // Left & Right Wheel Sidewalls
      for (const side of [-1, 1] as const) {
        const capX = cx + side * halfWidthX;
        const cIdx = positions.length / 3;
        positions.push(capX, cy, cz);
        normals.push(side, 0, 0);
        uvs.push(0.5, 0.5);
        for (let i = 0; i <= segments; i++) {
          const a = (i / segments) * Math.PI * 2;
          const ny = Math.sin(a);
          const nz = Math.cos(a);
          positions.push(capX, cy + ny * radius, cz + nz * radius);
          normals.push(side, 0, 0);
          uvs.push(0.5 + 0.5 * nz, 0.5 + 0.5 * ny);
        }
        for (let i = 0; i < segments; i++) {
          const p1 = cIdx + 1 + i;
          const p2 = cIdx + 2 + i;
          if (side > 0) indices.push(cIdx, p1, p2);
          else indices.push(cIdx, p2, p1);
        }
      }
    }

    return {
      name,
      positions: new Float32Array(positions),
      normals: new Float32Array(normals),
      uvs: new Float32Array(uvs),
      indices: new Uint32Array(indices),
      boundingRadius: 2.5,
    };
  }

  private static mergePrimitives(prims: ParsedGLBPrimitive[], name: string): ParsedGLBPrimitive {
    let totalVerts = 0;
    let totalIdx = 0;
    for (const p of prims) {
      totalVerts += p.positions.length / 3;
      totalIdx += p.indices.length;
    }
    const positions = new Float32Array(totalVerts * 3);
    const normals = new Float32Array(totalVerts * 3);
    const uvs = new Float32Array(totalVerts * 2);
    const indices = new Uint32Array(totalIdx);

    let vOff = 0;
    let iOff = 0;
    let maxR = 1.0;
    for (const p of prims) {
      positions.set(p.positions, vOff * 3);
      normals.set(p.normals, vOff * 3);
      uvs.set(p.uvs, vOff * 2);
      for (let i = 0; i < p.indices.length; i++) {
        indices[iOff + i] = p.indices[i] + vOff;
      }
      vOff += p.positions.length / 3;
      iOff += p.indices.length;
      if (p.boundingRadius > maxR) maxR = p.boundingRadius;
    }

    return {
      name,
      positions,
      normals,
      uvs,
      indices,
      boundingRadius: maxR,
    };
  }

  /**
   * Transform a local collider box by world translation + Y rotation (exact AABB for 90-deg city grid angles)
   */
  private static transformCollider(
    prefix: string,
    spec: BuildingColliderSpec,
    pos: [number, number, number],
    rotY: number
  ): BuildingColliderSpec {
    const c = Math.cos(rotY);
    const s = Math.sin(rotY);
    const [lx, ly, lz] = spec.center;
    const [hx, hy, hz] = spec.size;

    const wx = pos[0] + lx * c + lz * s;
    const wy = pos[1] + ly;
    const wz = pos[2] - lx * s + lz * c;

    const rhx = Math.abs(hx * c) + Math.abs(hz * s);
    const rhz = Math.abs(hx * s) + Math.abs(hz * c);

    return {
      id: `${prefix}_${spec.id}`,
      name: `${prefix} ${spec.name}`,
      center: [wx, wy, wz],
      size: [rhx, hy, rhz],
      category: spec.category,
    };
  }

  static buildWholeCity(): CityWorldData {
    const meshes: CityMeshDef[] = [];
    const materials: CityMaterialDef[] = [];
    const placements: CityPlacement[] = [];
    const colliders: BuildingColliderSpec[] = [];

    const regMat = (key: string, material: FlatMaterial) => {
      materials.push({ key, material });
    };

    // ==================== 1. SHARED CHEAP CITY MATERIALS ====================
    regMat('asphalt', {
      baseColor: [0.085, 0.09, 0.105, 1.0],
      emissiveColor: [0, 0, 0, 0],
      roughness: 0.90,
      metallic: 0.02,
      ao: 1.0,
      alphaCutoff: 0.5,
      flags: 8,
    });
    regMat('sidewalk', {
      baseColor: [0.70, 0.72, 0.76, 1.0],
      emissiveColor: [0, 0, 0, 0],
      roughness: 0.80,
      metallic: 0.04,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('road_white', {
      baseColor: [0.95, 0.96, 0.98, 1.0],
      emissiveColor: [0.08, 0.08, 0.08, 0.12],
      roughness: 0.55,
      metallic: 0.0,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('road_yellow', {
      baseColor: [0.96, 0.76, 0.14, 1.0],
      emissiveColor: [0.12, 0.08, 0.0, 0.18],
      roughness: 0.55,
      metallic: 0.0,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('mand_sign_blue', {
      baseColor: [0.06, 0.30, 0.76, 1.0],
      emissiveColor: [0, 0, 0, 0],
      roughness: 0.38,
      metallic: 0.12,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('mand_sign_white', {
      baseColor: [0.95, 0.96, 0.98, 1.0],
      emissiveColor: [0, 0, 0, 0],
      roughness: 0.35,
      metallic: 0.05,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('lamp_pole', {
      baseColor: [0.22, 0.25, 0.29, 1.0],
      emissiveColor: [0, 0, 0, 0],
      roughness: 0.35,
      metallic: 0.85,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('lamp_glow', {
      baseColor: [1.0, 0.94, 0.78, 1.0],
      emissiveColor: [1.0, 0.88, 0.55, 1.3],
      roughness: 0.2,
      metallic: 0.1,
      ao: 1.0,
      alphaCutoff: 0.5,
    });

    // House walls (cream stucco, warm brick, cool blue-gray, sage plaster)
    regMat('wall_cream', {
      baseColor: [0.88, 0.84, 0.75, 1.0],
      emissiveColor: [0, 0, 0, 0],
      roughness: 0.78,
      metallic: 0.02,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('wall_sage', {
      baseColor: [0.68, 0.77, 0.70, 1.0],
      emissiveColor: [0, 0, 0, 0],
      roughness: 0.76,
      metallic: 0.02,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('wall_slate', {
      baseColor: [0.64, 0.70, 0.78, 1.0],
      emissiveColor: [0, 0, 0, 0],
      roughness: 0.74,
      metallic: 0.05,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('wall_terracotta', {
      baseColor: [0.80, 0.58, 0.48, 1.0],
      emissiveColor: [0, 0, 0, 0],
      roughness: 0.78,
      metallic: 0.02,
      ao: 1.0,
      alphaCutoff: 0.5,
    });

    // Roofs & Trim
    regMat('roof_terracotta', {
      baseColor: [0.66, 0.28, 0.20, 1.0],
      emissiveColor: [0, 0, 0, 0],
      roughness: 0.72,
      metallic: 0.05,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('roof_slate', {
      baseColor: [0.24, 0.28, 0.34, 1.0],
      emissiveColor: [0, 0, 0, 0],
      roughness: 0.65,
      metallic: 0.15,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('wood_door', {
      baseColor: [0.42, 0.24, 0.14, 1.0],
      emissiveColor: [0, 0, 0, 0],
      roughness: 0.62,
      metallic: 0.05,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('window_warm', {
      baseColor: [0.55, 0.74, 0.88, 1.0],
      emissiveColor: [0.45, 0.38, 0.22, 0.35],
      roughness: 0.15,
      metallic: 0.8,
      ao: 1.0,
      alphaCutoff: 0.5,
    });

    // Gas Station Materials
    regMat('gas_canopy', {
      baseColor: [0.92, 0.94, 0.97, 1.0],
      emissiveColor: [0.06, 0.08, 0.12, 0.2],
      roughness: 0.32,
      metallic: 0.55,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('gas_brand_red', {
      baseColor: [0.88, 0.16, 0.18, 1.0],
      emissiveColor: [0.45, 0.06, 0.06, 0.55],
      roughness: 0.35,
      metallic: 0.25,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('gas_brand_cyan', {
      baseColor: [0.12, 0.76, 0.92, 1.0],
      emissiveColor: [0.05, 0.45, 0.58, 0.65],
      roughness: 0.28,
      metallic: 0.3,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('tree_foliage', {
      baseColor: [0.22, 0.52, 0.24, 1.0],
      emissiveColor: [0, 0, 0, 0],
      roughness: 0.85,
      metallic: 0.02,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('sofa_fabric', {
      baseColor: [0.26, 0.38, 0.52, 1.0],
      emissiveColor: [0, 0, 0, 0],
      roughness: 0.85,
      metallic: 0.02,
      ao: 1.0,
      alphaCutoff: 0.5,
    });

    // Urban Mid-Rise Towers & Shops Materials
    regMat('tower_glass_blue', {
      baseColor: [0.22, 0.34, 0.46, 1.0],
      emissiveColor: [0.05, 0.10, 0.18, 0.2],
      roughness: 0.14,
      metallic: 0.85,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('tower_stone_gray', {
      baseColor: [0.56, 0.58, 0.62, 1.0],
      emissiveColor: [0, 0, 0, 0],
      roughness: 0.70,
      metallic: 0.12,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('tower_stone_tan', {
      baseColor: [0.72, 0.66, 0.56, 1.0],
      emissiveColor: [0, 0, 0, 0],
      roughness: 0.72,
      metallic: 0.08,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('shop_awning_green', {
      baseColor: [0.16, 0.58, 0.38, 1.0],
      emissiveColor: [0, 0, 0, 0],
      roughness: 0.55,
      metallic: 0.05,
      ao: 1.0,
      alphaCutoff: 0.5,
    });

    // Automotive Car Materials
    regMat('car_paint_crimson', {
      baseColor: [0.86, 0.12, 0.16, 1.0],
      emissiveColor: [0.04, 0.0, 0.0, 0.1],
      roughness: 0.18,
      metallic: 0.82,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('car_paint_cobalt', {
      baseColor: [0.12, 0.44, 0.88, 1.0],
      emissiveColor: [0.0, 0.02, 0.06, 0.1],
      roughness: 0.18,
      metallic: 0.82,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('car_paint_silver', {
      baseColor: [0.78, 0.82, 0.87, 1.0],
      emissiveColor: [0, 0, 0, 0],
      roughness: 0.22,
      metallic: 0.88,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('car_paint_taxi', {
      baseColor: [0.96, 0.76, 0.10, 1.0],
      emissiveColor: [0.06, 0.04, 0.0, 0.1],
      roughness: 0.22,
      metallic: 0.55,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('car_paint_emerald', {
      baseColor: [0.10, 0.62, 0.36, 1.0],
      emissiveColor: [0, 0.02, 0.01, 0.1],
      roughness: 0.20,
      metallic: 0.80,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('car_paint_pearl', {
      baseColor: [0.93, 0.94, 0.96, 1.0],
      emissiveColor: [0, 0, 0, 0],
      roughness: 0.18,
      metallic: 0.72,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('car_paint_graphite', {
      baseColor: [0.22, 0.24, 0.28, 1.0],
      emissiveColor: [0, 0, 0, 0],
      roughness: 0.28,
      metallic: 0.84,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('car_paint_orange', {
      baseColor: [0.95, 0.40, 0.10, 1.0],
      emissiveColor: [0.05, 0.01, 0.0, 0.1],
      roughness: 0.18,
      metallic: 0.78,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('car_paint_navy', {
      baseColor: [0.12, 0.20, 0.42, 1.0],
      emissiveColor: [0, 0, 0, 0],
      roughness: 0.22,
      metallic: 0.82,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('wreck_fire_mat', {
      baseColor: [1.0, 0.58, 0.10, 1.0],
      emissiveColor: [3.2, 0.95, 0.12, 1.0],
      roughness: 0.35,
      metallic: 0.0,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('wreck_smoke_mat', {
      baseColor: [0.10, 0.10, 0.11, 0.88],
      emissiveColor: [0.06, 0.03, 0.01, 0.2],
      roughness: 0.96,
      metallic: 0.0,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('prop_mat_leather', {
      baseColor: [0.36, 0.20, 0.10, 1.0],
      emissiveColor: [0, 0, 0, 0],
      roughness: 0.65,
      metallic: 0.15,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('prop_mat_backpack', {
      baseColor: [0.90, 0.30, 0.16, 1.0],
      emissiveColor: [0, 0, 0, 0],
      roughness: 0.72,
      metallic: 0.05,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('prop_mat_cap', {
      baseColor: [0.88, 0.14, 0.18, 1.0],
      emissiveColor: [0, 0, 0, 0],
      roughness: 0.70,
      metallic: 0.05,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('prop_mat_shades', {
      baseColor: [0.07, 0.08, 0.11, 1.0],
      emissiveColor: [0.02, 0.04, 0.08, 0.2],
      roughness: 0.12,
      metallic: 0.85,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('prop_mat_coffee', {
      baseColor: [0.94, 0.90, 0.82, 1.0],
      emissiveColor: [0, 0, 0, 0],
      roughness: 0.60,
      metallic: 0.05,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('prop_mat_hardhat', {
      baseColor: [0.98, 0.80, 0.08, 1.0],
      emissiveColor: [0.04, 0.03, 0.0, 0.1],
      roughness: 0.28,
      metallic: 0.15,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('prop_mat_wrench', {
      baseColor: [0.74, 0.78, 0.84, 1.0],
      emissiveColor: [0, 0, 0, 0],
      roughness: 0.25,
      metallic: 0.92,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('prop_mat_headphones', {
      baseColor: [0.16, 0.76, 0.96, 1.0],
      emissiveColor: [0.04, 0.24, 0.35, 0.45],
      roughness: 0.32,
      metallic: 0.55,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('car_glass_tint', {
      baseColor: [0.10, 0.16, 0.24, 1.0],
      emissiveColor: [0.03, 0.06, 0.10, 0.2],
      roughness: 0.08,
      metallic: 0.90,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('car_rubber_tire', {
      baseColor: [0.08, 0.08, 0.09, 1.0],
      emissiveColor: [0, 0, 0, 0],
      roughness: 0.92,
      metallic: 0.04,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('car_chrome_alloy', {
      baseColor: [0.84, 0.86, 0.90, 1.0],
      emissiveColor: [0, 0, 0, 0],
      roughness: 0.20,
      metallic: 0.95,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('car_headlight', {
      baseColor: [1.0, 0.98, 0.90, 1.0],
      emissiveColor: [1.0, 0.96, 0.82, 2.2],
      roughness: 0.12,
      metallic: 0.2,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('car_taillight', {
      baseColor: [0.95, 0.08, 0.08, 1.0],
      emissiveColor: [0.95, 0.08, 0.08, 1.6],
      roughness: 0.18,
      metallic: 0.2,
      ao: 1.0,
      alphaCutoff: 0.5,
    });

    // Police Cruiser, Precinct, CCTV & Citizen Mobile Phone Materials
    regMat('police_black', {
      baseColor: [0.06, 0.08, 0.12, 1.0],
      emissiveColor: [0, 0, 0, 0],
      roughness: 0.20,
      metallic: 0.78,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('police_white', {
      baseColor: [0.94, 0.96, 0.99, 1.0],
      emissiveColor: [0, 0, 0, 0],
      roughness: 0.22,
      metallic: 0.45,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('police_light_red', {
      baseColor: [1.0, 0.12, 0.14, 1.0],
      emissiveColor: [1.0, 0.12, 0.14, 2.4],
      roughness: 0.14,
      metallic: 0.1,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('police_light_blue', {
      baseColor: [0.12, 0.48, 1.0, 1.0],
      emissiveColor: [0.12, 0.52, 1.0, 2.5],
      roughness: 0.14,
      metallic: 0.1,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('police_sign_blue', {
      baseColor: [0.14, 0.46, 0.95, 1.0],
      emissiveColor: [0.08, 0.36, 0.90, 1.2],
      roughness: 0.25,
      metallic: 0.35,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('cctv_body', {
      baseColor: [0.84, 0.87, 0.92, 1.0],
      emissiveColor: [0, 0, 0, 0],
      roughness: 0.32,
      metallic: 0.65,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('cctv_lens', {
      baseColor: [0.06, 0.08, 0.12, 1.0],
      emissiveColor: [0.02, 0.06, 0.10, 0.25],
      roughness: 0.10,
      metallic: 0.92,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('cctv_led', {
      baseColor: [1.0, 0.15, 0.15, 1.0],
      emissiveColor: [1.0, 0.10, 0.10, 2.2],
      roughness: 0.15,
      metallic: 0.1,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('phone_screen', {
      baseColor: [0.18, 0.72, 1.0, 1.0],
      emissiveColor: [0.16, 0.68, 1.0, 1.8],
      roughness: 0.12,
      metallic: 0.35,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    // Gun Shop, Max Security Prison & Billboard Materials
    regMat('gunshop_wall', {
      baseColor: [0.22, 0.23, 0.27, 1.0],
      emissiveColor: [0, 0, 0, 0],
      roughness: 0.78,
      metallic: 0.20,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('gunshop_red', {
      baseColor: [0.85, 0.14, 0.12, 1.0],
      emissiveColor: [0.75, 0.12, 0.08, 1.15],
      roughness: 0.28,
      metallic: 0.25,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('gun_metal', {
      baseColor: [0.14, 0.16, 0.19, 1.0],
      emissiveColor: [0, 0, 0, 0],
      roughness: 0.30,
      metallic: 0.88,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('gun_pad_glow', {
      baseColor: [0.12, 0.90, 0.52, 1.0],
      emissiveColor: [0.10, 0.88, 0.45, 1.8],
      roughness: 0.22,
      metallic: 0.20,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('prison_concrete', {
      baseColor: [0.36, 0.37, 0.39, 1.0],
      emissiveColor: [0, 0, 0, 0],
      roughness: 0.88,
      metallic: 0.08,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('prison_bars', {
      baseColor: [0.20, 0.24, 0.28, 1.0],
      emissiveColor: [0, 0, 0, 0],
      roughness: 0.34,
      metallic: 0.86,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('prison_beacon_amber', {
      baseColor: [1.0, 0.52, 0.08, 1.0],
      emissiveColor: [1.0, 0.48, 0.06, 2.3],
      roughness: 0.16,
      metallic: 0.15,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('billboard_steel', {
      baseColor: [0.16, 0.18, 0.22, 1.0],
      emissiveColor: [0, 0, 0, 0],
      roughness: 0.45,
      metallic: 0.82,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('prison_mattress', {
      baseColor: [0.80, 0.84, 0.88, 1.0],
      emissiveColor: [0, 0, 0, 0],
      roughness: 0.88,
      metallic: 0.02,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('prison_stainless', {
      baseColor: [0.76, 0.80, 0.85, 1.0],
      emissiveColor: [0, 0, 0, 0],
      roughness: 0.24,
      metallic: 0.92,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('prison_fence_wire', {
      baseColor: [0.58, 0.62, 0.68, 1.0],
      emissiveColor: [0, 0, 0, 0],
      roughness: 0.36,
      metallic: 0.85,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('cell_light_glow', {
      baseColor: [1.0, 0.94, 0.78, 1.0],
      emissiveColor: [1.0, 0.90, 0.68, 2.2],
      roughness: 0.18,
      metallic: 0.05,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('garbage_bag', {
      baseColor: [0.10, 0.12, 0.14, 1.0],
      emissiveColor: [0.02, 0.04, 0.02, 0.12],
      roughness: 0.68,
      metallic: 0.08,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('garbage_cardboard', {
      baseColor: [0.58, 0.45, 0.28, 1.0],
      emissiveColor: [0.04, 0.03, 0.01, 0.10],
      roughness: 0.90,
      metallic: 0.02,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('cloud_sky', {
      baseColor: [0.97, 0.98, 1.0, 1.0],
      emissiveColor: [0.06, 0.07, 0.09, 0.12],
      roughness: 0.96,
      metallic: 0.0,
      ao: 1.0,
      alphaCutoff: 0.5,
      flags: 16,
    });
    // Traffic Signal Semaphore Materials
    regMat('sem_housing', {
      baseColor: [0.10, 0.11, 0.13, 1.0],
      emissiveColor: [0, 0, 0, 0],
      roughness: 0.36,
      metallic: 0.78,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('sem_red_on', {
      baseColor: [1.0, 0.12, 0.08, 1.0],
      emissiveColor: [1.0, 0.08, 0.04, 3.2],
      roughness: 0.14,
      metallic: 0.05,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('sem_yellow_on', {
      baseColor: [1.0, 0.74, 0.06, 1.0],
      emissiveColor: [1.0, 0.68, 0.04, 3.0],
      roughness: 0.14,
      metallic: 0.05,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('sem_green_on', {
      baseColor: [0.06, 0.96, 0.34, 1.0],
      emissiveColor: [0.04, 1.0, 0.32, 3.2],
      roughness: 0.14,
      metallic: 0.05,
      ao: 1.0,
      alphaCutoff: 0.5,
    });

    // Parks, Memorial Cemetery, Starlight Luna Park & Metro Arena Football Stadium Materials
    regMat('park_grass', {
      baseColor: [0.22, 0.62, 0.26, 1.0],
      emissiveColor: [0, 0, 0, 0],
      roughness: 0.92,
      metallic: 0.0,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('cemetery_grass', {
      baseColor: [0.16, 0.36, 0.19, 1.0],
      emissiveColor: [0, 0, 0, 0],
      roughness: 0.95,
      metallic: 0.0,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('fountain_water', {
      baseColor: [0.18, 0.72, 0.92, 0.92],
      emissiveColor: [0.08, 0.42, 0.58, 0.65],
      roughness: 0.10,
      metallic: 0.35,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('flower_pink', {
      baseColor: [0.94, 0.34, 0.60, 1.0],
      emissiveColor: [0.20, 0.05, 0.12, 0.25],
      roughness: 0.78,
      metallic: 0.02,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('flower_gold', {
      baseColor: [0.96, 0.78, 0.16, 1.0],
      emissiveColor: [0.22, 0.16, 0.02, 0.25],
      roughness: 0.75,
      metallic: 0.02,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('granite_dark', {
      baseColor: [0.26, 0.28, 0.32, 1.0],
      emissiveColor: [0, 0, 0, 0],
      roughness: 0.85,
      metallic: 0.08,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('granite_light', {
      baseColor: [0.64, 0.66, 0.70, 1.0],
      emissiveColor: [0, 0, 0, 0],
      roughness: 0.78,
      metallic: 0.06,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('candle_glow', {
      baseColor: [1.0, 0.76, 0.28, 1.0],
      emissiveColor: [1.0, 0.65, 0.18, 2.4],
      roughness: 0.20,
      metallic: 0.0,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('cypress_dark', {
      baseColor: [0.10, 0.28, 0.14, 1.0],
      emissiveColor: [0, 0, 0, 0],
      roughness: 0.90,
      metallic: 0.02,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('carnival_red_white', {
      baseColor: [0.92, 0.18, 0.24, 1.0],
      emissiveColor: [0.28, 0.03, 0.05, 0.35],
      roughness: 0.42,
      metallic: 0.18,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('carnival_gold', {
      baseColor: [0.98, 0.78, 0.18, 1.0],
      emissiveColor: [0.52, 0.38, 0.05, 0.85],
      roughness: 0.28,
      metallic: 0.65,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('carnival_neon_pink', {
      baseColor: [1.0, 0.28, 0.76, 1.0],
      emissiveColor: [1.0, 0.22, 0.72, 2.2],
      roughness: 0.18,
      metallic: 0.15,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('carnival_neon_cyan', {
      baseColor: [0.18, 0.92, 1.0, 1.0],
      emissiveColor: [0.12, 0.88, 1.0, 2.2],
      roughness: 0.18,
      metallic: 0.15,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('stadium_turf', {
      baseColor: [0.16, 0.62, 0.24, 1.0],
      emissiveColor: [0.02, 0.08, 0.02, 0.15],
      roughness: 0.88,
      metallic: 0.0,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('stadium_chalk', {
      baseColor: [0.98, 0.99, 1.0, 1.0],
      emissiveColor: [0.18, 0.18, 0.20, 0.35],
      roughness: 0.75,
      metallic: 0.0,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('stadium_bleacher', {
      baseColor: [0.34, 0.37, 0.43, 1.0],
      emissiveColor: [0, 0, 0, 0],
      roughness: 0.78,
      metallic: 0.22,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('stadium_seat_red', {
      baseColor: [0.88, 0.16, 0.20, 1.0],
      emissiveColor: [0.06, 0.01, 0.01, 0.1],
      roughness: 0.45,
      metallic: 0.12,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('stadium_seat_blue', {
      baseColor: [0.16, 0.44, 0.92, 1.0],
      emissiveColor: [0.01, 0.04, 0.08, 0.1],
      roughness: 0.45,
      metallic: 0.12,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('stadium_floodlight', {
      baseColor: [1.0, 0.98, 0.92, 1.0],
      emissiveColor: [1.0, 0.96, 0.86, 2.8],
      roughness: 0.12,
      metallic: 0.1,
      ao: 1.0,
      alphaCutoff: 0.5,
    });
    regMat('ball_white', {
      baseColor: [0.96, 0.97, 0.99, 1.0],
      emissiveColor: [0.12, 0.14, 0.16, 0.35],
      roughness: 0.35,
      metallic: 0.05,
      ao: 1.0,
      alphaCutoff: 0.5,
    });

    const getMatDef = (key: string): FlatMaterial =>
      materials.find((m) => m.key === key)?.material ?? materials[0].material;

    const addMesh = (key: string, prim: ParsedGLBPrimitive, matKey: string) => {
      meshes.push({
        key,
        prim,
        defaultMaterial: getMatDef(matKey),
        boundingRadius: prim.boundingRadius,
      });
    };

    // ==================== 2. SHARED MODULAR CITY MESHES ====================
    // 2a. Street, Sidewalk, Crosswalk & Tree meshes (stacked cleanly above Ground Y=0.0)
    addMesh('road_1x1', CityBuilder.createBoxMesh('City_Road_Unit', [0, 0.03, 0], [0.5, 0.03, 0.5]), 'asphalt');
    addMesh('sidewalk_1x1', CityBuilder.createBoxMesh('City_Sidewalk_Unit', [0, 0.09, 0], [0.5, 0.09, 0.5]), 'sidewalk');
    addMesh('stripe_ew', CityBuilder.createBoxMesh('City_Lane_EW', [0, 0.066, 0], [1.6, 0.006, 0.12]), 'road_yellow');
    addMesh('stripe_ns', CityBuilder.createBoxMesh('City_Lane_NS', [0, 0.066, 0], [0.12, 0.006, 1.6]), 'road_yellow');
    addMesh('crosswalk_bar', CityBuilder.createBoxMesh('City_Crosswalk_Bar', [0, 0.067, 0], [0.30, 0.006, 1.45]), 'road_white');

    // Streetlamp (post + arm + glowing head centered at [0, 0, 0] extending toward +Z)
    addMesh(
      'lamp_post',
      ProceduralModels.combineBoxes(
        [
          { center: [0, 0.15, 0], size: [0.22, 0.15, 0.22] },
          { center: [0, 2.35, 0], size: [0.09, 2.2, 0.09] },
          { center: [0, 4.45, 0.45], size: [0.07, 0.07, 0.52] },
        ],
        'City_StreetLamp_Pole'
      ),
      'lamp_pole'
    );
    addMesh('lamp_bulb', CityBuilder.createBoxMesh('City_StreetLamp_Bulb', [0, 4.35, 0.82], [0.22, 0.07, 0.34]), 'lamp_glow');

    // Street Tree (low-poly trunk + layered canopy cubes)
    addMesh(
      'tree_trunk',
      CityBuilder.createBoxMesh('City_Tree_Trunk', [0, 1.1, 0], [0.22, 1.1, 0.22]),
      'wood_door'
    );
    addMesh(
      'tree_leaves',
      ProceduralModels.combineBoxes(
        [
          { center: [0, 2.75, 0], size: [1.35, 1.0, 1.35] },
          { center: [0, 3.85, 0], size: [0.95, 0.75, 0.95] },
        ],
        'City_Tree_Canopy'
      ),
      'tree_foliage'
    );

    // 2b. Small House Blueprint (8.4m wide x 7.0m deep, solid single-story home facing +Z)
    const smallHouseWalls: BuildingColliderSpec[] = [
      { id: 'floor_porch', name: 'Porch', center: [0, 0.08, 3.95], size: [1.9, 0.08, 0.55], category: 'floor' },
      { id: 'main_hull', name: 'Walls', center: [0, 1.65, 0], size: [4.2, 1.65, 3.5], category: 'wall' },
      { id: 'chimney', name: 'Chimney', center: [2.6, 3.8, -1.8], size: [0.42, 1.2, 0.42], category: 'wall' },
      { id: 'roof_cap', name: 'Roof Collider', center: [0, 4.0, 0], size: [4.55, 0.75, 3.85], category: 'wall' },
    ];
    addMesh(
      'small_house_body',
      ProceduralModels.combineBoxes(
        [
          { center: [0, 1.65, 0], size: [4.2, 1.65, 3.5] },
          { center: [2.6, 3.8, -1.8], size: [0.42, 1.2, 0.42] },
        ],
        'SmallHouse_Body'
      ),
      'wall_cream'
    );
    addMesh(
      'small_house_porch',
      CityBuilder.createBoxMesh('SmallHouse_Porch', [0, 0.08, 3.95], [1.9, 0.08, 0.55]),
      'sidewalk'
    );
    addMesh(
      'small_house_trim',
      ProceduralModels.combineBoxes(
        [
          { center: [0, 1.15, 3.53], size: [0.65, 1.05, 0.06] }, // Front door
          { center: [0, 0.14, 0], size: [4.26, 0.14, 3.56] }, // Foundation plinth
        ],
        'SmallHouse_DoorTrim'
      ),
      'wood_door'
    );
    addMesh(
      'small_house_windows',
      ProceduralModels.combineBoxes(
        [
          { center: [-2.1, 1.75, 3.53], size: [0.85, 0.65, 0.05] },
          { center: [2.1, 1.75, 3.53], size: [0.85, 0.65, 0.05] },
          { center: [-4.23, 1.75, 0], size: [0.05, 0.65, 1.1] },
          { center: [4.23, 1.75, 0], size: [0.05, 0.65, 1.1] },
          { center: [0, 1.75, -3.53], size: [1.4, 0.65, 0.05] },
        ],
        'SmallHouse_Windows'
      ),
      'window_warm'
    );
    addMesh(
      'small_house_roof',
      CityBuilder.createGableRoofMesh('SmallHouse_GableRoof', 4.6, 3.3, 1.85, 3.85),
      'roof_terracotta'
    );

    // 2c. Living House Blueprint (Enterable 2-Story Townhouse / Apartment Home: 12m wide x 9m deep facing +Z)
    // Doorway opening on Front wall (+Z = +4.5): X from -1.2 to +1.2, Y = 0.16..2.75 is OPEN for walk-in entry!
    const livingHouseSpecs: {
      walls: { center: [number, number, number]; size: [number, number, number]; name: string; cat: 'wall' | 'floor' }[];
      trim: { center: [number, number, number]; size: [number, number, number] }[];
      windows: { center: [number, number, number]; size: [number, number, number] }[];
      furniture: { center: [number, number, number]; size: [number, number, number]; name: string }[];
    } = {
      walls: [
        // Ground floor slab & front step
        { center: [0, 0.08, 0], size: [6.0, 0.08, 4.5], name: 'Living_GroundFloor', cat: 'floor' },
        { center: [0, 0.07, 5.05], size: [1.8, 0.07, 0.55], name: 'Living_FrontStep', cat: 'floor' },
        // Ground exterior walls (front has 2.4m doorway at X=-1.2..1.2)
        { center: [-3.6, 1.75, 4.35], size: [2.4, 1.75, 0.18], name: 'Living_Wall_FL', cat: 'wall' },
        { center: [3.6, 1.75, 4.35], size: [2.4, 1.75, 0.18], name: 'Living_Wall_FR', cat: 'wall' },
        { center: [0, 3.10, 4.35], size: [1.25, 0.40, 0.18], name: 'Living_Wall_Header', cat: 'wall' },
        { center: [0, 1.75, -4.35], size: [6.0, 1.75, 0.18], name: 'Living_Wall_Back', cat: 'wall' },
        { center: [-5.82, 1.75, 0], size: [0.18, 1.75, 4.35], name: 'Living_Wall_Left', cat: 'wall' },
        { center: [5.82, 1.75, 0], size: [0.18, 1.75, 4.35], name: 'Living_Wall_Right', cat: 'wall' },
        // Interior room partition wall inside ground floor (with wide doorway gap)
        { center: [-3.0, 1.75, -0.8], size: [2.75, 1.75, 0.14], name: 'Living_Interior_Divider', cat: 'wall' },
        // 2nd Story Floor + Upper Envelope + Balcony
        { center: [0, 3.55, 0], size: [6.0, 0.15, 4.5], name: 'Living_Floor2_Slab', cat: 'floor' },
        { center: [0, 5.20, 0], size: [6.0, 1.50, 4.5], name: 'Living_UpperStory_Block', cat: 'wall' },
        { center: [0, 3.55, 5.25], size: [3.2, 0.12, 0.75], name: 'Living_Balcony_Deck', cat: 'wall' },
        // Rooftop parapet slab
        { center: [0, 6.82, 0], size: [6.25, 0.18, 4.75], name: 'Living_Roof_Slab', cat: 'wall' },
      ],
      trim: [
        // Balcony rails + doorframe + interior kitchen counter
        { center: [0, 4.10, 5.95], size: [3.2, 0.45, 0.06] },
        { center: [-3.15, 4.10, 5.25], size: [0.06, 0.45, 0.72] },
        { center: [3.15, 4.10, 5.25], size: [0.06, 0.45, 0.72] },
        { center: [0, 0.55, -3.5], size: [2.4, 0.45, 0.45] }, // Kitchen counter along rear
      ],
      windows: [
        // Ground living-room windows
        { center: [-3.6, 1.85, 4.56], size: [1.2, 0.75, 0.04] },
        { center: [3.6, 1.85, 4.56], size: [1.2, 0.75, 0.04] },
        // 2nd floor apartment glowing windows
        { center: [-3.6, 5.15, 4.55], size: [1.3, 0.80, 0.05] },
        { center: [0, 5.15, 4.55], size: [1.5, 0.85, 0.05] },
        { center: [3.6, 5.15, 4.55], size: [1.3, 0.80, 0.05] },
        { center: [-6.03, 5.15, 0], size: [0.04, 0.80, 2.2] },
        { center: [6.03, 5.15, 0], size: [0.04, 0.80, 2.2] },
        { center: [0, 5.15, -4.55], size: [3.4, 0.80, 0.05] },
      ],
      furniture: [
        // Ground floor living room sofa & coffee table
        { center: [-3.8, 0.45, 1.8], size: [1.1, 0.38, 0.45], name: 'Living_Sofa' },
        { center: [-3.8, 0.34, 0.6], size: [0.65, 0.22, 0.35], name: 'Living_CoffeeTable' },
        { center: [3.8, 0.55, -2.5], size: [1.2, 0.48, 0.42], name: 'Living_Table' },
      ],
    };

    const livingColliders: BuildingColliderSpec[] = [
      ...livingHouseSpecs.walls.map((w, i) => ({
        id: `lw_${i}`,
        name: w.name,
        center: w.center,
        size: w.size,
        category: w.cat,
      })),
      ...livingHouseSpecs.furniture.map((f, i) => ({
        id: `lf_${i}`,
        name: f.name,
        center: f.center,
        size: f.size,
        category: 'wall' as const,
      })),
      // Kitchen counter trim collider
      { id: 'lk_counter', name: 'Kitchen Counter', center: [0, 0.55, -3.5], size: [2.4, 0.45, 0.45], category: 'wall' },
    ];

    addMesh(
      'living_house_shell',
      ProceduralModels.combineBoxes(
        livingHouseSpecs.walls.map((w) => ({ center: w.center, size: w.size })),
        'LivingHouse_Shell'
      ),
      'wall_slate'
    );
    addMesh(
      'living_house_trim',
      ProceduralModels.combineBoxes(livingHouseSpecs.trim, 'LivingHouse_Trim'),
      'wood_door'
    );
    addMesh(
      'living_house_windows',
      ProceduralModels.combineBoxes(livingHouseSpecs.windows, 'LivingHouse_Windows'),
      'window_warm'
    );
    addMesh(
      'living_house_furniture',
      ProceduralModels.combineBoxes(
        livingHouseSpecs.furniture.map((f) => ({ center: f.center, size: f.size })),
        'LivingHouse_Furniture'
      ),
      'sofa_fabric'
    );
    addMesh(
      'living_house_roof',
      CityBuilder.createGableRoofMesh('LivingHouse_Roof', 6.3, 7.0, 1.9, 4.8),
      'roof_slate'
    );

    // 2d. Gas Station Blueprint (22m wide x 18m deep, front forecourt facing +Z)
    // Local layout: Canopy centered at Z = +3.5, Shop Mini-Mart behind at Z = -5.5 (enterable front door!)
    const gasStaticSpecs: {
      center: [number, number, number];
      size: [number, number, number];
      name: string;
      cat: 'wall' | 'floor';
    }[] = [
      // Forecourt Concrete Slab (drive-in ramp)
      { center: [0, 0.05, 0.5], size: [11.0, 0.05, 9.0], name: 'Gas_Forecourt_Pad', cat: 'floor' },
      // Canopy Roof & 4 Steel Columns
      { center: [0, 4.75, 3.5], size: [7.6, 0.30, 4.4], name: 'Gas_Canopy_Roof', cat: 'wall' },
      { center: [-5.4, 2.30, 1.1], size: [0.26, 2.25, 0.26], name: 'Gas_Pillar_BL', cat: 'wall' },
      { center: [5.4, 2.30, 1.1], size: [0.26, 2.25, 0.26], name: 'Gas_Pillar_BR', cat: 'wall' },
      { center: [-5.4, 2.30, 5.9], size: [0.26, 2.25, 0.26], name: 'Gas_Pillar_FL', cat: 'wall' },
      { center: [5.4, 2.30, 5.9], size: [0.26, 2.25, 0.26], name: 'Gas_Pillar_FR', cat: 'wall' },
      // Fuel Pump Concrete Islands (Left island & Right island)
      { center: [-3.2, 0.18, 3.5], size: [1.8, 0.14, 0.65], name: 'Gas_Island_L', cat: 'floor' },
      { center: [3.2, 0.18, 3.5], size: [1.8, 0.14, 0.65], name: 'Gas_Island_R', cat: 'floor' },
      // Mini-Mart Shop Shell (rear Z = -2.2..-8.4, open front doorway at X = -1.6..+1.6, Z = -2.2)
      { center: [-4.3, 1.9, -2.2], size: [2.7, 1.85, 0.18], name: 'Gas_Shop_FrontL', cat: 'wall' },
      { center: [4.3, 1.9, -2.2], size: [2.7, 1.85, 0.18], name: 'Gas_Shop_FrontR', cat: 'wall' },
      { center: [0, 3.25, -2.2], size: [1.65, 0.50, 0.18], name: 'Gas_Shop_Header', cat: 'wall' },
      { center: [0, 1.9, -8.3], size: [7.0, 1.85, 0.18], name: 'Gas_Shop_Back', cat: 'wall' },
      { center: [-6.82, 1.9, -5.25], size: [0.18, 1.85, 3.05], name: 'Gas_Shop_Left', cat: 'wall' },
      { center: [6.82, 1.9, -5.25], size: [0.18, 1.85, 3.05], name: 'Gas_Shop_Right', cat: 'wall' },
      { center: [0, 3.85, -5.25], size: [7.2, 0.18, 3.3], name: 'Gas_Shop_Roof', cat: 'wall' },
      // Cashier Counter + Totem Pole
      { center: [-3.5, 0.58, -6.5], size: [1.8, 0.52, 0.45], name: 'Gas_Counter', cat: 'wall' },
      { center: [9.4, 2.2, 8.2], size: [0.22, 2.2, 0.22], name: 'Gas_Totem_Pole', cat: 'wall' },
    ];

    const gasPumpLocs: [number, number, number][] = [
      [-4.1, 0.92, 3.5],
      [-2.3, 0.92, 3.5],
      [2.3, 0.92, 3.5],
      [4.1, 0.92, 3.5],
    ];

    const gasColliders: BuildingColliderSpec[] = [
      ...gasStaticSpecs.map((s, i) => ({
        id: `gs_${i}`,
        name: s.name,
        center: s.center,
        size: s.size,
        category: s.cat,
      })),
      ...gasPumpLocs.map((p, i) => ({
        id: `gpump_${i}`,
        name: `Gas_Pump_${i}`,
        center: [p[0], 0.92, p[2]] as [number, number, number],
        size: [0.42, 0.72, 0.34] as [number, number, number],
        category: 'wall' as const,
      })),
    ];

    addMesh(
      'gas_station_structure',
      ProceduralModels.combineBoxes(
        gasStaticSpecs.map((s) => ({ center: s.center, size: s.size })),
        'GasStation_Structure'
      ),
      'gas_canopy'
    );
    addMesh(
      'gas_station_fascia',
      ProceduralModels.combineBoxes(
        [
          { center: [0, 4.90, 7.92], size: [7.62, 0.22, 0.06] }, // Front canopy neon strip
          { center: [0, 4.90, -0.92], size: [7.62, 0.22, 0.06] },
          { center: [-7.62, 4.90, 3.5], size: [0.06, 0.22, 4.42] },
          { center: [7.62, 4.90, 3.5], size: [0.06, 0.22, 4.42] },
          { center: [0, 3.92, -1.93], size: [7.22, 0.18, 0.06] }, // Mini-mart strip
          { center: [9.4, 3.95, 8.2], size: [1.1, 0.95, 0.28] }, // Price totem billboard
        ],
        'GasStation_Fascia'
      ),
      'gas_brand_red'
    );
    addMesh(
      'gas_station_pumps',
      ProceduralModels.combineBoxes(
        [
          ...gasPumpLocs.map((p) => ({ center: p, size: [0.42, 0.70, 0.34] as [number, number, number] })),
          // Glowing screen accents on canopy & totem
          { center: [9.4, 3.95, 8.50], size: [0.85, 0.65, 0.04] },
          { center: [9.4, 3.95, 7.90], size: [0.85, 0.65, 0.04] },
        ],
        'GasStation_Pumps'
      ),
      'gas_brand_cyan'
    );
    addMesh(
      'gas_station_windows',
      ProceduralModels.combineBoxes(
        [
          { center: [-4.3, 1.95, -2.0], size: [1.8, 0.95, 0.04] },
          { center: [4.3, 1.95, -2.0], size: [1.8, 0.95, 0.04] },
        ],
        'GasStation_Windows'
      ),
      'window_warm'
    );

    // 2e. Mid-Rise Commercial / Apartment Towers (16m x 22m height x 14m, outer skyline blocks)
    const midriseSpecs: { center: [number, number, number]; size: [number, number, number] }[] = [
      { center: [0, 1.9, 0], size: [8.0, 1.9, 7.0] },     // Ground podium
      { center: [0, 12.0, 0], size: [7.4, 8.2, 6.4] },    // Main tower shaft
      { center: [0, 20.6, 0], size: [7.7, 0.45, 6.7] },   // Crown parapet
      { center: [2.2, 22.0, -1.6], size: [1.6, 0.95, 1.5] }, // Rooftop mechanical penthouse
    ];
    addMesh('midrise_body', ProceduralModels.combineBoxes(midriseSpecs, 'MidRise_Tower_Body'), 'tower_stone_gray');

    const midWinBoxes: { center: [number, number, number]; size: [number, number, number] }[] = [];
    for (let fl = 1; fl <= 5; fl++) {
      const wy = 2.6 + fl * 3.1;
      midWinBoxes.push({ center: [0, wy, 6.44], size: [6.0, 0.95, 0.05] });
      midWinBoxes.push({ center: [0, wy, -6.44], size: [6.0, 0.95, 0.05] });
      midWinBoxes.push({ center: [-7.44, wy, 0], size: [0.05, 0.95, 5.0] });
      midWinBoxes.push({ center: [7.44, wy, 0], size: [0.05, 0.95, 5.0] });
    }
    addMesh('midrise_windows', ProceduralModels.combineBoxes(midWinBoxes, 'MidRise_Tower_Windows'), 'tower_glass_blue');
    addMesh(
      'midrise_trim',
      ProceduralModels.combineBoxes(
        [
          { center: [0, 3.85, 7.1], size: [8.1, 0.16, 0.12] },
          { center: [0, 2.0, 7.05], size: [2.4, 1.6, 0.06] }, // Lobby glass doors
          { center: [0, 23.4, -1.6], size: [0.12, 1.6, 0.12] }, // Roof spire
        ],
        'MidRise_Tower_Trim'
      ),
      'lamp_pole'
    );

    // 2f. Corner Commercial Shop / Cafe Block (11m x 5.2m x 8.5m facing +Z)
    addMesh(
      'shop_body',
      ProceduralModels.combineBoxes(
        [
          { center: [0, 2.5, 0], size: [5.5, 2.5, 4.2] },
          { center: [0, 5.15, 0], size: [5.75, 0.20, 4.45] },
        ],
        'City_Corner_Shop_Body'
      ),
      'wall_terracotta'
    );
    addMesh(
      'shop_awning',
      ProceduralModels.combineBoxes(
        [
          { center: [0, 3.15, 4.85], size: [5.4, 0.18, 0.72] },
          { center: [0, 3.95, 4.35], size: [3.2, 0.42, 0.12] },
        ],
        'City_Corner_Shop_Awning'
      ),
      'shop_awning_green'
    );
    addMesh(
      'shop_windows',
      ProceduralModels.combineBoxes(
        [
          { center: [-2.6, 1.65, 4.24], size: [1.65, 1.05, 0.05] },
          { center: [2.6, 1.65, 4.24], size: [1.65, 1.05, 0.05] },
          { center: [0, 1.55, 4.24], size: [0.8, 1.25, 0.05] },
        ],
        'City_Corner_Shop_Windows'
      ),
      'window_warm'
    );

    // 2g. Hero 3D Car Model (~4.5m long Z, 1.96m wide X, 1.44m tall Y, wheels resting at Y=0)
    const carBodyUpper = CityBuilder.createSlopedBlock('Car_RoofHull', 0, 0.76, 1.38, -1.25, 0.65, -0.82, 0.12, 0.78);
    const carBodyLower = ProceduralModels.combineBoxes(
      [
        { center: [0, 0.50, 0.02], size: [0.96, 0.28, 2.18] },     // Lower sculpted chassis
        { center: [0, 0.68, 1.45], size: [0.88, 0.12, 0.74] },     // Front hood deck
        { center: [0, 0.72, -1.62], size: [0.88, 0.12, 0.56] },    // Rear trunk deck
        { center: [0, 0.92, -2.04], size: [0.86, 0.04, 0.14] },    // Sport rear wing blade
        { center: [-0.98, 0.86, 0.52], size: [0.11, 0.06, 0.07] }, // Left mirror
        { center: [0.98, 0.86, 0.52], size: [0.11, 0.06, 0.07] },  // Right mirror
      ],
      'Car_LowerChassis'
    );
    addMesh('car_body', CityBuilder.mergePrimitives([carBodyLower, carBodyUpper], 'City_Car_Body'), 'car_paint_crimson');

    addMesh(
      'car_glass',
      CityBuilder.mergePrimitives(
        [
          CityBuilder.createSlopedBlock('Car_GlassWindshield', 0, 0.80, 1.33, -1.27, 0.67, -0.84, 0.14, 0.73),
          CityBuilder.createBoxMesh('Car_SideGlass', [0, 1.06, -0.34], [0.80, 0.22, 0.68]),
        ],
        'City_Car_Glass'
      ),
      'car_glass_tint'
    );

    const carWheelPos: [number, number, number][] = [
      [-0.92, 0.35, 1.38],
      [0.92, 0.35, 1.38],
      [-0.92, 0.35, -1.36],
      [0.92, 0.35, -1.36],
    ];
    addMesh('car_tires', CityBuilder.createWheelsMesh('City_Car_Tires', carWheelPos, 0.35, 0.14, 14), 'car_rubber_tire');
    addMesh(
      'car_rims',
      CityBuilder.mergePrimitives(
        [
          CityBuilder.createWheelsMesh('City_Car_AlloyHubs', carWheelPos, 0.21, 0.15, 10),
          ProceduralModels.combineBoxes(
            [
              { center: [0, 0.27, 2.21], size: [0.94, 0.10, 0.06] },  // Front splitter bumper
              { center: [0, 0.28, -2.18], size: [0.94, 0.11, 0.06] }, // Rear bumper
              { center: [0, 0.48, 2.21], size: [0.46, 0.12, 0.04] },  // Front chrome grille
              { center: [-0.55, 0.24, -2.21], size: [0.07, 0.04, 0.05] }, // Exhaust L
              { center: [0.55, 0.24, -2.21], size: [0.07, 0.04, 0.05] },  // Exhaust R
            ],
            'Car_ChromeTrim'
          ),
        ],
        'City_Car_Trim'
      ),
      'car_chrome_alloy'
    );

    addMesh(
      'car_headlights',
      ProceduralModels.combineBoxes(
        [
          { center: [-0.66, 0.56, 2.21], size: [0.18, 0.07, 0.04] },
          { center: [0.66, 0.56, 2.21], size: [0.18, 0.07, 0.04] },
        ],
        'City_Car_Headlights'
      ),
      'car_headlight'
    );

    addMesh(
      'car_taillights',
      ProceduralModels.combineBoxes(
        [
          { center: [-0.66, 0.58, -2.17], size: [0.22, 0.07, 0.04] },
          { center: [0.66, 0.58, -2.17], size: [0.22, 0.07, 0.04] },
        ],
        'City_Car_Taillights'
      ),
      'car_taillight'
    );

    const carColliders: BuildingColliderSpec[] = [
      { id: 'car_base', name: 'Car Chassis', center: [0, 0.39, 0], size: [1.02, 0.39, 2.22], category: 'floor' },
      { id: 'car_cab', name: 'Car Roof', center: [0, 1.06, -0.25], size: [0.84, 0.34, 1.05], category: 'floor' },
    ];

    // 2h. Police Cruiser Extra Livery (White Roof & Doors + Red/Blue Lightbar Pods)
    addMesh(
      'police_doors_roof',
      ProceduralModels.combineBoxes(
        [
          { center: [0, 1.385, -0.35], size: [0.76, 0.025, 0.48] },  // White cruiser roof panel
          { center: [-0.965, 0.54, 0.06], size: [0.02, 0.24, 0.74] }, // Left white door panel
          { center: [0.965, 0.54, 0.06], size: [0.02, 0.24, 0.74] },  // Right white door panel
        ],
        'Police_Cruiser_White'
      ),
      'police_white'
    );
    addMesh(
      'police_bar_red',
      CityBuilder.createBoxMesh('Police_Lightbar_Red', [-0.30, 1.48, -0.28], [0.28, 0.065, 0.13]),
      'police_light_red'
    );
    addMesh(
      'police_bar_blue',
      CityBuilder.createBoxMesh('Police_Lightbar_Blue', [0.30, 1.48, -0.28], [0.28, 0.065, 0.13]),
      'police_light_blue'
    );

    // Wrecked Vehicle Burning Fire & Smoke Plume Meshes
    addMesh(
      'wreck_fire_core',
      ProceduralModels.combineBoxes(
        [
          { center: [0.0, 0.38, 0.0], size: [0.36, 0.46, 0.36] },
          { center: [-0.26, 0.28, 0.14], size: [0.22, 0.34, 0.22] },
          { center: [0.25, 0.32, -0.12], size: [0.24, 0.38, 0.24] },
          { center: [0.04, 0.66, 0.04], size: [0.18, 0.32, 0.18] },
        ],
        'Wreck_Fire_Core'
      ),
      'wreck_fire_mat'
    );
    addMesh(
      'wreck_fire_smoke',
      ProceduralModels.combineBoxes(
        [
          { center: [0.0, 0.0, 0.0], size: [0.46, 0.32, 0.46] },
          { center: [0.16, 0.22, -0.10], size: [0.38, 0.28, 0.38] },
          { center: [-0.14, 0.18, 0.12], size: [0.34, 0.25, 0.34] },
        ],
        'Wreck_Fire_Smoke'
      ),
      'wreck_smoke_mat'
    );

    // 8 Unique Street-Character Props (Mounted in Hand, on Back, or on Head)
    addMesh(
      'prop_briefcase',
      ProceduralModels.combineBoxes(
        [
          { center: [0, 0, 0], size: [0.06, 0.17, 0.23] },
          { center: [0, 0.185, 0], size: [0.025, 0.03, 0.08] },
        ],
        'Prop_Briefcase'
      ),
      'prop_mat_leather'
    );
    addMesh(
      'prop_backpack',
      ProceduralModels.combineBoxes(
        [
          { center: [0, 0, 0], size: [0.18, 0.23, 0.10] },
          { center: [0, -0.05, -0.11], size: [0.14, 0.12, 0.04] },
        ],
        'Prop_Backpack'
      ),
      'prop_mat_backpack'
    );
    addMesh(
      'prop_cap',
      ProceduralModels.combineBoxes(
        [
          { center: [0, 0.03, 0], size: [0.16, 0.06, 0.17] },
          { center: [0, 0.0, 0.19], size: [0.15, 0.02, 0.08] },
        ],
        'Prop_Cap'
      ),
      'prop_mat_cap'
    );
    addMesh(
      'prop_sunglasses',
      ProceduralModels.combineBoxes(
        [
          { center: [-0.065, 0, 0.15], size: [0.055, 0.03, 0.02] },
          { center: [0.065, 0, 0.15], size: [0.055, 0.03, 0.02] },
          { center: [0, 0.01, 0.15], size: [0.03, 0.015, 0.015] },
        ],
        'Prop_Sunglasses'
      ),
      'prop_mat_shades'
    );
    addMesh(
      'prop_coffee',
      ProceduralModels.combineBoxes(
        [
          { center: [0, 0, 0], size: [0.05, 0.085, 0.05] },
          { center: [0, 0.09, 0], size: [0.055, 0.018, 0.055] },
        ],
        'Prop_Coffee'
      ),
      'prop_mat_coffee'
    );
    addMesh(
      'prop_hardhat',
      ProceduralModels.combineBoxes(
        [
          { center: [0, 0.03, 0], size: [0.18, 0.075, 0.19] },
          { center: [0, -0.015, 0.02], size: [0.20, 0.02, 0.22] },
        ],
        'Prop_Hardhat'
      ),
      'prop_mat_hardhat'
    );
    addMesh(
      'prop_wrench',
      ProceduralModels.combineBoxes(
        [
          { center: [0, 0.06, 0], size: [0.03, 0.22, 0.025] },
          { center: [0, 0.27, 0.04], size: [0.035, 0.05, 0.07] },
        ],
        'Prop_Wrench'
      ),
      'prop_mat_wrench'
    );
    addMesh(
      'prop_headphones',
      ProceduralModels.combineBoxes(
        [
          { center: [0, 0.10, 0], size: [0.18, 0.025, 0.04] },
          { center: [-0.175, -0.02, 0], size: [0.035, 0.07, 0.06] },
          { center: [0.175, -0.02, 0], size: [0.035, 0.07, 0.06] },
        ],
        'Prop_Headphones'
      ),
      'prop_mat_headphones'
    );

    // 2h2. Shared 3D Traffic Signal Semaphore Gantry & Emissive Light Lenses
    addMesh(
      'semaphore_gantry',
      ProceduralModels.combineBoxes(
        [
          { center: [0, 0.16, 0], size: [0.24, 0.16, 0.24] },     // Bolted base pedestal
          { center: [0, 2.75, 0], size: [0.11, 2.65, 0.11] },     // Vertical steel mast
          { center: [0, 5.28, -2.35], size: [0.09, 0.09, 2.45] }, // Cantilever overhang arm
          { center: [0, 4.74, -4.45], size: [0.24, 0.58, 0.20] }, // Overhanging 3-light signal box
          { center: [0, 3.12, -0.22], size: [0.20, 0.48, 0.16] }, // Side pole repeater head
        ],
        'City_Semaphore_Gantry'
      ),
      'sem_housing'
    );
    addMesh(
      'semaphore_red',
      ProceduralModels.combineBoxes(
        [
          { center: [0, 5.05, -4.45], size: [0.27, 0.12, 0.13] },
          { center: [0, 3.38, -0.22], size: [0.23, 0.10, 0.11] },
        ],
        'City_Semaphore_Red'
      ),
      'sem_red_on'
    );
    addMesh(
      'semaphore_yellow',
      ProceduralModels.combineBoxes(
        [
          { center: [0, 4.74, -4.45], size: [0.27, 0.12, 0.13] },
          { center: [0, 3.12, -0.22], size: [0.23, 0.10, 0.11] },
        ],
        'City_Semaphore_Yellow'
      ),
      'sem_yellow_on'
    );
    addMesh(
      'semaphore_green',
      ProceduralModels.combineBoxes(
        [
          { center: [0, 4.43, -4.45], size: [0.27, 0.12, 0.13] },
          { center: [0, 2.86, -0.22], size: [0.23, 0.10, 0.11] },
        ],
        'City_Semaphore_Green'
      ),
      'sem_green_on'
    );

    // 2h3. Realistic European "OBAVEZAN SMER" (Mandatory Direction) circular street sign
    const buildMandatorySignDisc = (centerY: number, radius: number, halfDepth: number): ParsedGLBPrimitive => {
      const segs = 20;
      const pos: number[] = [];
      const norm: number[] = [];
      const uv: number[] = [];
      const idx: number[] = [];
      for (const side of [1, -1] as const) {
        const z = side * halfDepth;
        const cIdx = pos.length / 3;
        pos.push(0, centerY, z);
        norm.push(0, 0, side);
        uv.push(0.5, 0.5);
        for (let i = 0; i <= segs; i++) {
          const a = (i / segs) * Math.PI * 2;
          const px = Math.cos(a) * radius;
          const py = centerY + Math.sin(a) * radius;
          pos.push(px, py, z);
          norm.push(0, 0, side);
          uv.push(0.5 + Math.cos(a) * 0.5, 0.5 + Math.sin(a) * 0.5);
        }
        for (let i = 0; i < segs; i++) {
          const p1 = cIdx + 1 + i;
          const p2 = cIdx + 2 + i;
          if (side > 0) idx.push(cIdx, p1, p2);
          else idx.push(cIdx, p2, p1);
        }
      }
      // Edge rim
      const rimStart = pos.length / 3;
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        const cx = Math.cos(a);
        const sy = Math.sin(a);
        pos.push(cx * radius, centerY + sy * radius, -halfDepth, cx * radius, centerY + sy * radius, halfDepth);
        norm.push(cx, sy, 0, cx, sy, 0);
        uv.push(i / segs, 0, i / segs, 1);
      }
      for (let i = 0; i < segs; i++) {
        const b0 = rimStart + i * 2;
        const b1 = b0 + 1;
        const n0 = b0 + 2;
        const n1 = b0 + 3;
        idx.push(b0, b1, n0, n0, b1, n1);
      }
      return {
        name: 'Mandatory_Sign_Disc',
        positions: new Float32Array(pos),
        normals: new Float32Array(norm),
        uvs: new Float32Array(uv),
        indices: new Uint32Array(idx),
        boundingRadius: 2.6,
      };
    };

    const buildMandatoryArrowAndRim = (centerY: number, zFront: number): ParsedGLBPrimitive => {
      const segs = 20;
      const rIn = 0.295;
      const rOut = 0.335;
      const pos: number[] = [];
      const norm: number[] = [];
      const uv: number[] = [];
      const idx: number[] = [];
      // Crisp white outer border ring on +Z face
      const ringStart = 0;
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        const cx = Math.cos(a);
        const sy = Math.sin(a);
        pos.push(cx * rIn, centerY + sy * rIn, zFront, cx * rOut, centerY + sy * rOut, zFront);
        norm.push(0, 0, 1, 0, 0, 1);
        uv.push(0.5, 0.5, 0.5, 0.5);
      }
      for (let i = 0; i < segs; i++) {
        const a0 = ringStart + i * 2;
        const a1 = a0 + 1;
        const b0 = a0 + 2;
        const b1 = a0 + 3;
        idx.push(a0, a1, b0, b0, a1, b1);
      }
      // White upward directional arrow triangle head
      const tipStart = pos.length / 3;
      pos.push(
        0.0, centerY + 0.23, zFront,
        -0.145, centerY + 0.04, zFront,
        0.145, centerY + 0.04, zFront
      );
      norm.push(0, 0, 1, 0, 0, 1, 0, 0, 1);
      uv.push(0.5, 1, 0, 0, 1, 0);
      idx.push(tipStart, tipStart + 1, tipStart + 2);

      const rimAndTip: ParsedGLBPrimitive = {
        name: 'Mandatory_Sign_RimTip',
        positions: new Float32Array(pos),
        normals: new Float32Array(norm),
        uvs: new Float32Array(uv),
        indices: new Uint32Array(idx),
        boundingRadius: 2.6,
      };
      const shaft = ProceduralModels.combineBoxes(
        [{ center: [0, centerY - 0.07, zFront - 0.002], size: [0.045, 0.145, 0.004] }],
        'Mandatory_Sign_Shaft'
      );
      return CityBuilder.mergePrimitives([rimAndTip, shaft], 'City_ObavezanSmer_White');
    };

    addMesh(
      'mand_sign_pole',
      ProceduralModels.combineBoxes(
        [
          { center: [0, 0.06, -0.025], size: [0.09, 0.06, 0.09] },
          { center: [0, 1.18, -0.025], size: [0.032, 1.18, 0.032] },
        ],
        'City_ObavezanSmer_Pole'
      ),
      'lamp_pole'
    );
    addMesh('mand_sign_disc', buildMandatorySignDisc(2.34, 0.35, 0.016), 'mand_sign_blue');
    addMesh('mand_sign_arrow', buildMandatoryArrowAndRim(2.34, 0.022), 'mand_sign_white');

    // 2i. City 0 Police Station (20m wide x 16m deep, enterable lobby + dispatch desk + rooftop 3D sign, facing +Z)
    const policeStationSpecs: { center: [number, number, number]; size: [number, number, number]; name: string; cat: 'wall' | 'floor' }[] = [
      // Concrete foundation & front steps
      { center: [0, 0.06, 0], size: [10.0, 0.06, 8.0], name: 'Precinct_FloorSlab', cat: 'floor' },
      { center: [0, 0.06, 8.9], size: [3.2, 0.06, 0.9], name: 'Precinct_Steps', cat: 'floor' },
      // Exterior walls (front has wide 3.4m double glass doorway centered X = -1.7..+1.7, Z = 7.8)
      { center: [-5.75, 2.35, 7.8], size: [4.05, 2.35, 0.22], name: 'Precinct_Wall_FL', cat: 'wall' },
      { center: [5.75, 2.35, 7.8], size: [4.05, 2.35, 0.22], name: 'Precinct_Wall_FR', cat: 'wall' },
      { center: [0, 3.95, 7.8], size: [1.75, 0.75, 0.22], name: 'Precinct_Door_Header', cat: 'wall' },
      { center: [0, 2.35, -7.8], size: [10.0, 2.35, 0.22], name: 'Precinct_Wall_Back', cat: 'wall' },
      { center: [-9.78, 2.35, 0], size: [0.22, 2.35, 7.8], name: 'Precinct_Wall_Left', cat: 'wall' },
      { center: [9.78, 2.35, 0], size: [0.22, 2.35, 7.8], name: 'Precinct_Wall_Right', cat: 'wall' },
      // Interior Dispatch Desk & Holding Cell Partition (clean 2.1m doorway gap at X=-7.9..-5.8 for gate!)
      { center: [0, 0.62, -2.5], size: [3.6, 0.55, 0.55], name: 'Precinct_Dispatch_Desk', cat: 'wall' },
      { center: [-8.85, 2.35, -2.2], size: [0.95, 2.35, 0.16], name: 'Precinct_Cell_Divider_L', cat: 'wall' },
      { center: [-3.90, 2.35, -2.2], size: [1.90, 2.35, 0.16], name: 'Precinct_Cell_Divider_R', cat: 'wall' },
      { center: [-6.85, 4.15, -2.2], size: [1.05, 0.55, 0.16], name: 'Precinct_Cell_Header', cat: 'wall' },
      // Second Story Command Deck & Roof Parapet
      { center: [0, 4.85, 0], size: [10.35, 0.22, 8.35], name: 'Precinct_RoofDeck', cat: 'floor' },
      { center: [0, 6.25, -2.0], size: [8.4, 1.25, 5.2], name: 'Precinct_UpperCommand', cat: 'wall' },
      { center: [0, 7.62, -2.0], size: [8.65, 0.16, 5.45], name: 'Precinct_UpperRoof', cat: 'floor' },
    ];
    addMesh(
      'police_station_shell',
      ProceduralModels.combineBoxes(
        policeStationSpecs.map((s) => ({ center: s.center, size: s.size })),
        'PoliceStation_Shell'
      ),
      'tower_stone_gray'
    );
    addMesh(
      'police_station_fascia',
      ProceduralModels.combineBoxes(
        [
          { center: [0, 4.86, 8.42], size: [10.4, 0.26, 0.08] },
          { center: [0, 4.86, -8.42], size: [10.4, 0.26, 0.08] },
          { center: [-10.42, 4.86, 0], size: [0.08, 0.26, 8.4] },
          { center: [10.42, 4.86, 0], size: [0.08, 0.26, 8.4] },
          { center: [-2.2, 1.9, 8.08], size: [0.22, 1.9, 0.12] },
          { center: [2.2, 1.9, 8.08], size: [0.22, 1.9, 0.12] },
        ],
        'PoliceStation_BlueFascia'
      ),
      'police_sign_blue'
    );
    addMesh(
      'police_station_windows',
      ProceduralModels.combineBoxes(
        [
          { center: [-5.8, 2.3, 8.05], size: [2.4, 1.1, 0.05] },
          { center: [5.8, 2.3, 8.05], size: [2.4, 1.1, 0.05] },
          { center: [0, 6.3, 3.24], size: [5.8, 0.72, 0.05] },
          { center: [-10.02, 2.3, 0], size: [0.05, 1.1, 4.5] },
          { center: [10.02, 2.3, 0], size: [0.05, 1.1, 4.5] },
        ],
        'PoliceStation_Windows'
      ),
      'tower_glass_blue'
    );
    addMesh(
      'police_station_beacons',
      ProceduralModels.combineBoxes(
        [
          { center: [-2.2, 3.92, 8.15], size: [0.22, 0.22, 0.22] },
          { center: [4.2, 7.95, 2.9], size: [0.35, 0.24, 0.35] },
        ],
        'PoliceStation_BeaconBlue'
      ),
      'police_light_blue'
    );
    addMesh(
      'police_station_beacons_red',
      ProceduralModels.combineBoxes(
        [
          { center: [2.2, 3.92, 8.15], size: [0.22, 0.22, 0.22] },
          { center: [-4.2, 7.95, 2.9], size: [0.35, 0.24, 0.35] },
        ],
        'PoliceStation_BeaconRed'
      ),
      'police_light_red'
    );
    addMesh(
      'police_station_sign',
      ProceduralModels.create3DTextMesh('POLICE', 0.85, 0.22, 'PoliceStation_Sign3D'),
      'police_sign_blue'
    );
    // Upgraded Holding Cell Details inside City 0 Police Station (Steel Bars, Bunk, Window Grille, Dispatch PCs)
    addMesh(
      'police_jail_bars',
      ProceduralModels.combineBoxes(
        [
          // Vertical cell separation bars & horizontal cross-braces
          { center: [-5.6, 1.85, -7.2], size: [0.07, 1.85, 0.07] },
          { center: [-5.6, 1.85, -6.4], size: [0.07, 1.85, 0.07] },
          { center: [-5.6, 1.85, -5.6], size: [0.07, 1.85, 0.07] },
          { center: [-5.6, 1.85, -4.8], size: [0.07, 1.85, 0.07] },
          { center: [-5.6, 1.85, -4.0], size: [0.07, 1.85, 0.07] },
          { center: [-5.6, 1.85, -3.2], size: [0.07, 1.85, 0.07] },
          { center: [-5.6, 1.85, -2.4], size: [0.07, 1.85, 0.07] },
          { center: [-5.6, 1.35, -5.0], size: [0.08, 0.06, 2.8] },
          { center: [-5.6, 2.65, -5.0], size: [0.08, 0.06, 2.8] },
          // Cell doorway frame posts & electronic lockbox keypad
          { center: [-7.9, 1.85, -2.2], size: [0.10, 1.85, 0.20] },
          { center: [-5.8, 1.85, -2.2], size: [0.10, 1.85, 0.20] },
          { center: [-5.45, 1.45, -1.98], size: [0.14, 0.20, 0.08] },
          // Heavy welded steel bedframe + desk stool + table
          { center: [-8.3, 0.42, -6.9], size: [1.15, 0.14, 0.52] },
          { center: [-6.45, 0.52, -3.55], size: [0.35, 0.42, 0.26] }, // Steel cell desk
          { center: [-6.45, 0.28, -4.35], size: [0.20, 0.24, 0.20] }, // Fixed stool
          // Rear cell high barred window grille
          { center: [-7.7, 2.95, -7.56], size: [0.85, 0.42, 0.05] },
          // Booking desk computers in lobby
          { center: [-1.4, 1.48, -2.45], size: [0.34, 0.24, 0.06] },
          { center: [1.4, 1.48, -2.45], size: [0.34, 0.24, 0.06] },
        ],
        'PoliceStation_HoldingCell_Bars'
      ),
      'prison_bars'
    );
    addMesh(
      'police_cell_mattress',
      ProceduralModels.combineBoxes(
        [
          { center: [-8.3, 0.62, -6.9], size: [1.05, 0.08, 0.46] }, // White foam mattress
          { center: [-9.0, 0.74, -6.9], size: [0.24, 0.06, 0.36] }, // Pillow
        ],
        'PoliceStation_Cell_Bedding'
      ),
      'prison_mattress'
    );
    addMesh(
      'police_cell_fixtures',
      ProceduralModels.combineBoxes(
        [
          // Stainless steel prison toilet & sink combo along left cell wall
          { center: [-9.25, 0.32, -4.3], size: [0.32, 0.30, 0.28] },
          { center: [-9.40, 0.72, -4.3], size: [0.16, 0.28, 0.26] },
          { center: [-9.28, 0.88, -5.2], size: [0.26, 0.12, 0.28] },
          { center: [-9.48, 1.06, -5.2], size: [0.06, 0.12, 0.06] },
        ],
        'PoliceStation_Cell_Plumbing'
      ),
      'prison_stainless'
    );
    addMesh(
      'police_cell_light',
      ProceduralModels.combineBoxes(
        [
          { center: [-7.6, 4.58, -5.0], size: [0.55, 0.06, 0.22] }, // Cell overhead light
          { center: [0, 4.58, 1.2], size: [1.4, 0.06, 0.28] },     // Lobby ceiling light
        ],
        'PoliceStation_Cell_Lights'
      ),
      'cell_light_glow'
    );
    addMesh(
      'police_jail_gate',
      ProceduralModels.combineBoxes(
        [
          { center: [-7.65, 1.85, -2.2], size: [0.05, 1.85, 0.05] },
          { center: [-7.25, 1.85, -2.2], size: [0.05, 1.85, 0.05] },
          { center: [-6.85, 1.85, -2.2], size: [0.05, 1.85, 0.05] },
          { center: [-6.45, 1.85, -2.2], size: [0.05, 1.85, 0.05] },
          { center: [-6.05, 1.85, -2.2], size: [0.05, 1.85, 0.05] },
          { center: [-6.85, 3.55, -2.2], size: [1.02, 0.08, 0.08] },
          { center: [-6.85, 1.85, -2.2], size: [1.02, 0.07, 0.07] },
          { center: [-6.85, 0.22, -2.2], size: [1.02, 0.08, 0.08] },
        ],
        'PoliceStation_JailGate'
      ),
      'prison_bars'
    );

    // 2j. City 0 CCTV Surveillance Camera Meshes (Wall/Pole Bracket + Grounded Steel Mast + Rotating Camera Head + Recording LED)
    addMesh(
      'cctv_mount',
      ProceduralModels.combineBoxes(
        [
          { center: [0, 0, -0.35], size: [0.06, 0.06, 0.35] },
          { center: [0, 0, -0.68], size: [0.14, 0.14, 0.05] },
        ],
        'City_CCTV_Bracket'
      ),
      'lamp_pole'
    );
    addMesh(
      'cctv_pole_mount',
      ProceduralModels.combineBoxes(
        [
          { center: [0, 0.16, -0.68], size: [0.22, 0.16, 0.22] },
          { center: [0, 2.48, -0.68], size: [0.095, 2.48, 0.095] },
          { center: [0, 4.96, -0.68], size: [0.14, 0.06, 0.14] },
          { center: [0, 4.80, -0.62], size: [0.15, 0.15, 0.06] },
        ],
        'City_CCTV_GroundedPole'
      ),
      'lamp_pole'
    );
    addMesh(
      'cctv_cam_head',
      CityBuilder.mergePrimitives(
        [
          CityBuilder.createBoxMesh('CCTV_Body', [0, 0, 0.14], [0.12, 0.11, 0.26]),
          CityBuilder.createBoxMesh('CCTV_Sunhood', [0, 0.11, 0.22], [0.14, 0.025, 0.30]),
        ],
        'City_CCTV_Head'
      ),
      'cctv_body'
    );
    addMesh(
      'cctv_cam_led',
      ProceduralModels.combineBoxes(
        [
          { center: [0, 0, 0.42], size: [0.065, 0.065, 0.04] },
          { center: [0.08, 0.08, 0.38], size: [0.025, 0.025, 0.025] },
        ],
        'City_CCTV_LED'
      ),
      'cctv_led'
    );

    // 2k. Citizen Handheld Mobile Phone & Equippable Pistol Meshes
    addMesh(
      'citizen_mobile_phone',
      CityBuilder.createBoxMesh('Citizen_Smartphone', [0, 0, 0], [0.048, 0.088, 0.014]),
      'phone_screen'
    );
    addMesh(
      'weapon_pistol',
      ProceduralModels.combineBoxes(
        [
          { center: [0, 0.035, 0.09], size: [0.022, 0.026, 0.12] },
          { center: [0, -0.025, -0.01], size: [0.020, 0.055, 0.028] },
        ],
        'Downtown_Pistol'
      ),
      'gun_metal'
    );

    // 2l. Downtown Billboards (Steel Tower + Floodlight Frame + Upright UV Display Screen)
    addMesh(
      'billboard_frame',
      ProceduralModels.combineBoxes(
        [
          { center: [0, 2.2, 0], size: [0.35, 2.2, 0.35] },
          { center: [0, 6.2, 0], size: [4.35, 2.25, 0.18] },
          { center: [-2.6, 8.58, 0.42], size: [0.22, 0.06, 0.42] },
          { center: [2.6, 8.58, 0.42], size: [0.22, 0.06, 0.42] },
        ],
        'Downtown_Billboard_Frame'
      ),
      'billboard_steel'
    );
    addMesh(
      'billboard_screen',
      CityBuilder.createBillboardScreenMesh('Downtown_Billboard_Screen', 6.2, 4.10, 2.02, 0.21),
      'wall_cream'
    );

    // 2m. Downtown Gun Shop (12m wide x 10m deep enterable tactical store + counter + weapon racks)
    const gunShopSpecs: { center: [number, number, number]; size: [number, number, number]; name: string; cat: 'wall' | 'floor' }[] = [
      { center: [0, 0.06, 0], size: [6.0, 0.06, 5.0], name: 'GunShop_Slab', cat: 'floor' },
      { center: [-3.85, 2.25, 4.78], size: [2.15, 2.25, 0.22], name: 'GunShop_Wall_FL', cat: 'wall' },
      { center: [3.85, 2.25, 4.78], size: [2.15, 2.25, 0.22], name: 'GunShop_Wall_FR', cat: 'wall' },
      { center: [0, 3.85, 4.78], size: [1.75, 0.65, 0.22], name: 'GunShop_DoorHeader', cat: 'wall' },
      { center: [0, 2.25, -4.78], size: [6.0, 2.25, 0.22], name: 'GunShop_Wall_Back', cat: 'wall' },
      { center: [-5.78, 2.25, 0], size: [0.22, 2.25, 4.78], name: 'GunShop_Wall_Left', cat: 'wall' },
      { center: [5.78, 2.25, 0], size: [0.22, 2.25, 4.78], name: 'GunShop_Wall_Right', cat: 'wall' },
      { center: [0, 4.62, 0], size: [6.3, 0.20, 5.3], name: 'GunShop_Roof', cat: 'floor' },
      { center: [0, 0.56, -1.5], size: [2.8, 0.52, 0.50], name: 'GunShop_Counter', cat: 'wall' },
    ];
    addMesh(
      'gunshop_shell',
      ProceduralModels.combineBoxes(
        gunShopSpecs.map((s) => ({ center: s.center, size: s.size })),
        'GunShop_Shell'
      ),
      'gunshop_wall'
    );
    addMesh(
      'gunshop_accent',
      ProceduralModels.combineBoxes(
        [
          { center: [0, 4.68, 5.45], size: [6.35, 0.26, 0.14] },
          { center: [0, 3.35, 5.42], size: [6.15, 0.14, 0.68] },
          { center: [-5.1, 1.85, 5.02], size: [0.16, 1.85, 0.08] },
          { center: [5.1, 1.85, 5.02], size: [0.16, 1.85, 0.08] },
        ],
        'GunShop_CrimsonAccent'
      ),
      'gunshop_red'
    );
    addMesh(
      'gunshop_weapons_display',
      ProceduralModels.combineBoxes(
        [
          // Wall-mounted rifles & handguns inside counter wall
          { center: [-2.4, 2.35, -4.45], size: [0.85, 0.09, 0.08] },
          { center: [0.0, 2.35, -4.45], size: [0.85, 0.09, 0.08] },
          { center: [2.4, 2.35, -4.45], size: [0.85, 0.09, 0.08] },
          { center: [-1.4, 1.72, -4.45], size: [0.60, 0.08, 0.08] },
          { center: [1.4, 1.72, -4.45], size: [0.60, 0.08, 0.08] },
          // Counter display pistols
          { center: [-0.8, 1.12, -1.5], size: [0.22, 0.05, 0.14] },
          { center: [0.8, 1.12, -1.5], size: [0.22, 0.05, 0.14] },
        ],
        'GunShop_WeaponRacks'
      ),
      'gun_metal'
    );
    addMesh(
      'gunshop_pickup_pad',
      CityBuilder.createBoxMesh('GunShop_PickupPad', [0, 0.14, -0.35], [1.15, 0.03, 0.55]),
      'gun_pad_glow'
    );
    addMesh(
      'gunshop_sign',
      ProceduralModels.create3DTextMesh('GUN SHOP', 0.78, 0.22, 'GunShop_Sign3D'),
      'gunshop_red'
    );

    // 2n. Out-of-City Maximum Security Prison Compound (44m wide x 40m deep fortress, watchtowers & cellblock)
    const maxPrisonSpecs: { center: [number, number, number]; size: [number, number, number]; name: string; cat: 'wall' | 'floor' }[] = [
      // Outer compound concrete floor slab
      { center: [0, 0.07, 0], size: [22.0, 0.07, 20.0], name: 'MaxPrison_YardSlab', cat: 'floor' },
      // 7m High Perimeter Blast Walls (6m opening on South wall Z=+19.4 facing Civic Street)
      { center: [-12.5, 3.6, 19.4], size: [9.5, 3.6, 0.55], name: 'MaxPrison_Wall_SL', cat: 'wall' },
      { center: [12.5, 3.6, 19.4], size: [9.5, 3.6, 0.55], name: 'MaxPrison_Wall_SR', cat: 'wall' },
      { center: [0, 6.2, 19.4], size: [3.4, 1.0, 0.55], name: 'MaxPrison_Gate_Arch', cat: 'wall' },
      { center: [0, 3.6, -19.4], size: [22.0, 3.6, 0.55], name: 'MaxPrison_Wall_North', cat: 'wall' },
      { center: [-21.4, 3.6, 0], size: [0.55, 3.6, 19.4], name: 'MaxPrison_Wall_West', cat: 'wall' },
      { center: [21.4, 3.6, 0], size: [0.55, 3.6, 19.4], name: 'MaxPrison_Wall_East', cat: 'wall' },
      // 4 Corner Guard Watchtowers (11m tall concrete shafts)
      { center: [-20.5, 5.5, 18.5], size: [2.2, 5.5, 2.2], name: 'MaxPrison_Tower_SW', cat: 'wall' },
      { center: [20.5, 5.5, 18.5], size: [2.2, 5.5, 2.2], name: 'MaxPrison_Tower_SE', cat: 'wall' },
      { center: [-20.5, 5.5, -18.5], size: [2.2, 5.5, 2.2], name: 'MaxPrison_Tower_NW', cat: 'wall' },
      { center: [20.5, 5.5, -18.5], size: [2.2, 5.5, 2.2], name: 'MaxPrison_Tower_NE', cat: 'wall' },
      // Central Maximum Security Cellblock Hall (doorway at Z=+5.5 facing South yard)
      { center: [-6.4, 2.9, 5.5], size: [4.6, 2.9, 0.35], name: 'MaxPrison_Block_FL', cat: 'wall' },
      { center: [6.4, 2.9, 5.5], size: [4.6, 2.9, 0.35], name: 'MaxPrison_Block_FR', cat: 'wall' },
      { center: [0, 4.9, 5.5], size: [2.0, 0.9, 0.35], name: 'MaxPrison_Block_Header', cat: 'wall' },
      { center: [0, 2.9, -6.5], size: [11.0, 2.9, 0.35], name: 'MaxPrison_Block_Back', cat: 'wall' },
      { center: [-10.65, 2.9, -0.5], size: [0.35, 2.9, 6.0], name: 'MaxPrison_Block_W', cat: 'wall' },
      { center: [10.65, 2.9, -0.5], size: [0.35, 2.9, 6.0], name: 'MaxPrison_Block_E', cat: 'wall' },
      { center: [0, 6.0, -0.5], size: [11.4, 0.25, 6.4], name: 'MaxPrison_Block_Roof', cat: 'floor' },
    ];
    addMesh(
      'maxprison_shell',
      ProceduralModels.combineBoxes(
        maxPrisonSpecs.map((s) => ({ center: s.center, size: s.size })),
        'MaxSecurityPrison_Shell'
      ),
      'prison_concrete'
    );
    addMesh(
      'maxprison_bars_doors',
      ProceduralModels.combineBoxes(
        [
          // Watchtower observation windows
          { center: [-20.5, 9.6, 18.5], size: [2.5, 0.65, 2.5] },
          { center: [20.5, 9.6, 18.5], size: [2.5, 0.65, 2.5] },
          { center: [-20.5, 9.6, -18.5], size: [2.5, 0.65, 2.5] },
          { center: [20.5, 9.6, -18.5], size: [2.5, 0.65, 2.5] },
          // Perimeter Razor-Wire Top Fence Stanchions along all 4 Blast Walls
          { center: [-12.5, 7.65, 19.4], size: [9.5, 0.42, 0.14] },
          { center: [12.5, 7.65, 19.4], size: [9.5, 0.42, 0.14] },
          { center: [0, 7.65, -19.4], size: [22.0, 0.42, 0.14] },
          { center: [-21.4, 7.65, 0], size: [0.14, 0.42, 19.4] },
          { center: [21.4, 7.65, 0], size: [0.14, 0.42, 19.4] },
          // Courtyard Exercise Frame, Workout Benches & Basketball Hoop
          { center: [13.5, 1.4, 12.0], size: [0.12, 1.4, 0.12] },
          { center: [15.5, 1.4, 12.0], size: [0.12, 1.4, 0.12] },
          { center: [14.5, 2.7, 12.0], size: [1.1, 0.08, 0.08] },
          { center: [-14.0, 0.55, 12.0], size: [1.4, 0.16, 0.45] },
          { center: [-14.0, 0.55, 14.5], size: [1.4, 0.16, 0.45] },
          { center: [16.5, 2.1, -10.0], size: [0.14, 2.1, 0.14] }, // Basketball post
          { center: [15.8, 3.6, -10.0], size: [0.08, 0.55, 0.85] }, // Backboard
          // Cellblock interior steel bars, 4 cell partitions & catwalk railing
          { center: [-6.0, 2.2, -1.0], size: [0.08, 2.1, 4.2] },
          { center: [6.0, 2.2, -1.0], size: [0.08, 2.1, 4.2] },
          { center: [-8.2, 2.2, 0.5], size: [2.2, 2.1, 0.12] },
          { center: [8.2, 2.2, 0.5], size: [2.2, 2.1, 0.12] },
          { center: [-8.2, 2.2, -3.2], size: [2.2, 2.1, 0.12] },
          { center: [8.2, 2.2, -3.2], size: [2.2, 2.1, 0.12] },
          { center: [0, 3.25, 6.2], size: [10.4, 0.08, 0.08] }, // Exterior cellblock catwalk rail
        ],
        'MaxSecurityPrison_Steel'
      ),
      'prison_bars'
    );
    addMesh(
      'maxprison_beacons',
      ProceduralModels.combineBoxes(
        [
          { center: [-20.5, 11.4, 18.5], size: [0.55, 0.45, 0.55] },
          { center: [20.5, 11.4, 18.5], size: [0.55, 0.45, 0.55] },
          { center: [-20.5, 11.4, -18.5], size: [0.55, 0.45, 0.55] },
          { center: [20.5, 11.4, -18.5], size: [0.55, 0.45, 0.55] },
          { center: [-3.4, 7.6, 19.6], size: [0.40, 0.40, 0.40] },
          { center: [3.4, 7.6, 19.6], size: [0.40, 0.40, 0.40] },
          // Yard floodlights & interior cellblock lights
          { center: [-11.5, 6.8, 18.6], size: [0.65, 0.25, 0.25] },
          { center: [11.5, 6.8, 18.6], size: [0.65, 0.25, 0.25] },
          { center: [0, 5.65, -0.5], size: [1.8, 0.08, 0.35] },
        ],
        'MaxSecurityPrison_Beacons'
      ),
      'prison_beacon_amber'
    );
    addMesh(
      'maxprison_sign',
      ProceduralModels.create3DTextMesh('MAX PRISON', 0.95, 0.24, 'MaxPrison_Sign3D'),
      'prison_beacon_amber'
    );

    // 2o. Periphery Street & Alley Garbage Collection Meshes (Trash Bags & Crushed Cardboard Piles)
    addMesh(
      'garbage_bag_pile',
      ProceduralModels.combineBoxes(
        [
          { center: [0, 0.24, 0], size: [0.34, 0.24, 0.32] },
          { center: [0.32, 0.18, 0.18], size: [0.24, 0.18, 0.22] },
          { center: [-0.26, 0.20, -0.18], size: [0.22, 0.20, 0.20] },
          { center: [0.05, 0.52, -0.02], size: [0.10, 0.06, 0.10] }, // Tied bag knot
        ],
        'City_Garbage_Bags'
      ),
      'garbage_bag'
    );
    addMesh(
      'garbage_crate_pile',
      ProceduralModels.combineBoxes(
        [
          { center: [0, 0.20, 0], size: [0.38, 0.20, 0.30] },
          { center: [-0.28, 0.14, 0.24], size: [0.24, 0.14, 0.22] },
          { center: [0.22, 0.44, -0.05], size: [0.20, 0.08, 0.18] },
        ],
        'City_Garbage_Crates'
      ),
      'garbage_cardboard'
    );

    // 2p. Low-Poly Multi-Puff Atmospheric Sky Cloud Clusters (Non-shadow-casting via "cloud" mesh name)
    addMesh(
      'cloud_cluster_a',
      ProceduralModels.combineBoxes(
        [
          { center: [0, 0, 0], size: [7.5, 2.2, 4.2] },
          { center: [-4.8, 0.6, 0.5], size: [4.6, 1.9, 3.2] },
          { center: [4.5, 0.4, -0.4], size: [4.8, 1.8, 3.3] },
          { center: [-1.1, 1.6, 0.2], size: [4.4, 1.8, 2.9] },
          { center: [2.4, 1.2, 0.6], size: [3.2, 1.5, 2.4] },
        ],
        'City_Sky_Cloud_A'
      ),
      'cloud_sky'
    );
    addMesh(
      'cloud_cluster_b',
      ProceduralModels.combineBoxes(
        [
          { center: [0, 0, 0], size: [9.5, 2.4, 4.8] },
          { center: [-6.2, -0.2, 0.8], size: [4.2, 1.7, 3.1] },
          { center: [6.0, 0.3, -0.7], size: [4.5, 1.8, 3.2] },
          { center: [0.8, 1.9, 0.1], size: [5.2, 1.9, 3.3] },
          { center: [-2.8, 1.5, -0.5], size: [3.6, 1.5, 2.5] },
        ],
        'City_Sky_Cloud_B'
      ),
      'cloud_sky'
    );
    addMesh(
      'cloud_cluster_c',
      ProceduralModels.combineBoxes(
        [
          { center: [0, 0, 0], size: [6.2, 1.9, 3.8] },
          { center: [-3.4, 0.7, -0.4], size: [3.4, 1.5, 2.6] },
          { center: [3.2, 0.5, 0.5], size: [3.3, 1.4, 2.5] },
          { center: [0.0, 1.4, 0.0], size: [3.2, 1.4, 2.4] },
        ],
        'City_Sky_Cloud_C'
      ),
      'cloud_sky'
    );

    // 2q. City Parks, Memorial Cemetery, Starlight Luna Park & Metro Arena Stadium Meshes
    addMesh('park_lawn_1x1', CityBuilder.createBoxMesh('City_Park_Lawn', [0, 0.025, 0], [0.5, 0.025, 0.5]), 'park_grass');
    addMesh('cemetery_lawn_1x1', CityBuilder.createBoxMesh('City_Cemetery_Lawn', [0, 0.025, 0], [0.5, 0.025, 0.5]), 'cemetery_grass');
    addMesh(
      'park_fountain_stone',
      ProceduralModels.combineBoxes(
        [
          { center: [0, 0.25, 0], size: [3.2, 0.25, 3.2] },
          { center: [0, 0.65, 3.0], size: [3.2, 0.30, 0.25] },
          { center: [0, 0.65, -3.0], size: [3.2, 0.30, 0.25] },
          { center: [-3.0, 0.65, 0], size: [0.25, 0.30, 2.8] },
          { center: [3.0, 0.65, 0], size: [0.25, 0.30, 2.8] },
          { center: [0, 1.35, 0], size: [0.52, 1.15, 0.52] },
          { center: [0, 2.05, 0], size: [1.15, 0.16, 1.15] },
        ],
        'Park_Fountain_Stone'
      ),
      'granite_light'
    );
    addMesh(
      'park_fountain_water',
      ProceduralModels.combineBoxes(
        [
          { center: [0, 0.68, 0], size: [2.75, 0.12, 2.75] },
          { center: [0, 2.75, 0], size: [0.22, 0.65, 0.22] },
        ],
        'Park_Fountain_Water'
      ),
      'fountain_water'
    );
    addMesh(
      'park_gazebo',
      ProceduralModels.combineBoxes(
        [
          { center: [0, 0.18, 0], size: [3.6, 0.18, 3.6] },
          { center: [-3.1, 1.65, -3.1], size: [0.16, 1.5, 0.16] },
          { center: [3.1, 1.65, -3.1], size: [0.16, 1.5, 0.16] },
          { center: [-3.1, 1.65, 3.1], size: [0.16, 1.5, 0.16] },
          { center: [3.1, 1.65, 3.1], size: [0.16, 1.5, 0.16] },
          { center: [0, 3.35, 0], size: [4.1, 0.22, 4.1] },
          { center: [0, 3.85, 0], size: [2.8, 0.32, 2.8] },
          { center: [0, 4.35, 0], size: [1.3, 0.28, 1.3] },
        ],
        'Park_Gazebo'
      ),
      'wood_door'
    );
    addMesh(
      'park_bench',
      ProceduralModels.combineBoxes(
        [
          { center: [0, 0.48, 0], size: [1.05, 0.06, 0.28] },
          { center: [0, 0.82, -0.22], size: [1.05, 0.24, 0.05] },
          { center: [-0.85, 0.24, 0], size: [0.08, 0.24, 0.24] },
          { center: [0.85, 0.24, 0], size: [0.08, 0.24, 0.24] },
        ],
        'Park_Bench'
      ),
      'wood_door'
    );
    addMesh('flower_patch', CityBuilder.createBoxMesh('Park_Flower_Bed', [0, 0.12, 0], [1.4, 0.12, 0.7]), 'flower_pink');

    // Cemetery Assets: Gothic Mausoleum, Headstones, Crosses, Obelisks, Cypress Trees & Iron Arch Gate
    addMesh(
      'cemetery_mausoleum_body',
      ProceduralModels.combineBoxes(
        [
          { center: [0, 0.15, 0], size: [4.8, 0.15, 5.4] },
          { center: [-2.8, 2.1, 4.6], size: [1.4, 2.1, 0.35] },
          { center: [2.8, 2.1, 4.6], size: [1.4, 2.1, 0.35] },
          { center: [0, 3.6, 4.6], size: [1.5, 0.65, 0.35] },
          { center: [0, 2.1, -4.6], size: [4.4, 2.1, 0.35] },
          { center: [-4.2, 2.1, 0], size: [0.35, 2.1, 4.6] },
          { center: [4.2, 2.1, 0], size: [0.35, 2.1, 4.6] },
        ],
        'Cemetery_Mausoleum_Walls'
      ),
      'granite_light'
    );
    addMesh(
      'cemetery_mausoleum_roof',
      CityBuilder.createGableRoofMesh('Cemetery_Mausoleum_Roof', 4.8, 4.2, 2.2, 5.2),
      'granite_dark'
    );
    addMesh(
      'gravestone_tablet',
      ProceduralModels.combineBoxes(
        [
          { center: [0, 0.14, 0], size: [0.58, 0.14, 0.34] },
          { center: [0, 0.72, 0], size: [0.42, 0.46, 0.14] },
          { center: [0, 1.24, 0], size: [0.28, 0.12, 0.14] },
        ],
        'Cemetery_Headstone'
      ),
      'granite_light'
    );
    addMesh(
      'gravestone_cross',
      ProceduralModels.combineBoxes(
        [
          { center: [0, 0.14, 0], size: [0.55, 0.14, 0.45] },
          { center: [0, 0.92, 0], size: [0.14, 0.72, 0.14] },
          { center: [0, 1.18, 0], size: [0.46, 0.12, 0.12] },
        ],
        'Cemetery_CelticCross'
      ),
      'granite_dark'
    );
    addMesh(
      'gravestone_obelisk',
      ProceduralModels.combineBoxes(
        [
          { center: [0, 0.25, 0], size: [0.85, 0.25, 0.85] },
          { center: [0, 1.25, 0], size: [0.46, 0.85, 0.46] },
          { center: [0, 2.45, 0], size: [0.26, 0.45, 0.26] },
        ],
        'Cemetery_Obelisk'
      ),
      'granite_light'
    );
    addMesh('candle_lantern', CityBuilder.createBoxMesh('Cemetery_Candle', [0, 0.38, 0], [0.09, 0.12, 0.09]), 'candle_glow');
    addMesh(
      'cypress_foliage',
      ProceduralModels.combineBoxes(
        [
          { center: [0, 2.2, 0], size: [0.85, 1.2, 0.85] },
          { center: [0, 3.8, 0], size: [0.62, 1.0, 0.62] },
          { center: [0, 5.1, 0], size: [0.35, 0.75, 0.35] },
        ],
        'Cemetery_Cypress'
      ),
      'cypress_dark'
    );
    addMesh(
      'cemetery_arch',
      ProceduralModels.combineBoxes(
        [
          { center: [-4.8, 2.2, 0], size: [0.45, 2.2, 0.45] },
          { center: [4.8, 2.2, 0], size: [0.45, 2.2, 0.45] },
          { center: [0, 4.4, 0], size: [5.2, 0.32, 0.35] },
        ],
        'Cemetery_GateArch'
      ),
      'granite_dark'
    );
    addMesh('cemetery_sign', ProceduralModels.create3DTextMesh('MEMORIAL', 0.65, 0.16, 'Cemetery_Sign3D'), 'granite_light');

    // Starlight Luna Park Meshes: Neon Arch, Ferris Wheel Support/Rim/Gondola, Carousel Canopy/Deck, Sky Drop Tower/Car, Game Stalls
    addMesh(
      'luna_arch_posts',
      ProceduralModels.combineBoxes(
        [
          { center: [-4.8, 2.8, 0], size: [0.55, 2.8, 0.55] },
          { center: [4.8, 2.8, 0], size: [0.55, 2.8, 0.55] },
          { center: [0, 5.4, 0], size: [5.4, 0.55, 0.55] },
        ],
        'LunaPark_EntranceArch'
      ),
      'carnival_neon_pink'
    );
    addMesh('luna_sign', ProceduralModels.create3DTextMesh('LUNA PARK', 0.78, 0.18, 'LunaPark_Sign3D'), 'carnival_neon_cyan');
    addMesh(
      'ferris_support_legs',
      ProceduralModels.combineBoxes(
        [
          { center: [-3.2, 7.2, -1.6], size: [0.38, 7.2, 0.38] },
          { center: [3.2, 7.2, -1.6], size: [0.38, 7.2, 0.38] },
          { center: [-3.2, 7.2, 1.6], size: [0.38, 7.2, 0.38] },
          { center: [3.2, 7.2, 1.6], size: [0.38, 7.2, 0.38] },
          { center: [0, 14.0, -1.6], size: [3.6, 0.38, 0.38] },
          { center: [0, 14.0, 1.6], size: [3.6, 0.38, 0.38] },
          { center: [0, 0.25, 0], size: [4.6, 0.25, 2.6] },
        ],
        'Ferris_SupportFrame'
      ),
      'carnival_neon_cyan'
    );
    addMesh('ferris_wheel_rim', CityBuilder.createFerrisWheelRimMesh('Ferris_Wheel_Rim', 10.6, 12), 'carnival_gold');
    addMesh(
      'ferris_gondola_pod',
      ProceduralModels.combineBoxes(
        [
          { center: [0, -0.85, 0], size: [0.95, 0.65, 0.72] },
          { center: [0, 0.05, 0], size: [0.98, 0.14, 0.75] },
          { center: [-0.85, -0.35, 0], size: [0.06, 0.42, 0.06] },
          { center: [0.85, -0.35, 0], size: [0.06, 0.42, 0.06] },
        ],
        'Ferris_Gondola'
      ),
      'carnival_neon_pink'
    );
    addMesh(
      'carousel_tent',
      ProceduralModels.combineBoxes(
        [
          { center: [0, 2.6, 0], size: [0.42, 2.6, 0.42] },
          { center: [0, 4.9, 0], size: [5.4, 0.35, 5.4] },
          { center: [0, 5.7, 0], size: [3.6, 0.45, 3.6] },
          { center: [0, 6.6, 0], size: [1.6, 0.45, 1.6] },
          { center: [0, 7.5, 0], size: [0.45, 0.45, 0.45] },
        ],
        'Carousel_Canopy'
      ),
      'carnival_red_white'
    );
    addMesh(
      'carousel_deck_horses',
      ProceduralModels.combineBoxes(
        [
          { center: [0, 0.26, 0], size: [4.8, 0.22, 4.8] },
          // 6 colorful riding horse mounts spaced cleanly around ring r=3.4
          { center: [3.4, 1.15, 0], size: [0.34, 0.38, 0.78] },
          { center: [-3.4, 1.15, 0], size: [0.34, 0.38, 0.78] },
          { center: [1.7, 1.45, 2.95], size: [0.34, 0.38, 0.78] },
          { center: [-1.7, 1.45, 2.95], size: [0.34, 0.38, 0.78] },
          { center: [1.7, 1.15, -2.95], size: [0.34, 0.38, 0.78] },
          { center: [-1.7, 1.15, -2.95], size: [0.34, 0.38, 0.78] },
        ],
        'Carousel_Deck_Horses'
      ),
      'carnival_gold'
    );
    addMesh(
      'drop_tower_spire',
      ProceduralModels.combineBoxes(
        [
          { center: [0, 0.25, 0], size: [2.6, 0.25, 2.6] },
          { center: [0, 13.5, 0], size: [1.1, 13.5, 1.1] },
          { center: [0, 27.6, 0], size: [1.75, 0.65, 1.75] },
        ],
        'DropTower_Spire'
      ),
      'carnival_neon_cyan'
    );
    addMesh(
      'drop_tower_gondola',
      ProceduralModels.combineBoxes(
        [
          { center: [0, 0.45, -1.45], size: [2.2, 0.45, 0.42] },
          { center: [0, 0.45, 1.45], size: [2.2, 0.45, 0.42] },
          { center: [-1.45, 0.45, 0], size: [0.42, 0.45, 1.6] },
          { center: [1.45, 0.45, 0], size: [0.42, 0.45, 1.6] },
        ],
        'DropTower_Gondola'
      ),
      'carnival_neon_pink'
    );
    addMesh(
      'carnival_booth',
      ProceduralModels.combineBoxes(
        [
          { center: [0, 1.5, 0], size: [2.2, 1.5, 1.6] },
          { center: [0, 3.25, 0.25], size: [2.5, 0.35, 1.9] },
        ],
        'Carnival_Booth'
      ),
      'carnival_red_white'
    );

    // Metro Arena Drive-In Football Stadium Meshes
    addMesh('stadium_turf_mesh', CityBuilder.createBoxMesh('Stadium_Turf', [0, 0.03, 0], [34.5, 0.03, 48.5]), 'stadium_turf');
    addMesh(
      'stadium_pitch_lines',
      ProceduralModels.combineBoxes(
        [
          // Outer boundary touchlines (Pitch inner box: X ±31, Z ±45)
          { center: [0, 0.068, -45], size: [31.2, 0.008, 0.18] },
          { center: [0, 0.068, 45], size: [31.2, 0.008, 0.18] },
          { center: [-31, 0.068, 0], size: [0.18, 0.008, 45.0] },
          { center: [31, 0.068, 0], size: [0.18, 0.008, 45.0] },
          // Halfway line
          { center: [0, 0.068, 0], size: [31.0, 0.008, 0.16] },
          // Penalty boxes (North & South)
          { center: [0, 0.068, -32], size: [14.0, 0.008, 0.14] },
          { center: [-14, 0.068, -38.5], size: [0.14, 0.008, 6.5] },
          { center: [14, 0.068, -38.5], size: [0.14, 0.008, 6.5] },
          { center: [0, 0.068, 32], size: [14.0, 0.008, 0.14] },
          { center: [-14, 0.068, 38.5], size: [0.14, 0.008, 6.5] },
          { center: [14, 0.068, 38.5], size: [0.14, 0.008, 6.5] },
          // Center circle octagon & center spot
          { center: [0, 0.069, 0], size: [0.45, 0.008, 0.45] },
          { center: [0, 0.068, 8.2], size: [3.2, 0.008, 0.12] },
          { center: [0, 0.068, -8.2], size: [3.2, 0.008, 0.12] },
          { center: [8.2, 0.068, 0], size: [0.12, 0.008, 3.2] },
          { center: [-8.2, 0.068, 0], size: [0.12, 0.008, 3.2] },
        ],
        'Stadium_Pitch_Chalk'
      ),
      'stadium_chalk'
    );
    addMesh(
      'stadium_goal',
      ProceduralModels.combineBoxes(
        [
          { center: [-4.5, 1.45, 0], size: [0.12, 1.45, 0.12] },
          { center: [4.5, 1.45, 0], size: [0.12, 1.45, 0.12] },
          { center: [0, 2.85, 0], size: [4.62, 0.12, 0.12] },
          // Rear net frame bars
          { center: [-4.5, 1.45, -1.6], size: [0.08, 1.45, 0.08] },
          { center: [4.5, 1.45, -1.6], size: [0.08, 1.45, 0.08] },
          { center: [0, 2.85, -1.6], size: [4.5, 0.08, 0.08] },
          { center: [-4.5, 2.85, -0.8], size: [0.08, 0.08, 0.8] },
          { center: [4.5, 2.85, -0.8], size: [0.08, 0.08, 0.8] },
        ],
        'Stadium_Goal_Frame'
      ),
      'stadium_chalk'
    );
    // Stadium Bleachers: Longitudinal half stand (for W & E sides split by 14m center car tunnel!)
    addMesh(
      'stadium_stand_side',
      ProceduralModels.combineBoxes(
        [
          { center: [-3.2, 0.9, 0], size: [1.4, 0.9, 25.0] },
          { center: [-0.6, 2.1, 0], size: [1.4, 2.1, 25.0] },
          { center: [2.0, 3.4, 0], size: [1.4, 3.4, 25.0] },
          { center: [4.2, 4.4, 0], size: [0.8, 4.4, 25.0] },
        ],
        'Stadium_Bleacher_Side'
      ),
      'stadium_bleacher'
    );
    addMesh(
      'stadium_seats_side',
      ProceduralModels.combineBoxes(
        [
          { center: [-3.2, 1.92, 0], size: [0.9, 0.12, 24.4] },
          { center: [-0.6, 4.32, 0], size: [0.9, 0.12, 24.4] },
          { center: [2.0, 6.92, 0], size: [0.9, 0.12, 24.4] },
        ],
        'Stadium_Seats_Side'
      ),
      'stadium_seat_red'
    );
    // Endline stand half (for N & S sides split by 14m center car tunnel!)
    addMesh(
      'stadium_stand_end',
      ProceduralModels.combineBoxes(
        [
          { center: [0, 0.9, -3.2], size: [18.0, 0.9, 1.4] },
          { center: [0, 2.1, -0.6], size: [18.0, 2.1, 1.4] },
          { center: [0, 3.4, 2.0], size: [18.0, 3.4, 1.4] },
          { center: [0, 4.4, 4.2], size: [18.0, 4.4, 0.8] },
        ],
        'Stadium_Bleacher_End'
      ),
      'stadium_bleacher'
    );
    addMesh(
      'stadium_seats_end',
      ProceduralModels.combineBoxes(
        [
          { center: [0, 1.92, -3.2], size: [17.4, 0.12, 0.9] },
          { center: [0, 4.32, -0.6], size: [17.4, 0.12, 0.9] },
          { center: [0, 6.92, 2.0], size: [17.4, 0.12, 0.9] },
        ],
        'Stadium_Seats_End'
      ),
      'stadium_seat_blue'
    );
    // High Stadium Tunnel Arch Lintel (Y = 5.6..8.4 above 14m wide tunnel opening)
    addMesh('stadium_tunnel_arch', CityBuilder.createBoxMesh('Stadium_Tunnel_Arch', [0, 7.0, 0], [5.0, 1.4, 8.2]), 'stadium_bleacher');
    addMesh('stadium_sign', ProceduralModels.create3DTextMesh('METRO ARENA', 0.95, 0.22, 'Stadium_Sign3D'), 'carnival_gold');
    addMesh(
      'stadium_flood_pole',
      ProceduralModels.combineBoxes(
        [
          { center: [0, 9.5, 0], size: [0.42, 9.5, 0.42] },
          { center: [0, 19.2, 0], size: [2.2, 0.6, 0.5] },
        ],
        'Stadium_Flood_Mast'
      ),
      'billboard_steel'
    );
    addMesh('stadium_flood_lamp', CityBuilder.createBoxMesh('Stadium_Flood_Lamp', [0, 19.2, 0.55], [2.0, 0.5, 0.18]), 'stadium_floodlight');
    addMesh('soccer_ball', CityBuilder.createSoccerBallMesh('Stadium_Soccer_Ball', 0.28), 'ball_white');


    // ==================== 3. PLACE MEGA CITY STREETS & SIDEWALKS ====================
    const placeRoad = (cx: number, cz: number, widthX: number, depthZ: number, name: string) => {
      // Subdivide long avenues/streets cleanly so frustum culling skips off-screen segments
      const segsX = Math.max(1, Math.ceil(widthX / 38));
      const segsZ = Math.max(1, Math.ceil(depthZ / 38));
      const chunkW = widthX / segsX;
      const chunkD = depthZ / segsZ;
      const startX = cx - widthX * 0.5 + chunkW * 0.5;
      const startZ = cz - depthZ * 0.5 + chunkD * 0.5;
      const rad = Math.hypot(chunkW * 0.5, chunkD * 0.5) + 0.5;

      for (let ix = 0; ix < segsX; ix++) {
        for (let iz = 0; iz < segsZ; iz++) {
          const px = startX + ix * chunkW;
          const pz = startZ + iz * chunkD;
          placements.push({
            meshKey: 'road_1x1',
            materialKey: 'asphalt',
            position: [px, 0, pz],
            rotationY: 0,
            scale: [chunkW, 1, chunkD],
            name: segsX === 1 && segsZ === 1 ? name : `${name}_Seg_${ix}_${iz}`,
            sphereRadius: rad,
          });
        }
      }
    };

    const placeSidewalk = (cx: number, cz: number, widthX: number, depthZ: number, name: string) => {
      const segsX = Math.max(1, Math.ceil(widthX / 26));
      const segsZ = Math.max(1, Math.ceil(depthZ / 26));
      const chunkW = widthX / segsX;
      const chunkD = depthZ / segsZ;
      const startX = cx - widthX * 0.5 + chunkW * 0.5;
      const startZ = cz - depthZ * 0.5 + chunkD * 0.5;
      const rad = Math.hypot(chunkW * 0.5, chunkD * 0.5) + 0.5;

      for (let ix = 0; ix < segsX; ix++) {
        for (let iz = 0; iz < segsZ; iz++) {
          placements.push({
            meshKey: 'sidewalk_1x1',
            materialKey: 'sidewalk',
            position: [startX + ix * chunkW, 0, startZ + iz * chunkD],
            rotationY: 0,
            scale: [chunkW, 1, chunkD],
            name: segsX === 1 && segsZ === 1 ? name : `${name}_Seg_${ix}_${iz}`,
            sphereRadius: rad,
          });
        }
      }

      colliders.push({
        id: `sw_${name}`,
        name,
        center: [cx, 0.09, cz],
        size: [widthX * 0.5, 0.09, depthZ * 0.5],
        category: 'floor',
      });
    };

    // ==================== 3b. 7x9 MEGA CITY STREETS, 3 PARKS, CEMETERY, LUNA PARK & DRIVE-IN STADIUM ====================
    // 7 Mega City East-West Avenues (width = 13m: Z = -174, -104, -34, +34, +104, +174, +244; X = -244..306)
    const ewAvenues = [
      { z: -174, name: 'Northern_Outer_Pkwy' },
      { z: -104, name: 'FarNorth_Parkway' },
      { z: -34, name: 'North_Avenue' },
      { z: 34, name: 'Main_Boulevard' },
      { z: 104, name: 'South_Boulevard' },
      { z: 174, name: 'Metro_Ring_South' },
      { z: 244, name: 'Southern_Outer_Ring' },
    ];
    for (const av of ewAvenues) {
      placeRoad(31, av.z, 550, 13, av.name);
      for (let x = -236; x <= 298; x += 8) {
        placements.push({
          meshKey: 'stripe_ew',
          materialKey: 'road_yellow',
          position: [x, 0, av.z],
          rotationY: 0,
          name: `${av.name}_Stripe_${x}`,
          sphereRadius: 2.0,
        });
      }
    }

    // Highway spur extending Civic Street north from Northern Outer Pkwy (Z=-174) directly to Maximum Security Prison Gate (Z=-200)
    placeRoad(-32, -193, 13, 28, 'Prison_Access_Highway');
    for (let z = -202; z <= -180; z += 8) {
      placements.push({
        meshKey: 'stripe_ns',
        materialKey: 'road_yellow',
        position: [-32, 0, z],
        rotationY: 0,
        name: `Prison_Hwy_Stripe_${z}`,
        sphereRadius: 2.0,
      });
    }

    // 9 Mega City North-South Streets (width = 13m: X = -224, -160, -96, -32, +30, +96, +160, +224, +288; Z = -187..257)
    const nsStreets = [
      { x: -224, name: 'Western_Beltway' },
      { x: -160, name: 'West_Perimeter_Hwy' },
      { x: -96, name: 'West_Avenue' },
      { x: -32, name: 'Civic_Street' },
      { x: 30, name: 'Commerce_Street' },
      { x: 96, name: 'Market_Street' },
      { x: 160, name: 'East_Boulevard' },
      { x: 224, name: 'Harbor_Expressway' },
      { x: 288, name: 'Stadium_Harbor_Blvd' },
    ];
    for (const st of nsStreets) {
      placeRoad(st.x, 35, 13, 444, st.name);
      for (let z = -180; z <= 250; z += 8) {
        if (
          Math.abs(z + 174) < 8 ||
          Math.abs(z + 104) < 8 ||
          Math.abs(z + 34) < 8 ||
          Math.abs(z - 34) < 8 ||
          Math.abs(z - 104) < 8 ||
          Math.abs(z - 174) < 8 ||
          Math.abs(z - 244) < 8
        ) {
          continue;
        }
        placements.push({
          meshKey: 'stripe_ns',
          materialKey: 'road_yellow',
          position: [st.x, 0, z],
          rotationY: 0,
          name: `${st.name}_Stripe_${z}`,
          sphereRadius: 2.0,
        });
      }
    }

    // Wide Drive-In Road connecting Stadium_Harbor_Blvd (X=288, Z=68) directly into Metro Arena Football Pitch!
    placeRoad(302, 68, 28, 15, 'Stadium_Driveway_West');

    // Zebra Crosswalks at busy Main Boulevard & North/South intersections
    for (const crossX of [-88, -24, 22, 38, 88, 104, 152, 216, 280]) {
      for (let off = -4.2; off <= 4.2; off += 1.4) {
        placements.push({
          meshKey: 'crosswalk_bar',
          materialKey: 'road_white',
          position: [crossX, 0, 34 + off],
          rotationY: Math.PI * 0.5,
          name: `Crosswalk_Main_${crossX}_${off.toFixed(1)}`,
          sphereRadius: 1.8,
        });
      }
    }
    for (const crossX of [-24, 22, 38, 88, 152]) {
      for (let off = -4.2; off <= 4.2; off += 1.4) {
        placements.push({
          meshKey: 'crosswalk_bar',
          materialKey: 'road_white',
          position: [crossX, 0, 104 + off],
          rotationY: Math.PI * 0.5,
          name: `Crosswalk_South_${crossX}_${off.toFixed(1)}`,
          sphereRadius: 1.8,
        });
      }
    }

    // Sidewalks framing downtown & outer blocks cleanly outside Main Tower entrance plaza (X: -12..12)
    placeSidewalk(-17, 26.2, 14, 2.6, 'MainBlvd_North_SW_L');
    placeSidewalk(18, 26.2, 12, 2.6, 'MainBlvd_North_SW_R');
    placeSidewalk(60, 26.2, 46, 2.6, 'SecondaryTower_North_SW');
    placeSidewalk(128, 26.2, 50, 2.6, 'East_North_SW');
    placeSidewalk(192, 26.2, 50, 2.6, 'FarEast_North_SW');
    placeSidewalk(256, 26.2, 50, 2.6, 'StadiumApproach_North_SW');
    placeSidewalk(-64, 26.2, 50, 2.6, 'West_North_SW');
    placeSidewalk(-128, 26.2, 50, 2.6, 'FarWest_North_SW');
    placeSidewalk(-192, 26.2, 50, 2.6, 'OuterWest_North_SW');

    placeSidewalk(-1, 41.8, 48, 2.8, 'MainBlvd_South_Central_SW');
    placeSidewalk(60, 41.8, 48, 2.8, 'MainBlvd_South_East_SW');
    placeSidewalk(-64, 41.8, 50, 2.8, 'MainBlvd_South_West_SW');
    placeSidewalk(-128, 41.8, 50, 2.8, 'MainBlvd_South_FarWest_SW');
    placeSidewalk(-192, 41.8, 50, 2.8, 'MainBlvd_South_OuterWest_SW');
    placeSidewalk(128, 41.8, 50, 2.8, 'MainBlvd_South_FarEast_SW');
    placeSidewalk(192, 41.8, 50, 2.8, 'MainBlvd_South_Harbor_SW');
    placeSidewalk(256, 41.8, 50, 2.8, 'MainBlvd_South_Stadium_SW');

    placeSidewalk(-1, -26.2, 48, 2.4, 'NorthAve_Tower_SW');
    placeSidewalk(60, -26.2, 48, 2.4, 'NorthAve_Secondary_SW');
    placeSidewalk(-128, -41.8, 50, 2.8, 'NorthAve_FarWest_SW');
    placeSidewalk(-64, -41.8, 50, 2.8, 'NorthAve_Houses_West_SW');
    placeSidewalk(-1, -41.8, 48, 2.8, 'NorthAve_Houses_Central_SW');
    placeSidewalk(60, -41.8, 48, 2.8, 'NorthAve_Houses_East_SW');
    placeSidewalk(128, -41.8, 50, 2.8, 'NorthAve_Houses_FarEast_SW');
    placeSidewalk(192, -41.8, 50, 2.8, 'NorthAve_Houses_Harbor_SW');

    placeSidewalk(-64, 96.2, 50, 2.6, 'SouthBlvd_West_SW');
    placeSidewalk(-1, 96.2, 48, 2.6, 'SouthBlvd_Central_SW');
    placeSidewalk(60, 96.2, 48, 2.6, 'SouthBlvd_East_SW');
    placeSidewalk(128, 96.2, 50, 2.6, 'SouthBlvd_FarEast_SW');

    // Streetlamps across Mega City
    const placeStreetLamp = (x: number, z: number, rotY: number, idx: number) => {
      placements.push({
        meshKey: 'lamp_post',
        materialKey: 'lamp_pole',
        position: [x, 0, z],
        rotationY: rotY,
        name: `StreetLamp_Pole_${idx}`,
        sphereRadius: 5.0,
      });
      placements.push({
        meshKey: 'lamp_bulb',
        materialKey: 'lamp_glow',
        position: [x, 0, z],
        rotationY: rotY,
        name: `StreetLamp_Bulb_${idx}`,
        sphereRadius: 5.0,
      });
      colliders.push({
        id: `lamp_${idx}`,
        name: `StreetLamp_${idx}`,
        center: [x, 2.2, z],
        size: [0.16, 2.2, 0.16],
        category: 'wall',
      });
    };

    let lampIdx = 0;
    for (const lx of [-208, -176, -144, -112, -80, -48, -18, 16, 44, 76, 112, 144, 176, 208, 240, 272]) {
      placeStreetLamp(lx, 26.8, 0, lampIdx++);
      placeStreetLamp(lx, 41.2, Math.PI, lampIdx++);
    }
    for (const lx of [-200, -136, -72, -14, 48, 118, 184, 248]) {
      placeStreetLamp(lx, -26.8, Math.PI, lampIdx++);
      placeStreetLamp(lx, 96.8, 0, lampIdx++);
      placeStreetLamp(lx, 111.2, Math.PI, lampIdx++);
    }

    // Roadside Shade Trees along Mega City Boulevards & Suburbs
    const treePositions: [number, number][] = [
      [-208, 42.0], [-146, 42.0], [-112, 42.0], [-84, 42.0], [-42, 42.0], [10, 42.0], [40, 42.0], [84, 42.0], [108, 42.0], [176, 42.0], [208, 42.0], [272, 42.0],
      [-208, -42.0], [-146, -42.0], [-112, -42.0], [-84, -42.0], [-44, -42.0], [-20, -42.0], [42, -42.0], [82, -42.0], [110, -42.0], [178, -42.0], [248, -42.0],
      [-146, 96.0], [-84, 96.0], [-44, 96.0], [4, 96.0], [38, 96.0], [82, 96.0], [142, 96.0], [182, 96.0], [248, 96.0],
      [-80, 140.0], [-12, 140.0], [54, 140.0], [122, 140.0],
    ];
    let treeCounter = 0;
    const placeShadeTree = (tx: number, tz: number, prefix: string) => {
      const idx = treeCounter++;
      placements.push({
        meshKey: 'tree_trunk',
        materialKey: 'wood_door',
        position: [tx, 0, tz],
        rotationY: 0,
        name: `${prefix}_Trunk_${idx}`,
        sphereRadius: 3.5,
      });
      placements.push({
        meshKey: 'tree_leaves',
        materialKey: 'tree_foliage',
        position: [tx, 0, tz],
        rotationY: (idx % 4) * (Math.PI * 0.5),
        name: `${prefix}_Leaves_${idx}`,
        sphereRadius: 3.5,
      });
      colliders.push({
        id: `city_tree_${idx}`,
        name: `Tree_${idx}`,
        center: [tx, 1.2, tz],
        size: [0.30, 1.2, 0.30],
        category: 'wall',
      });
    };
    treePositions.forEach(([tx, tz]) => placeShadeTree(tx, tz, 'City_Tree'));

    // ==================== 3c. 3 LUSH CITY PARKS ====================
    const placeCityPark = (cx: number, cz: number, parkTag: string, withGazebo: boolean) => {
      const halfW = 24;
      const halfD = 26;
      // Lawn floor (category: 'floor' so walkable & drivable cleanly)
      placements.push({
        meshKey: 'park_lawn_1x1',
        materialKey: 'park_grass',
        position: [cx, 0, cz],
        rotationY: 0,
        scale: [halfW * 2, 1, halfD * 2],
        name: `${parkTag}_Lawn`,
        sphereRadius: 38,
      });
      colliders.push({
        id: `col_${parkTag}_lawn`,
        name: `${parkTag} Lawn`,
        center: [cx, 0.025, cz],
        size: [halfW, 0.025, halfD],
        category: 'floor',
      });
      // Cross stone paths
      placements.push(
        { meshKey: 'sidewalk_1x1', materialKey: 'sidewalk', position: [cx, 0.01, cz], rotationY: 0, scale: [3.2, 0.4, halfD * 1.95], name: `${parkTag}_PathNS`, sphereRadius: 30 },
        { meshKey: 'sidewalk_1x1', materialKey: 'sidewalk', position: [cx, 0.01, cz], rotationY: 0, scale: [halfW * 1.95, 0.4, 3.2], name: `${parkTag}_PathEW`, sphereRadius: 30 }
      );
      // Central Marble Fountain
      placements.push(
        { meshKey: 'park_fountain_stone', materialKey: 'granite_light', position: [cx, 0, cz], rotationY: 0, name: `${parkTag}_FountainStone`, sphereRadius: 6.0 },
        { meshKey: 'park_fountain_water', materialKey: 'fountain_water', position: [cx, 0, cz], rotationY: 0, name: `${parkTag}_FountainWater`, sphereRadius: 5.0 }
      );
      colliders.push({
        id: `col_${parkTag}_fountain`,
        name: `${parkTag} Fountain`,
        center: [cx, 0.65, cz],
        size: [3.2, 0.65, 3.2],
        category: 'wall',
      });
      // Benches along stone walkways
      const benchSpecs: [number, number, number][] = [
        [cx - 6.5, cz + 2.8, Math.PI],
        [cx + 6.5, cz - 2.8, 0],
        [cx - 2.8, cz - 7.5, Math.PI * 0.5],
        [cx + 2.8, cz + 7.5, -Math.PI * 0.5],
      ];
      benchSpecs.forEach(([bx, bz, br], bi) => {
        placements.push({ meshKey: 'park_bench', materialKey: 'wood_door', position: [bx, 0, bz], rotationY: br, name: `${parkTag}_Bench_${bi}`, sphereRadius: 2.0 });
        colliders.push({ id: `col_${parkTag}_bench_${bi}`, name: `${parkTag} Bench`, center: [bx, 0.45, bz], size: [0.95, 0.45, 0.35], category: 'wall' });
      });
      // Flower beds
      const flowerOffsets: [number, number, string][] = [
        [-10, -10, 'flower_pink'], [10, -10, 'flower_gold'], [-10, 10, 'flower_gold'], [10, 10, 'flower_pink'],
      ];
      flowerOffsets.forEach(([ox, oz, fMat], fi) => {
        placements.push({ meshKey: 'flower_patch', materialKey: fMat, position: [cx + ox, 0, cz + oz], rotationY: fi * 0.5, name: `${parkTag}_Flowers_${fi}`, sphereRadius: 2.2 });
      });
      // Perimeter shade trees & lamps
      for (const [ox, oz] of [[-19, -20], [19, -20], [-19, 20], [19, 20], [-19, 0], [19, 0]] as [number, number][]) {
        placeShadeTree(cx + ox, cz + oz, parkTag);
      }
      placeStreetLamp(cx - 5, cz - 5, 0, lampIdx++);
      placeStreetLamp(cx + 5, cz + 5, Math.PI, lampIdx++);
      if (withGazebo) {
        const gz = cz - 15;
        placements.push({ meshKey: 'park_gazebo', materialKey: 'wood_door', position: [cx, 0, gz], rotationY: 0, name: `${parkTag}_Gazebo`, sphereRadius: 6.5 });
        colliders.push({ id: `col_${parkTag}_gaz_floor`, name: `${parkTag} Gazebo Floor`, center: [cx, 0.18, gz], size: [3.6, 0.18, 3.6], category: 'floor' });
      }
    };
    placeCityPark(-64, -139, 'NW_Central_Park', true);
    placeCityPark(128, -139, 'East_Civic_Park', false);
    placeCityPark(-64, 209, 'South_Fountain_Park', true);

    // ==================== 3d. SILENT REST MEMORIAL CEMETERY ([-192, 0, -139]) ====================
    {
      const cemX = -192;
      const cemZ = -139;
      placements.push(
        { meshKey: 'cemetery_lawn_1x1', materialKey: 'cemetery_grass', position: [cemX, 0, cemZ], rotationY: 0, scale: [48, 1, 52], name: 'Cemetery_Moss_Lawn', sphereRadius: 38 },
        { meshKey: 'sidewalk_1x1', materialKey: 'granite_dark', position: [cemX, 0.01, cemZ], rotationY: 0, scale: [3.4, 0.35, 51], name: 'Cemetery_PathNS', sphereRadius: 30 },
        { meshKey: 'sidewalk_1x1', materialKey: 'granite_dark', position: [cemX, 0.01, cemZ], rotationY: 0, scale: [46, 0.35, 2.8], name: 'Cemetery_PathEW', sphereRadius: 30 }
      );
      colliders.push({ id: 'col_cemetery_lawn', name: 'Cemetery Ground', center: [cemX, 0.025, cemZ], size: [24, 0.025, 26], category: 'floor' });
      // Open South Gate Archway (Z = -113, X = -196.5..-187.5 totally clear!)
      placements.push(
        { meshKey: 'cemetery_arch', materialKey: 'granite_dark', position: [cemX, 0, cemZ + 25.5], rotationY: 0, name: 'Cemetery_South_Arch', sphereRadius: 7.0 },
        { meshKey: 'cemetery_sign', materialKey: 'granite_light', position: [cemX, 5.1, cemZ + 25.5], rotationY: 0, name: 'Cemetery_Sign3D', sphereRadius: 6.0 }
      );
      // Gothic Stone Mausoleum Chapel (north rear at cemZ - 16)
      const mauZ = cemZ - 16.5;
      placements.push(
        { meshKey: 'cemetery_mausoleum_body', materialKey: 'granite_light', position: [cemX, 0, mauZ], rotationY: 0, name: 'Cemetery_Mausoleum_Body', sphereRadius: 9.0 },
        { meshKey: 'cemetery_mausoleum_roof', materialKey: 'granite_dark', position: [cemX, 0, mauZ], rotationY: 0, name: 'Cemetery_Mausoleum_Roof', sphereRadius: 9.0 }
      );
      colliders.push(
        { id: 'col_mau_back', name: 'Mausoleum Back', center: [cemX, 2.1, mauZ - 4.6], size: [4.4, 2.1, 0.35], category: 'wall' },
        { id: 'col_mau_l', name: 'Mausoleum Left', center: [cemX - 4.2, 2.1, mauZ], size: [0.35, 2.1, 4.6], category: 'wall' },
        { id: 'col_mau_r', name: 'Mausoleum Right', center: [cemX + 4.2, 2.1, mauZ], size: [0.35, 2.1, 4.6], category: 'wall' }
      );
      // Granite Headstones, Crosses, Obelisks & Warm Candle Lanterns in 4 quadrants
      const gravOffsets: [number, number][] = [];
      for (const qx of [-14, -7.5, 7.5, 14]) {
        for (const qz of [-11, -5, 5, 11, 17]) {
          gravOffsets.push([qx, qz]);
        }
      }
      gravOffsets.forEach(([ox, oz], gi) => {
        const gx = cemX + ox;
        const gz = cemZ + oz;
        const kind = gi % 5 === 0 ? 'gravestone_obelisk' : gi % 2 === 0 ? 'gravestone_tablet' : 'gravestone_cross';
        placements.push({
          meshKey: kind,
          materialKey: gi % 2 === 0 ? 'granite_light' : 'granite_dark',
          position: [gx, 0, gz],
          rotationY: 0,
          name: `Grave_Monument_${gi}`,
          sphereRadius: 2.2,
        });
        colliders.push({
          id: `col_grave_${gi}`,
          name: `Grave_${gi}`,
          center: [gx, 0.65, gz],
          size: [0.45, 0.65, 0.32],
          category: 'wall',
        });
        if (gi % 2 === 0) {
          placements.push({ meshKey: 'candle_lantern', materialKey: 'candle_glow', position: [gx, 0, gz + 0.55], rotationY: 0, name: `Grave_Candle_${gi}`, sphereRadius: 0.8 });
        }
      });
      // Tall Dark Cypress Trees around Cemetery Perimeter
      for (const [cxOff, czOff] of [[-21, -22], [21, -22], [-21, 0], [21, 0], [-21, 22], [21, 22], [-10, -22], [10, -22]] as [number, number][]) {
        const tx = cemX + cxOff;
        const tz = cemZ + czOff;
        placements.push(
          { meshKey: 'tree_trunk', materialKey: 'wood_door', position: [tx, 0, tz], rotationY: 0, name: `Cypress_Trunk_${tx}_${tz}`, sphereRadius: 3.0 },
          { meshKey: 'cypress_foliage', materialKey: 'cypress_dark', position: [tx, 0, tz], rotationY: 0, name: `Cypress_Top_${tx}_${tz}`, sphereRadius: 4.5 }
        );
        colliders.push({ id: `col_cyp_${tx}_${tz}`, name: 'Cypress Tree', center: [tx, 1.5, tz], size: [0.35, 1.5, 0.35], category: 'wall' });
      }
    }

    // ==================== 3e. STARLIGHT LUNA PARK ([-128, 0, 209]) ====================
    {
      const lpX = -128;
      const lpZ = 209;
      // Terrazzo Carnival Plaza floor
      placements.push({
        meshKey: 'sidewalk_1x1',
        materialKey: 'sidewalk',
        position: [lpX, 0, lpZ],
        rotationY: 0,
        scale: [48, 0.6, 52],
        name: 'LunaPark_PlazaSlab',
        sphereRadius: 38,
      });
      colliders.push({ id: 'col_lunapark_floor', name: 'Luna Park Floor', center: [lpX, 0.04, lpZ], size: [24, 0.04, 26], category: 'floor' });
      // Neon Carnival Entrance Arch facing North (Metro Ring South Z=174)
      placements.push(
        { meshKey: 'luna_arch_posts', materialKey: 'carnival_neon_pink', position: [lpX, 0, lpZ - 25.0], rotationY: 0, name: 'LunaPark_GateArch', sphereRadius: 7.5 },
        { meshKey: 'luna_sign', materialKey: 'carnival_neon_cyan', position: [lpX, 6.2, lpZ - 25.0], rotationY: 0, name: 'LunaPark_Sign3D', sphereRadius: 6.5 }
      );
      colliders.push(
        { id: 'col_lp_gate_l', name: 'Luna Gate Post L', center: [lpX - 4.8, 2.8, lpZ - 25.0], size: [0.55, 2.8, 0.55], category: 'wall' },
        { id: 'col_lp_gate_r', name: 'Luna Gate Post R', center: [lpX + 4.8, 2.8, lpZ - 25.0], size: [0.55, 2.8, 0.55], category: 'wall' }
      );
      // 1. Live Spinning Giant Ferris Wheel ("Golden Eye" at [-141, 0, 214])
      const fwX = lpX - 13;
      const fwY = 14.0;
      const fwZ = lpZ + 5;
      placements.push(
        { meshKey: 'ferris_support_legs', materialKey: 'carnival_neon_cyan', position: [fwX, 0, fwZ], rotationY: 0, name: 'LunaPark_FerrisSupport', sphereRadius: 15.0 },
        { meshKey: 'ferris_wheel_rim', materialKey: 'carnival_gold', position: [fwX, fwY, fwZ], rotationY: 0, name: 'LunaPark_FerrisWheelRim', sphereRadius: 12.5, animTag: 'ferris_wheel', animPivot: [fwX, fwY, fwZ] }
      );
      colliders.push({ id: 'col_ferris_base', name: 'Ferris Base', center: [fwX, 0.5, fwZ], size: [4.2, 0.5, 2.2], category: 'wall' });
      for (let g = 0; g < 12; g++) {
        const phase = (g / 12) * Math.PI * 2;
        placements.push({
          meshKey: 'ferris_gondola_pod',
          materialKey: g % 2 === 0 ? 'carnival_neon_pink' : 'carnival_neon_cyan',
          position: [fwX + Math.cos(phase) * 10.6, fwY + Math.sin(phase) * 10.6, fwZ],
          rotationY: 0,
          name: `LunaPark_FerrisGondola_${g}`,
          sphereRadius: 2.0,
          animTag: 'ferris_gondola',
          animPivot: [fwX, fwY, fwZ],
          animPhase: phase,
        });
      }
      // 2. Live Rotating Carousel Merry-Go-Round ([-114, 0, 198])
      const carX = lpX + 14;
      const carZ = lpZ - 11;
      placements.push(
        { meshKey: 'carousel_tent', materialKey: 'carnival_red_white', position: [carX, 0, carZ], rotationY: 0, name: 'LunaPark_CarouselTent', sphereRadius: 7.5 },
        { meshKey: 'carousel_deck_horses', materialKey: 'carnival_gold', position: [carX, 0, carZ], rotationY: 0, name: 'LunaPark_CarouselDeck', sphereRadius: 6.0, animTag: 'carousel_deck', animPivot: [carX, 0, carZ] }
      );
      colliders.push({ id: 'col_carousel_center', name: 'Carousel Axis', center: [carX, 2.0, carZ], size: [0.6, 2.0, 0.6], category: 'wall' });
      // 3. Live Animated Sky Drop Freefall Tower ([-114, 0, 224])
      const dtX = lpX + 14;
      const dtZ = lpZ + 15;
      placements.push(
        { meshKey: 'drop_tower_spire', materialKey: 'carnival_neon_cyan', position: [dtX, 0, dtZ], rotationY: 0, name: 'LunaPark_DropTowerSpire', sphereRadius: 28.0 },
        { meshKey: 'drop_tower_gondola', materialKey: 'carnival_neon_pink', position: [dtX, 1.5, dtZ], rotationY: 0, name: 'LunaPark_DropTowerPod', sphereRadius: 3.5, animTag: 'drop_tower_car', animPivot: [dtX, 0, dtZ] }
      );
      colliders.push({ id: 'col_droptower_base', name: 'Drop Tower Base', center: [dtX, 1.2, dtZ], size: [2.4, 1.2, 2.4], category: 'wall' });
      // Carnival Stalls & Festival Lighting
      const boothLocs: [number, number, number][] = [
        [lpX - 15, lpZ - 16, 0],
        [lpX - 15, lpZ - 10, 0],
        [lpX + 4, lpZ - 19, -Math.PI * 0.5],
      ];
      boothLocs.forEach(([bx, bz, br], bi) => {
        placements.push({ meshKey: 'carnival_booth', materialKey: bi % 2 === 0 ? 'carnival_red_white' : 'carnival_gold', position: [bx, 0, bz], rotationY: br, name: `LunaPark_Booth_${bi}`, sphereRadius: 4.0 });
        colliders.push({ id: `col_lp_booth_${bi}`, name: 'Carnival Booth', center: [bx, 1.6, bz], size: [2.2, 1.6, 1.6], category: 'wall' });
      });
      placeStreetLamp(lpX - 6, lpZ - 18, Math.PI * 0.5, lampIdx++);
      placeStreetLamp(lpX + 6, lpZ - 18, -Math.PI * 0.5, lampIdx++);
    }

    // ==================== 3f. METRO ARENA DRIVE-IN FOOTBALL STADIUM ([350, 0, 68]) ====================
    const stadX = 350;
    const stadZ = 68;
    const stadiumMatch: StadiumMatchData = {
      center: [stadX, 0, stadZ],
      halfW: 31,
      halfL: 45,
      goalHalfW: 4.5,
      northGoalZ: stadZ - 45,
      southGoalZ: stadZ + 45,
      ballStart: [stadX, 0.28, stadZ],
      players: [
        // 11 HOME CRIMSON (Defend North Goal at Z = 23, attack South +Z)
        { homeX: stadX, homeZ: stadZ - 42, team: 'HOME', isKeeper: true },
        { homeX: stadX - 16, homeZ: stadZ - 26, team: 'HOME', isKeeper: false },
        { homeX: stadX - 5.5, homeZ: stadZ - 28, team: 'HOME', isKeeper: false },
        { homeX: stadX + 5.5, homeZ: stadZ - 28, team: 'HOME', isKeeper: false },
        { homeX: stadX + 16, homeZ: stadZ - 26, team: 'HOME', isKeeper: false },
        { homeX: stadX - 14, homeZ: stadZ - 11, team: 'HOME', isKeeper: false },
        { homeX: stadX, homeZ: stadZ - 13, team: 'HOME', isKeeper: false },
        { homeX: stadX + 14, homeZ: stadZ - 11, team: 'HOME', isKeeper: false },
        { homeX: stadX - 15, homeZ: stadZ - 3, team: 'HOME', isKeeper: false },
        { homeX: stadX - 2.5, homeZ: stadZ - 2, team: 'HOME', isKeeper: false },
        { homeX: stadX + 15, homeZ: stadZ - 3, team: 'HOME', isKeeper: false },
        // 11 AWAY COBALT (Defend South Goal at Z = 113, attack North -Z)
        { homeX: stadX, homeZ: stadZ + 42, team: 'AWAY', isKeeper: true },
        { homeX: stadX - 16, homeZ: stadZ + 26, team: 'AWAY', isKeeper: false },
        { homeX: stadX - 5.5, homeZ: stadZ + 28, team: 'AWAY', isKeeper: false },
        { homeX: stadX + 5.5, homeZ: stadZ + 28, team: 'AWAY', isKeeper: false },
        { homeX: stadX + 16, homeZ: stadZ + 26, team: 'AWAY', isKeeper: false },
        { homeX: stadX - 14, homeZ: stadZ + 11, team: 'AWAY', isKeeper: false },
        { homeX: stadX, homeZ: stadZ + 13, team: 'AWAY', isKeeper: false },
        { homeX: stadX + 14, homeZ: stadZ + 11, team: 'AWAY', isKeeper: false },
        { homeX: stadX - 15, homeZ: stadZ + 4, team: 'AWAY', isKeeper: false },
        { homeX: stadX + 2.5, homeZ: stadZ + 5, team: 'AWAY', isKeeper: false },
        { homeX: stadX + 15, homeZ: stadZ + 4, team: 'AWAY', isKeeper: false },
      ],
    };
    {
      // Turf field (Y=0.06 flush with driveway/street so cars drive straight in smoothly!)
      placements.push(
        { meshKey: 'stadium_turf_mesh', materialKey: 'stadium_turf', position: [stadX, 0, stadZ], rotationY: 0, name: 'Stadium_Field_Turf', sphereRadius: 64 },
        { meshKey: 'stadium_pitch_lines', materialKey: 'stadium_chalk', position: [stadX, 0, stadZ], rotationY: 0, name: 'Stadium_Field_Chalk', sphereRadius: 62 }
      );
      colliders.push({
        id: 'col_stadium_pitch_floor',
        name: 'Stadium Turf Floor',
        center: [stadX, 0.03, stadZ],
        size: [35.0, 0.03, 49.0],
        category: 'floor',
      });
      // North & South Goals
      placements.push(
        { meshKey: 'stadium_goal', materialKey: 'stadium_chalk', position: [stadX, 0, stadiumMatch.northGoalZ], rotationY: 0, name: 'Stadium_Goal_North', sphereRadius: 6.0 },
        { meshKey: 'stadium_goal', materialKey: 'stadium_chalk', position: [stadX, 0, stadiumMatch.southGoalZ], rotationY: Math.PI, name: 'Stadium_Goal_South', sphereRadius: 6.0 }
      );
      // 4 Bleacher Side Stands (left/right of 14m wide open drive-in W & E tunnels at Z=61..75)
      const sideStands: [number, number, number, string][] = [
        [stadX - 39, stadZ - 32.5, 0, 'W_North'],
        [stadX - 39, stadZ + 32.5, 0, 'W_South'],
        [stadX + 39, stadZ - 32.5, Math.PI, 'E_North'],
        [stadX + 39, stadZ + 32.5, Math.PI, 'E_South'],
      ];
      for (const [sx, sz, rot, tag] of sideStands) {
        placements.push(
          { meshKey: 'stadium_stand_side', materialKey: 'stadium_bleacher', position: [sx, 0, sz], rotationY: rot, name: `Stadium_Stand_${tag}`, sphereRadius: 27 },
          { meshKey: 'stadium_seats_side', materialKey: 'stadium_seat_red', position: [sx, 0, sz], rotationY: rot, name: `Stadium_Seats_${tag}`, sphereRadius: 27 }
        );
        colliders.push({ id: `col_stand_${tag}`, name: `Stadium Stand ${tag}`, center: [sx, 2.4, sz], size: [4.8, 2.4, 24.8], category: 'wall' });
      }
      // 4 Endline Bleacher Stands (left/right of 14m wide open N & S drive-in tunnels at X=343..357)
      const endStands: [number, number, number, string][] = [
        [stadX - 25.5, stadZ - 53.5, Math.PI, 'N_West'],
        [stadX + 25.5, stadZ - 53.5, Math.PI, 'N_East'],
        [stadX - 25.5, stadZ + 53.5, 0, 'S_West'],
        [stadX + 25.5, stadZ + 53.5, 0, 'S_East'],
      ];
      for (const [ex, ez, rot, tag] of endStands) {
        placements.push(
          { meshKey: 'stadium_stand_end', materialKey: 'stadium_bleacher', position: [ex, 0, ez], rotationY: rot, name: `Stadium_Stand_${tag}`, sphereRadius: 21 },
          { meshKey: 'stadium_seats_end', materialKey: 'stadium_seat_blue', position: [ex, 0, ez], rotationY: rot, name: `Stadium_Seats_${tag}`, sphereRadius: 21 }
        );
        colliders.push({ id: `col_stand_${tag}`, name: `Stadium Stand ${tag}`, center: [ex, 2.4, ez], size: [17.8, 2.4, 4.8], category: 'wall' });
      }
      // 4 Overhead Drive-In Tunnel Archways (Y=5.6..8.4 above street/turf — zero colliders on roadway!)
      placements.push(
        { meshKey: 'stadium_tunnel_arch', materialKey: 'stadium_bleacher', position: [stadX - 39, 0, stadZ], rotationY: 0, name: 'Stadium_Gate_WestArch', sphereRadius: 11.0 },
        { meshKey: 'stadium_tunnel_arch', materialKey: 'stadium_bleacher', position: [stadX + 39, 0, stadZ], rotationY: 0, name: 'Stadium_Gate_EastArch', sphereRadius: 11.0 },
        { meshKey: 'stadium_tunnel_arch', materialKey: 'stadium_bleacher', position: [stadX, 0, stadZ - 53.5], rotationY: Math.PI * 0.5, name: 'Stadium_Gate_NorthArch', sphereRadius: 11.0 },
        { meshKey: 'stadium_tunnel_arch', materialKey: 'stadium_bleacher', position: [stadX, 0, stadZ + 53.5], rotationY: Math.PI * 0.5, name: 'Stadium_Gate_SouthArch', sphereRadius: 11.0 },
        { meshKey: 'stadium_sign', materialKey: 'carnival_gold', position: [stadX - 44.3, 6.9, stadZ], rotationY: -Math.PI * 0.5, name: 'Stadium_West_Sign3D', sphereRadius: 11.0 }
      );
      // 4 Corner Floodlight Towers
      const floodCorners: [number, number, number][] = [
        [stadX - 38, stadZ - 52, Math.PI * 0.25],
        [stadX + 38, stadZ - 52, -Math.PI * 0.25],
        [stadX - 38, stadZ + 52, Math.PI * 0.75],
        [stadX + 38, stadZ + 52, -Math.PI * 0.75],
      ];
      floodCorners.forEach(([fx, fz, frot], fi) => {
        placements.push(
          { meshKey: 'stadium_flood_pole', materialKey: 'billboard_steel', position: [fx, 0, fz], rotationY: frot, name: `Stadium_FloodPole_${fi}`, sphereRadius: 21 },
          { meshKey: 'stadium_flood_lamp', materialKey: 'stadium_floodlight', position: [fx, 0, fz], rotationY: frot, name: `Stadium_FloodLamp_${fi}`, sphereRadius: 6 }
        );
        colliders.push({ id: `col_stad_flood_${fi}`, name: 'Stadium Floodlight', center: [fx, 9.5, fz], size: [0.55, 9.5, 0.55], category: 'wall' });
      });
    }

    // ==================== 4. MID-RISE URBAN TOWERS & SHOPS (Mega City Skyline) ====================
    const midriseConfigs: {
      pos: [number, number, number];
      rotY: number;
      bodyMat: string;
      name: string;
    }[] = [
      // West Downtown District
      { pos: [-64, 0, 0], rotY: 0, bodyMat: 'tower_stone_gray', name: 'MidRise_CivicWest_01' },
      { pos: [-128, 0, 0], rotY: Math.PI * 0.5, bodyMat: 'tower_stone_tan', name: 'MidRise_FarWest_01' },
      { pos: [-128, 0, -68], rotY: 0, bodyMat: 'tower_stone_gray', name: 'MidRise_FarWest_North' },
      { pos: [-192, 0, 0], rotY: Math.PI * 0.5, bodyMat: 'tower_stone_tan', name: 'MidRise_OuterWest_01' },
      { pos: [-192, 0, 68], rotY: 0, bodyMat: 'tower_stone_gray', name: 'MidRise_OuterWest_South' },
      // East Downtown Commercial District
      { pos: [128, 0, 0], rotY: 0, bodyMat: 'tower_stone_tan', name: 'MidRise_EastPlaza_01' },
      { pos: [192, 0, 0], rotY: -Math.PI * 0.5, bodyMat: 'tower_stone_gray', name: 'MidRise_Harbor_01' },
      { pos: [192, 0, 68], rotY: Math.PI, bodyMat: 'tower_stone_tan', name: 'MidRise_Harbor_South' },
      { pos: [256, 0, 0], rotY: -Math.PI * 0.5, bodyMat: 'tower_stone_gray', name: 'MidRise_StadiumGate_01' },
      { pos: [256, 0, -68], rotY: 0, bodyMat: 'tower_stone_tan', name: 'MidRise_StadiumGate_North' },
      // Far North & South Downtown Anchors (Leaving [-64, -139] clear for NW Central Park!)
      { pos: [-1, 0, -138], rotY: 0, bodyMat: 'tower_stone_gray', name: 'MidRise_Parkway_Central' },
      { pos: [60, 0, -138], rotY: 0, bodyMat: 'tower_stone_tan', name: 'MidRise_Parkway_East' },
      { pos: [192, 0, -138], rotY: 0, bodyMat: 'tower_stone_gray', name: 'MidRise_NorthHarbor' },
      { pos: [128, 0, 138], rotY: Math.PI, bodyMat: 'tower_stone_gray', name: 'MidRise_SouthRing_East' },
      { pos: [-1, 0, 138], rotY: Math.PI, bodyMat: 'tower_stone_tan', name: 'MidRise_SouthRing_Central' },
      { pos: [60, 0, 138], rotY: Math.PI, bodyMat: 'tower_stone_gray', name: 'MidRise_SouthRing_Mid' },
      { pos: [128, 0, 209], rotY: Math.PI, bodyMat: 'tower_stone_tan', name: 'MidRise_SouthEast_Plaza' },
    ];

    const midriseColliderSpecs: BuildingColliderSpec[] = midriseSpecs.map((s, idx) => ({
      id: `mr_${idx}`,
      name: `MidRise Part ${idx}`,
      center: s.center,
      size: s.size,
      category: 'wall',
    }));

    for (const mr of midriseConfigs) {
      placements.push(
        {
          meshKey: 'midrise_body',
          materialKey: mr.bodyMat,
          position: mr.pos,
          rotationY: mr.rotY,
          name: `${mr.name}_Body`,
          sphereRadius: 19.0,
        },
        {
          meshKey: 'midrise_windows',
          materialKey: 'tower_glass_blue',
          position: mr.pos,
          rotationY: mr.rotY,
          name: `${mr.name}_Windows`,
          sphereRadius: 19.0,
        },
        {
          meshKey: 'midrise_trim',
          materialKey: 'lamp_pole',
          position: mr.pos,
          rotationY: mr.rotY,
          name: `${mr.name}_Trim`,
          sphereRadius: 19.0,
        }
      );
      for (const spec of midriseColliderSpecs) {
        colliders.push(CityBuilder.transformCollider(mr.name, spec, mr.pos, mr.rotY));
      }
    }

    // Streetfront Shops & Cafes
    const shopConfigs: { pos: [number, number, number]; rotY: number; wallMat: string; name: string }[] = [
      { pos: [110, 0, 56], rotY: Math.PI, wallMat: 'wall_terracotta', name: 'CornerCafe_East' },
      { pos: [-114, 0, 56], rotY: Math.PI, wallMat: 'wall_cream', name: 'CornerMarket_West' },
      { pos: [178, 0, 56], rotY: Math.PI, wallMat: 'wall_slate', name: 'HarborBistro_01' },
      { pos: [128, 0, 14], rotY: Math.PI * 0.5, wallMat: 'wall_terracotta', name: 'MidtownBookstore_01' },
      { pos: [-64, 0, 16], rotY: 0, wallMat: 'wall_sage', name: 'CivicDeli_01' },
      { pos: [14, 0, 134], rotY: 0, wallMat: 'wall_cream', name: 'SouthAve_Bakery_01' },
    ];
    const shopColliders: BuildingColliderSpec[] = [
      { id: 'shop_hull', name: 'Shop Building', center: [0, 2.5, 0], size: [5.5, 2.5, 4.2], category: 'wall' },
    ];
    for (const sh of shopConfigs) {
      placements.push(
        { meshKey: 'shop_body', materialKey: sh.wallMat, position: sh.pos, rotationY: sh.rotY, name: `${sh.name}_Body`, sphereRadius: 9.0 },
        { meshKey: 'shop_awning', materialKey: 'shop_awning_green', position: sh.pos, rotationY: sh.rotY, name: `${sh.name}_Awning`, sphereRadius: 9.0 },
        { meshKey: 'shop_windows', materialKey: 'window_warm', position: sh.pos, rotationY: sh.rotY, name: `${sh.name}_Windows`, sphereRadius: 9.0 }
      );
      for (const spec of shopColliders) {
        colliders.push(CityBuilder.transformCollider(sh.name, spec, sh.pos, sh.rotY));
      }
    }

    // ==================== 5. SMALL HOUSES (22 Cozy Suburb Bungalows) ====================
    const smallHouseConfigs: {
      pos: [number, number, number];
      rotY: number;
      wallMat: string;
      roofMat: string;
      name: string;
    }[] = [
      // South-West Residential Block
      { pos: [-54, 0, 52], rotY: Math.PI, wallMat: 'wall_cream', roofMat: 'roof_terracotta', name: 'SmallHouse_SW_01' },
      { pos: [-74, 0, 52], rotY: Math.PI, wallMat: 'wall_sage', roofMat: 'roof_slate', name: 'SmallHouse_SW_02' },
      { pos: [-54, 0, 86], rotY: 0, wallMat: 'wall_terracotta', roofMat: 'roof_slate', name: 'SmallHouse_SW_03' },
      { pos: [-74, 0, 86], rotY: 0, wallMat: 'wall_cream', roofMat: 'roof_terracotta', name: 'SmallHouse_SW_04' },
      // Far-West Suburb
      { pos: [-118, 0, 86], rotY: 0, wallMat: 'wall_sage', roofMat: 'roof_slate', name: 'SmallHouse_FW_01' },
      { pos: [-138, 0, 86], rotY: 0, wallMat: 'wall_cream', roofMat: 'roof_terracotta', name: 'SmallHouse_FW_02' },
      { pos: [-138, 0, 52], rotY: Math.PI, wallMat: 'wall_slate', roofMat: 'roof_slate', name: 'SmallHouse_FW_03' },
      // North-West Residential Block
      { pos: [-54, 0, -52], rotY: 0, wallMat: 'wall_slate', roofMat: 'roof_slate', name: 'SmallHouse_NW_01' },
      { pos: [-74, 0, -52], rotY: 0, wallMat: 'wall_cream', roofMat: 'roof_terracotta', name: 'SmallHouse_NW_02' },
      { pos: [-64, 0, -80], rotY: Math.PI, wallMat: 'wall_sage', roofMat: 'roof_terracotta', name: 'SmallHouse_NW_03' },
      { pos: [-118, 0, -52], rotY: 0, wallMat: 'wall_terracotta', roofMat: 'roof_slate', name: 'SmallHouse_NW_04' },
      { pos: [-138, 0, -52], rotY: 0, wallMat: 'wall_cream', roofMat: 'roof_terracotta', name: 'SmallHouse_NW_05' },
      // North-East Residential Block
      { pos: [116, 0, -52], rotY: 0, wallMat: 'wall_cream', roofMat: 'roof_terracotta', name: 'SmallHouse_NE_01' },
      { pos: [138, 0, -52], rotY: 0, wallMat: 'wall_terracotta', roofMat: 'roof_slate', name: 'SmallHouse_NE_02' },
      { pos: [127, 0, -80], rotY: Math.PI, wallMat: 'wall_sage', roofMat: 'roof_slate', name: 'SmallHouse_NE_03' },
      { pos: [182, 0, -52], rotY: 0, wallMat: 'wall_slate', roofMat: 'roof_slate', name: 'SmallHouse_NE_04' },
      { pos: [204, 0, -52], rotY: 0, wallMat: 'wall_cream', roofMat: 'roof_terracotta', name: 'SmallHouse_NE_05' },
      // Outer South Suburbs (along South Blvd -> Metro Ring -> Southern Outer Ring)
      { pos: [-54, 0, 124], rotY: Math.PI, wallMat: 'wall_cream', roofMat: 'roof_terracotta', name: 'SmallHouse_OS_01' },
      { pos: [-74, 0, 124], rotY: Math.PI, wallMat: 'wall_sage', roofMat: 'roof_slate', name: 'SmallHouse_OS_02' },
      { pos: [-64, 0, 152], rotY: 0, wallMat: 'wall_slate', roofMat: 'roof_terracotta', name: 'SmallHouse_OS_03' },
      { pos: [182, 0, 124], rotY: Math.PI, wallMat: 'wall_terracotta', roofMat: 'roof_slate', name: 'SmallHouse_ES_01' },
      { pos: [202, 0, 124], rotY: Math.PI, wallMat: 'wall_cream', roofMat: 'roof_terracotta', name: 'SmallHouse_ES_02' },
      // Far-Outer South & East Suburbs
      { pos: [-12, 0, 198], rotY: Math.PI, wallMat: 'wall_cream', roofMat: 'roof_terracotta', name: 'SmallHouse_OuterS_01' },
      { pos: [12, 0, 198], rotY: Math.PI, wallMat: 'wall_sage', roofMat: 'roof_slate', name: 'SmallHouse_OuterS_02' },
      { pos: [54, 0, 218], rotY: 0, wallMat: 'wall_terracotta', roofMat: 'roof_slate', name: 'SmallHouse_OuterS_03' },
      { pos: [192, 0, 209], rotY: Math.PI, wallMat: 'wall_slate', roofMat: 'roof_terracotta', name: 'SmallHouse_OuterS_04' },
      { pos: [256, 0, 138], rotY: Math.PI, wallMat: 'wall_cream', roofMat: 'roof_slate', name: 'SmallHouse_StadiumSouth_01' },
      { pos: [256, 0, -138], rotY: 0, wallMat: 'wall_sage', roofMat: 'roof_terracotta', name: 'SmallHouse_NorthEast_Outer' },
      { pos: [-192, 0, 138], rotY: Math.PI, wallMat: 'wall_terracotta', roofMat: 'roof_slate', name: 'SmallHouse_WestRing_01' },
    ];

    for (const sh of smallHouseConfigs) {
      placements.push(
        { meshKey: 'small_house_body', materialKey: sh.wallMat, position: sh.pos, rotationY: sh.rotY, name: `${sh.name}_Body`, sphereRadius: 7.5 },
        { meshKey: 'small_house_porch', materialKey: 'sidewalk', position: sh.pos, rotationY: sh.rotY, name: `${sh.name}_Porch`, sphereRadius: 7.5 },
        { meshKey: 'small_house_trim', materialKey: 'wood_door', position: sh.pos, rotationY: sh.rotY, name: `${sh.name}_Door`, sphereRadius: 7.5 },
        { meshKey: 'small_house_windows', materialKey: 'window_warm', position: sh.pos, rotationY: sh.rotY, name: `${sh.name}_Windows`, sphereRadius: 7.5 },
        { meshKey: 'small_house_roof', materialKey: sh.roofMat, position: sh.pos, rotationY: sh.rotY, name: `${sh.name}_Roof`, sphereRadius: 7.5 }
      );

      for (const spec of smallHouseWalls) {
        colliders.push(CityBuilder.transformCollider(sh.name, spec, sh.pos, sh.rotY));
      }
    }

    // ==================== 6. LIVING HOUSES (15 Enterable 2-Story Homes) ====================
    const livingHouseConfigs: {
      pos: [number, number, number];
      rotY: number;
      wallMat: string;
      roofMat: string;
      name: string;
    }[] = [
      // South-Central Block (across Main Boulevard beside Gas Station #1)
      { pos: [14, 0, 56], rotY: Math.PI, wallMat: 'wall_cream', roofMat: 'roof_slate', name: 'LivingHouse_Main_01' },
      { pos: [14, 0, 84], rotY: 0, wallMat: 'wall_sage', roofMat: 'roof_terracotta', name: 'LivingHouse_Main_02' },
      // South-East Residential Block (shifted cleanly east to give Downtown Gun Shop prime Main Blvd frontage)
      { pos: [63, 0, 56], rotY: Math.PI, wallMat: 'wall_slate', roofMat: 'roof_slate', name: 'LivingHouse_SE_01' },
      { pos: [80, 0, 56], rotY: Math.PI, wallMat: 'wall_terracotta', roofMat: 'roof_slate', name: 'LivingHouse_SE_02' },
      { pos: [50, 0, 84], rotY: 0, wallMat: 'wall_cream', roofMat: 'roof_terracotta', name: 'LivingHouse_SE_03' },
      { pos: [74, 0, 84], rotY: 0, wallMat: 'wall_slate', roofMat: 'roof_terracotta', name: 'LivingHouse_SE_04' },
      // North Residential Avenue (behind Business Towers)
      { pos: [-10, 0, -54], rotY: 0, wallMat: 'wall_sage', roofMat: 'roof_slate', name: 'LivingHouse_North_01' },
      { pos: [14, 0, -54], rotY: 0, wallMat: 'wall_cream', roofMat: 'roof_terracotta', name: 'LivingHouse_North_02' },
      { pos: [60, 0, -54], rotY: 0, wallMat: 'wall_slate', roofMat: 'roof_slate', name: 'LivingHouse_North_03' },
      { pos: [-10, 0, -84], rotY: Math.PI, wallMat: 'wall_cream', roofMat: 'roof_terracotta', name: 'LivingHouse_North_04' },
      { pos: [14, 0, -84], rotY: Math.PI, wallMat: 'wall_terracotta', roofMat: 'roof_slate', name: 'LivingHouse_North_05' },
      { pos: [60, 0, -84], rotY: Math.PI, wallMat: 'wall_sage', roofMat: 'roof_slate', name: 'LivingHouse_North_06' },
      // Harbor East & South Districts
      { pos: [192, 0, 52], rotY: Math.PI, wallMat: 'wall_cream', roofMat: 'roof_slate', name: 'LivingHouse_Harbor_01' },
      { pos: [192, 0, 86], rotY: 0, wallMat: 'wall_sage', roofMat: 'roof_terracotta', name: 'LivingHouse_Harbor_02' },
      { pos: [-128, 0, 124], rotY: Math.PI, wallMat: 'wall_slate', roofMat: 'roof_slate', name: 'LivingHouse_FarWest_01' },
    ];

    for (const lh of livingHouseConfigs) {
      placements.push(
        { meshKey: 'living_house_shell', materialKey: lh.wallMat, position: lh.pos, rotationY: lh.rotY, name: `${lh.name}_Shell`, sphereRadius: 11.5 },
        { meshKey: 'living_house_trim', materialKey: 'wood_door', position: lh.pos, rotationY: lh.rotY, name: `${lh.name}_Trim`, sphereRadius: 11.5 },
        { meshKey: 'living_house_windows', materialKey: 'window_warm', position: lh.pos, rotationY: lh.rotY, name: `${lh.name}_Windows`, sphereRadius: 11.5 },
        { meshKey: 'living_house_furniture', materialKey: 'sofa_fabric', position: lh.pos, rotationY: lh.rotY, name: `${lh.name}_Furniture`, sphereRadius: 11.5 },
        { meshKey: 'living_house_roof', materialKey: lh.roofMat, position: lh.pos, rotationY: lh.rotY, name: `${lh.name}_Roof`, sphereRadius: 11.5 }
      );

      for (const spec of livingColliders) {
        colliders.push(CityBuilder.transformCollider(lh.name, spec, lh.pos, lh.rotY));
      }
    }

    // ==================== 7. GAS STATIONS (4 Full Service Stations) ====================
    const gasStationConfigs: {
      pos: [number, number, number];
      rotY: number;
      accentMat: string;
      name: string;
    }[] = [
      { pos: [-10, 0, 56], rotY: Math.PI, accentMat: 'gas_brand_red', name: 'GasStation_MainBlvd' },
      { pos: [128, 0, 56], rotY: Math.PI, accentMat: 'gas_brand_red', name: 'GasStation_EastSide' },
      { pos: [-128, 0, -138], rotY: 0, accentMat: 'gas_brand_red', name: 'GasStation_NorthWest' },
      { pos: [256, 0, 56], rotY: Math.PI, accentMat: 'gas_brand_red', name: 'GasStation_StadiumBlvd' },
    ];

    for (const gs of gasStationConfigs) {
      placements.push(
        { meshKey: 'gas_station_structure', materialKey: 'gas_canopy', position: gs.pos, rotationY: gs.rotY, name: `${gs.name}_Structure`, sphereRadius: 16.0 },
        { meshKey: 'gas_station_fascia', materialKey: gs.accentMat, position: gs.pos, rotationY: gs.rotY, name: `${gs.name}_Fascia`, sphereRadius: 16.0 },
        { meshKey: 'gas_station_pumps', materialKey: 'gas_brand_cyan', position: gs.pos, rotationY: gs.rotY, name: `${gs.name}_Pumps`, sphereRadius: 16.0 },
        { meshKey: 'gas_station_windows', materialKey: 'window_warm', position: gs.pos, rotationY: gs.rotY, name: `${gs.name}_Windows`, sphereRadius: 16.0 }
      );

      for (const spec of gasColliders) {
        colliders.push(CityBuilder.transformCollider(gs.name, spec, gs.pos, gs.rotY));
      }
    }

    // ==================== 8. CITY 0 POLICE STATION + HOLDING CELL (Block [-11, 0, 82]) ====================
    const policeStationPos: [number, number, number] = [-11, 0, 82];
    const policeJailCellPos: [number, number, number] = [-18.0, 0.14, 77.2];
    placements.push(
      { meshKey: 'police_station_shell', materialKey: 'tower_stone_gray', position: policeStationPos, rotationY: 0, name: 'City0_PoliceStation_Shell', sphereRadius: 15.0 },
      { meshKey: 'police_station_fascia', materialKey: 'police_sign_blue', position: policeStationPos, rotationY: 0, name: 'City0_PoliceStation_Fascia', sphereRadius: 15.0 },
      { meshKey: 'police_station_windows', materialKey: 'tower_glass_blue', position: policeStationPos, rotationY: 0, name: 'City0_PoliceStation_Windows', sphereRadius: 15.0 },
      { meshKey: 'police_station_beacons', materialKey: 'police_light_blue', position: policeStationPos, rotationY: 0, name: 'City0_PoliceStation_BeaconBlue', sphereRadius: 15.0 },
      { meshKey: 'police_station_beacons_red', materialKey: 'police_light_red', position: policeStationPos, rotationY: 0, name: 'City0_PoliceStation_BeaconRed', sphereRadius: 15.0 },
      { meshKey: 'police_station_sign', materialKey: 'police_sign_blue', position: [-11, 5.55, 90.3], rotationY: 0, name: 'City0_PoliceStation_Sign3D', sphereRadius: 8.0 },
      { meshKey: 'police_jail_bars', materialKey: 'prison_bars', position: policeStationPos, rotationY: 0, name: 'City0_PoliceStation_CellBars', sphereRadius: 12.0 },
      { meshKey: 'police_cell_mattress', materialKey: 'prison_mattress', position: policeStationPos, rotationY: 0, name: 'City0_PoliceStation_CellBedding', sphereRadius: 10.0 },
      { meshKey: 'police_cell_fixtures', materialKey: 'prison_stainless', position: policeStationPos, rotationY: 0, name: 'City0_PoliceStation_CellPlumbing', sphereRadius: 10.0 },
      { meshKey: 'police_cell_light', materialKey: 'cell_light_glow', position: policeStationPos, rotationY: 0, name: 'City0_PoliceStation_CellLight', sphereRadius: 10.0 }
    );
    for (let i = 0; i < policeStationSpecs.length; i++) {
      const sp = policeStationSpecs[i];
      colliders.push(
        CityBuilder.transformCollider(
          'City0_PoliceStation',
          { id: `ps_${i}`, name: sp.name, center: sp.center, size: sp.size, category: sp.cat },
          policeStationPos,
          0
        )
      );
    }
    // Cell side bars & lockable jail cell gate (starts unlocked as trigger until arrested!)
    colliders.push(
      { id: 'City0_PoliceStation_CellBarsSide', name: 'Police Cell Side Bars', center: [-16.6, 1.85, 77.0], size: [0.15, 1.85, 2.8], category: 'wall' },
      { id: 'City0_PoliceStation_JailGate', name: 'Police Jail Cell Gate', center: [-17.85, 1.85, 79.8], size: [1.3, 1.85, 0.16], category: 'wall', isTrigger: true }
    );

    // ==================== 8b. DOWNTOWN GUN SHOP ([44, 0, 52], facing Main Blvd) ====================
    const gunShopPos: [number, number, number] = [44, 0, 52];
    const gunShopCounterPos: [number, number, number] = [44, 0.12, 52.4];
    placements.push(
      { meshKey: 'gunshop_shell', materialKey: 'gunshop_wall', position: gunShopPos, rotationY: Math.PI, name: 'City0_GunShop_Shell', sphereRadius: 10.0 },
      { meshKey: 'gunshop_accent', materialKey: 'gunshop_red', position: gunShopPos, rotationY: Math.PI, name: 'City0_GunShop_Accent', sphereRadius: 10.0 },
      { meshKey: 'gunshop_weapons_display', materialKey: 'gun_metal', position: gunShopPos, rotationY: Math.PI, name: 'City0_GunShop_Weapons', sphereRadius: 9.0 },
      { meshKey: 'gunshop_pickup_pad', materialKey: 'gun_pad_glow', position: gunShopPos, rotationY: Math.PI, name: 'City0_GunShop_PickupPad', sphereRadius: 4.0 },
      { meshKey: 'gunshop_sign', materialKey: 'gunshop_red', position: [44, 5.25, 46.5], rotationY: Math.PI, name: 'City0_GunShop_Sign3D', sphereRadius: 7.0 }
    );
    for (let i = 0; i < gunShopSpecs.length; i++) {
      const sp = gunShopSpecs[i];
      colliders.push(
        CityBuilder.transformCollider(
          'City0_GunShop',
          { id: `gs_shop_${i}`, name: sp.name, center: sp.center, size: sp.size, category: sp.cat },
          gunShopPos,
          Math.PI
        )
      );
    }

    // ==================== 8c. OUT-OF-CITY MAXIMUM SECURITY PRISON ([-32, 0, -220]) ====================
    const maxPrisonPos: [number, number, number] = [-32, 0, -220];
    const maxPrisonCellPos: [number, number, number] = [-32.0, 0.18, -221.5];
    placements.push(
      { meshKey: 'maxprison_shell', materialKey: 'prison_concrete', position: maxPrisonPos, rotationY: 0, name: 'MaxSecurityPrison_Shell', sphereRadius: 34.0 },
      { meshKey: 'maxprison_bars_doors', materialKey: 'prison_bars', position: maxPrisonPos, rotationY: 0, name: 'MaxSecurityPrison_Steel', sphereRadius: 34.0 },
      { meshKey: 'maxprison_beacons', materialKey: 'prison_beacon_amber', position: maxPrisonPos, rotationY: 0, name: 'MaxSecurityPrison_Beacons', sphereRadius: 34.0 },
      { meshKey: 'maxprison_sign', materialKey: 'prison_beacon_amber', position: [-32, 7.65, -200.0], rotationY: 0, name: 'MaxSecurityPrison_Sign3D', sphereRadius: 12.0 }
    );
    for (let i = 0; i < maxPrisonSpecs.length; i++) {
      const sp = maxPrisonSpecs[i];
      colliders.push(
        CityBuilder.transformCollider(
          'MaxSecurityPrison',
          { id: `mp_${i}`, name: sp.name, center: sp.center, size: sp.size, category: sp.cat },
          maxPrisonPos,
          0
        )
      );
    }
    colliders.push(
      { id: 'MaxPrison_JailGate', name: 'Max Prison Cellblock Gate', center: [-32.0, 2.0, -214.5], size: [2.2, 2.0, 0.25], category: 'wall', isTrigger: true }
    );

    // ==================== 8d. DOWNTOWN BILLBOARDS (Switch to WANTED Poster on Big Crime) ====================
    const billboards: CityBillboardSpawn[] = [
      { id: 'bb_plaza', name: 'Billboard_MainBlvd_Plaza', position: [19.5, 0, 25.0], rotationY: -0.32 },
      { id: 'bb_gas', name: 'Billboard_MainBlvd_GasStation', position: [-24.5, 0, 42.5], rotationY: 0.45 },
      { id: 'bb_east', name: 'Billboard_SecondaryTower', position: [41.0, 0, 25.0], rotationY: -0.22 },
      { id: 'bb_precinct', name: 'Billboard_PrecinctSouth', position: [-24.0, 0, 88.0], rotationY: 0.65 },
    ];
    for (const bb of billboards) {
      placements.push({
        meshKey: 'billboard_frame',
        materialKey: 'billboard_steel',
        position: bb.position,
        rotationY: bb.rotationY,
        name: `${bb.name}_Frame`,
        sphereRadius: 9.0,
      });
      colliders.push({
        id: `col_${bb.id}`,
        name: `${bb.name} Pillar`,
        center: [bb.position[0], 2.2, bb.position[2]],
        size: [0.42, 2.2, 0.42],
        category: 'wall',
      });
    }

    // ==================== 9. CITY 0 VIDEO CAMERAS (18 Surveillance Units — 100% Wall-Bolted or Grounded Pole-Mounted) ====================
    const cctvCameras: CityCCTVCamSpawn[] = [
      // Main Tower Courtyard & Entrances (Bolted directly into solid tower concrete walls at Z=20.0)
      { id: 'cctv_01', name: 'CCTV_MainTower_CourtyardL', pos: [-6.5, 4.6, 20.6], baseRotY: 0.25, mountType: 'wall' },
      { id: 'cctv_02', name: 'CCTV_MainTower_CourtyardR', pos: [6.5, 4.6, 20.6], baseRotY: -0.25, mountType: 'wall' },
      // Intersection Curb Surveillance Masts (Grounded steel CCTV poles starting at Y=0)
      { id: 'cctv_03', name: 'CCTV_MainBlvd_Civic_NW', pos: [-25.5, 4.8, 26.8], baseRotY: 2.35, mountType: 'pole' },
      { id: 'cctv_04', name: 'CCTV_MainBlvd_Civic_SE', pos: [-38.5, 4.8, 41.2], baseRotY: -0.78, mountType: 'pole' },
      { id: 'cctv_05', name: 'CCTV_MainBlvd_Commerce_NE', pos: [23.5, 4.8, 26.8], baseRotY: -2.35, mountType: 'pole' },
      { id: 'cctv_06', name: 'CCTV_MainBlvd_Commerce_SW', pos: [36.5, 4.8, 41.2], baseRotY: 0.78, mountType: 'pole' },
      // Police Station Perimeter & South Blvd (Front cams bolted to Police Station wall Z=89.8; boulevard corners on poles)
      { id: 'cctv_07', name: 'CCTV_PoliceStation_FrontL', pos: [-19.5, 4.7, 90.2], baseRotY: 0.3, mountType: 'wall' },
      { id: 'cctv_08', name: 'CCTV_PoliceStation_FrontR', pos: [-2.5, 4.7, 90.2], baseRotY: -0.3, mountType: 'wall' },
      { id: 'cctv_09', name: 'CCTV_SouthBlvd_Civic', pos: [-25.5, 4.8, 96.8], baseRotY: 0.7, mountType: 'pole' },
      { id: 'cctv_10', name: 'CCTV_SouthBlvd_Commerce', pos: [23.5, 4.8, 111.2], baseRotY: -2.3, mountType: 'pole' },
      // Gas Station #1 Canopy Fascia, Secondary Tower & Gun Shop Front Cornice (100% flush-mounted)
      { id: 'cctv_11', name: 'CCTV_GasStation1_Canopy', pos: [-17.0, 4.68, 47.65], baseRotY: Math.PI, mountType: 'wall' },
      { id: 'cctv_12', name: 'CCTV_GasStation1_PumpRow', pos: [-3.2, 4.70, 57.38], baseRotY: 0, mountType: 'wall' },
      { id: 'cctv_13', name: 'CCTV_SecondaryTower_Plaza', pos: [60.0, 4.6, 20.6], baseRotY: 0, mountType: 'wall' },
      { id: 'cctv_14', name: 'CCTV_GunShop_MainBlvd', pos: [44.0, 4.60, 46.18], baseRotY: Math.PI, mountType: 'wall' },
      // North Avenue, West Avenue Poles & Max Prison Gate Archway
      { id: 'cctv_15', name: 'CCTV_NorthAve_Civic', pos: [-25.5, 4.8, -26.8], baseRotY: -0.7, mountType: 'pole' },
      { id: 'cctv_16', name: 'CCTV_NorthAve_Commerce', pos: [36.5, 4.8, -41.2], baseRotY: 2.3, mountType: 'pole' },
      { id: 'cctv_17', name: 'CCTV_WestAve_MainBlvd', pos: [-89.5, 4.8, 26.8], baseRotY: 2.35, mountType: 'pole' },
      { id: 'cctv_18', name: 'CCTV_MaxPrison_MainGate', pos: [-32.0, 6.2, -199.5], baseRotY: 0, mountType: 'wall' },
    ];
    for (const cam of cctvCameras) {
      placements.push({
        meshKey: 'cctv_mount',
        materialKey: 'lamp_pole',
        position: cam.pos,
        rotationY: cam.baseRotY,
        name: `${cam.name}_Mount`,
        sphereRadius: 2.0,
      });
      if (cam.mountType === 'pole') {
        placements.push({
          meshKey: 'cctv_pole_mount',
          materialKey: 'lamp_pole',
          position: [cam.pos[0], 0, cam.pos[2]],
          rotationY: cam.baseRotY,
          name: `${cam.name}_Pole`,
          sphereRadius: 3.8,
        });
        const sinY = Math.sin(cam.baseRotY);
        const cosY = Math.cos(cam.baseRotY);
        const mastX = cam.pos[0] - 0.68 * sinY;
        const mastZ = cam.pos[2] - 0.68 * cosY;
        colliders.push({
          id: `cctv_pole_${cam.id}`,
          name: `${cam.name} Utility Mast`,
          center: [mastX, 2.45, mastZ],
          size: [0.18, 2.45, 0.18],
          category: 'wall',
        });
      }
    }

    // ==================== 9b. CITY 0 TRAFFIC SIGNAL SEMAPHORES (20 Major Signalized Intersections) ====================
    const signalAvIndices = [1, 2, 3, 4]; // FarNorth (-104), North_Avenue (-34), Main_Boulevard (+34), South_Boulevard (+104)
    const signalStIndices = [2, 3, 4, 5, 6]; // West_Avenue (-96), Civic (-32), Commerce (+30), Market (+96), East (+160)
    const semaphores: CitySemaphoreSpawn[] = [];
    for (const avIdx of signalAvIndices) {
      const avZ = ewAvenues[avIdx].z;
      for (const stIdx of signalStIndices) {
        const stX = nsStreets[stIdx].x;
        semaphores.push({
          id: `sem_${avIdx}_${stIdx}`,
          name: `Semaphore_${ewAvenues[avIdx].name}_${nsStreets[stIdx].name}`,
          avIdx,
          stIdx,
          avZ,
          stX,
          phaseOffset: ((avIdx + stIdx) % 2) * 9.0,
          cycleSeconds: 18.0,
        });
        // Pole mast colliders safely on sidewalk corners (+/-7.6m outside 13m road!)
        colliders.push(
          {
            id: `sem_pole_ew_${avIdx}_${stIdx}`,
            name: `Semaphore_EW_Pole_${avIdx}_${stIdx}`,
            center: [stX + 7.6, 2.7, avZ + 7.6],
            size: [0.16, 2.7, 0.16],
            category: 'wall',
          },
          {
            id: `sem_pole_ns_${avIdx}_${stIdx}`,
            name: `Semaphore_NS_Pole_${avIdx}_${stIdx}`,
            center: [stX + 7.6, 2.7, avZ - 7.6],
            size: [0.16, 2.7, 0.16],
            category: 'wall',
          }
        );

        // Place sleek European "OBAVEZAN SMER" (Mandatory Direction) blue round signs at corner approaches
        const signCorners: { x: number; z: number; rotY: number; tag: string }[] = [
          { x: stX - 7.6, z: avZ + 7.6, rotY: -Math.PI * 0.5, tag: 'EB' },
          { x: stX - 7.6, z: avZ - 7.6, rotY: Math.PI, tag: 'SB' },
        ];
        for (const sc of signCorners) {
          const sName = `ObavezanSmer_${avIdx}_${stIdx}_${sc.tag}`;
          placements.push(
            { meshKey: 'mand_sign_pole', materialKey: 'lamp_pole', position: [sc.x, 0, sc.z], rotationY: sc.rotY, name: `${sName}_Pole`, sphereRadius: 2.8 },
            { meshKey: 'mand_sign_disc', materialKey: 'mand_sign_blue', position: [sc.x, 0, sc.z], rotationY: sc.rotY, name: `${sName}_Disc`, sphereRadius: 2.8 },
            { meshKey: 'mand_sign_arrow', materialKey: 'mand_sign_white', position: [sc.x, 0, sc.z], rotationY: sc.rotY, name: `${sName}_Arrow`, sphereRadius: 2.8 }
          );
        }
      }
    }

    // ==================== 10. HERO 3D CARS + EXPANDED ORDINARY TRAFFIC VEHICLES ====================
    const cars: CityCarSpawn[] = [
      // Parked Driveable Ordinary Cars (Curbside edges +/-5.1m & forecourts, keeping +/-2.7m traffic lanes open!)
      { id: 'car_hero_crimson', name: 'Crimson Sports Sedan', position: [-10.5, 0.06, 28.9], rotationY: Math.PI * 0.5, paintMat: 'car_paint_crimson' },
      { id: 'car_station_cobalt', name: 'Cobalt Fuel Sedan', position: [-10.0, 0.10, 52.5], rotationY: Math.PI * 0.5, paintMat: 'car_paint_cobalt' },
      { id: 'car_east_silver', name: 'Silver Metro Sedan', position: [48.0, 0.06, 39.1], rotationY: -Math.PI * 0.5, paintMat: 'car_paint_silver' },
      { id: 'car_market_crimson', name: 'Eastside Cruiser', position: [122.0, 0.10, 52.5], rotationY: Math.PI * 0.5, paintMat: 'car_paint_crimson' },
      { id: 'car_gunshop_orange', name: 'Downtown Tangerine Coupe', position: [21.0, 0.06, 44.5], rotationY: -Math.PI * 0.5, paintMat: 'car_paint_orange' },
      { id: 'car_west_emerald', name: 'Emerald Touring Sedan', position: [-54.0, 0.06, 39.1], rotationY: Math.PI * 0.5, paintMat: 'car_paint_emerald' },
      { id: 'car_south_pearl', name: 'Pearl Commuter Sedan', position: [56.0, 0.06, 98.9], rotationY: -Math.PI * 0.5, paintMat: 'car_paint_pearl' },
      { id: 'car_north_navy', name: 'Navy Executive Sedan', position: [-52.0, 0.06, -39.1], rotationY: Math.PI * 0.5, paintMat: 'car_paint_navy' },
      { id: 'car_stadium_gate', name: 'Stadium VIP Coupe', position: [298.0, 0.06, 56.0], rotationY: Math.PI * 0.5, paintMat: 'car_paint_orange' },
      { id: 'car_lunapark_curb', name: 'Luna Carnival Sedan', position: [-128.0, 0.06, 179.1], rotationY: Math.PI * 0.5, paintMat: 'car_paint_emerald' },
      { id: 'car_park_north', name: 'Parkside Touring Car', position: [-64.0, 0.06, -109.1], rotationY: -Math.PI * 0.5, paintMat: 'car_paint_silver' },
      { id: 'car_cemetery_curb', name: 'Memorial Visitor Sedan', position: [-180.0, 0.06, -109.1], rotationY: Math.PI * 0.5, paintMat: 'car_paint_graphite' },

      // 18 AI Cruising Ordinary City Traffic Cars on Right-Hand Lanes (+/-2.7m from road center)
      { id: 'traffic_taxi_01', name: 'Yellow City Cab #01', position: [-68.0, 0.06, 36.7], rotationY: Math.PI * 0.5, paintMat: 'car_paint_taxi', isTraffic: true, trafficAxis: 'x', trafficDir: 1 },
      { id: 'traffic_taxi_02', name: 'Yellow City Cab #02', position: [84.0, 0.06, 31.3], rotationY: -Math.PI * 0.5, paintMat: 'car_paint_taxi', isTraffic: true, trafficAxis: 'x', trafficDir: -1 },
      { id: 'traffic_pearl_03', name: 'Pearl City Sedan #03', position: [28.0, 0.06, -31.3], rotationY: Math.PI * 0.5, paintMat: 'car_paint_pearl', isTraffic: true, trafficAxis: 'x', trafficDir: 1 },
      { id: 'traffic_graphite_04', name: 'Graphite Sport #04', position: [-48.0, 0.06, 106.7], rotationY: Math.PI * 0.5, paintMat: 'car_paint_graphite', isTraffic: true, trafficAxis: 'x', trafficDir: 1 },
      { id: 'traffic_cobalt_05', name: 'Cobalt Sedan #05', position: [-34.7, 0.06, 12.0], rotationY: 0, paintMat: 'car_paint_cobalt', isTraffic: true, trafficAxis: 'z', trafficDir: 1 },
      { id: 'traffic_emerald_06', name: 'Emerald Sedan #06', position: [32.7, 0.06, 62.0], rotationY: Math.PI, paintMat: 'car_paint_emerald', isTraffic: true, trafficAxis: 'z', trafficDir: -1 },
      { id: 'traffic_silver_07', name: 'Silver Hatchback #07', position: [93.3, 0.06, 18.0], rotationY: 0, paintMat: 'car_paint_silver', isTraffic: true, trafficAxis: 'z', trafficDir: 1 },
      { id: 'traffic_orange_08', name: 'Tangerine Coupe #08', position: [-93.3, 0.06, 54.0], rotationY: Math.PI, paintMat: 'car_paint_orange', isTraffic: true, trafficAxis: 'z', trafficDir: -1 },
      { id: 'traffic_navy_09', name: 'Midnight Navy Sedan #09', position: [120.0, 0.06, -36.7], rotationY: -Math.PI * 0.5, paintMat: 'car_paint_navy', isTraffic: true, trafficAxis: 'x', trafficDir: -1 },
      { id: 'traffic_crimson_10', name: 'Crimson Fastback #10', position: [162.7, 0.06, 56.0], rotationY: Math.PI, paintMat: 'car_paint_crimson', isTraffic: true, trafficAxis: 'z', trafficDir: -1 },
      { id: 'traffic_taxi_11', name: 'Yellow City Cab #11', position: [-120.0, 0.06, 176.7], rotationY: Math.PI * 0.5, paintMat: 'car_paint_taxi', isTraffic: true, trafficAxis: 'x', trafficDir: 1 },
      { id: 'traffic_cobalt_12', name: 'Cobalt Touring #12', position: [252.0, 0.06, 31.3], rotationY: -Math.PI * 0.5, paintMat: 'car_paint_cobalt', isTraffic: true, trafficAxis: 'x', trafficDir: -1 },
      { id: 'traffic_emerald_13', name: 'Emerald Sedan #13', position: [285.3, 0.06, 16.0], rotationY: 0, paintMat: 'car_paint_emerald', isTraffic: true, trafficAxis: 'z', trafficDir: 1 },
      { id: 'traffic_pearl_14', name: 'Pearl Commuter #14', position: [-184.0, 0.06, -101.3], rotationY: Math.PI * 0.5, paintMat: 'car_paint_pearl', isTraffic: true, trafficAxis: 'x', trafficDir: 1 },
      { id: 'traffic_orange_15', name: 'Tangerine Sport #15', position: [-221.3, 0.06, -42.0], rotationY: Math.PI, paintMat: 'car_paint_orange', isTraffic: true, trafficAxis: 'z', trafficDir: -1 },
      { id: 'traffic_silver_16', name: 'Silver Executive #16', position: [64.0, 0.06, 246.7], rotationY: Math.PI * 0.5, paintMat: 'car_paint_silver', isTraffic: true, trafficAxis: 'x', trafficDir: 1 },
      { id: 'traffic_navy_17', name: 'Navy Cruiser #17', position: [124.0, 0.06, -176.7], rotationY: -Math.PI * 0.5, paintMat: 'car_paint_navy', isTraffic: true, trafficAxis: 'x', trafficDir: -1 },
      { id: 'traffic_graphite_18', name: 'Graphite GT #18', position: [226.7, 0.06, 132.0], rotationY: Math.PI, paintMat: 'car_paint_graphite', isTraffic: true, trafficAxis: 'z', trafficDir: -1 },
    ];
    void carColliders;

    // ==================== 11. 15 POLICE CARS (2 ACTIVE PATROLS: 1 NORTH + 1 SOUTH, 13 RESERVE FOR BIG CRIME) ====================
    const policeCars: CityCarSpawn[] = [
      // ONLY 2 Active Street Patrols during calm state: 1 North Sector + 1 South Sector (Right-Hand Lanes +/-2.7m)
      { id: 'police_car_01', name: 'Police North Patrol #01', position: [-18.0, 0.06, -31.3], rotationY: Math.PI * 0.5, paintMat: 'police_black', sector: 'NORTH', alwaysPatrol: true },
      { id: 'police_car_02', name: 'Police South Patrol #02', position: [16.0, 0.06, 31.3], rotationY: -Math.PI * 0.5, paintMat: 'police_black', sector: 'SOUTH', alwaysPatrol: true },
      // 13 Parked Reserve Police Cruisers (Precinct + Curbside Posts + Max Prison) dispatched on Big Crime!
      { id: 'police_car_03', name: 'Police Reserve #03 (Precinct Bay)', position: [-18.5, 0.06, 94.0], rotationY: 0, paintMat: 'police_black', sector: 'SOUTH', alwaysPatrol: false },
      { id: 'police_car_04', name: 'Police Reserve #04 (Precinct Bay)', position: [-2.0, 0.06, 94.0], rotationY: 0, paintMat: 'police_black', sector: 'SOUTH', alwaysPatrol: false },
      { id: 'police_car_05', name: 'Police Reserve #05 (Precinct Bay)', position: [4.5, 0.06, 94.0], rotationY: 0, paintMat: 'police_black', sector: 'SOUTH', alwaysPatrol: false },
      { id: 'police_car_06', name: 'Police Reserve #06 (Civic Post)', position: [-26.9, 0.06, 70.0], rotationY: 0, paintMat: 'police_black', sector: 'SOUTH', alwaysPatrol: false },
      { id: 'police_car_07', name: 'Police Reserve #07 (Civic Post)', position: [-26.9, 0.06, 82.0], rotationY: Math.PI, paintMat: 'police_black', sector: 'SOUTH', alwaysPatrol: false },
      { id: 'police_car_08', name: 'Police Reserve #08 (Main West Curb)', position: [-64.0, 0.06, 28.9], rotationY: Math.PI * 0.5, paintMat: 'police_black', sector: 'SOUTH', alwaysPatrol: false },
      { id: 'police_car_09', name: 'Police Reserve #09 (Commerce Unit)', position: [35.1, 0.06, 68.0], rotationY: 0, paintMat: 'police_black', sector: 'SOUTH', alwaysPatrol: false },
      { id: 'police_car_10', name: 'Police Reserve #10 (North Substation)', position: [-37.1, 0.06, -12.0], rotationY: Math.PI, paintMat: 'police_black', sector: 'NORTH', alwaysPatrol: false },
      { id: 'police_car_11', name: 'Police Reserve #11 (North East)', position: [101.1, 0.06, -16.0], rotationY: Math.PI, paintMat: 'police_black', sector: 'NORTH', alwaysPatrol: false },
      { id: 'police_car_12', name: 'Police Reserve #12 (Parkway Curb)', position: [14.0, 0.06, -28.9], rotationY: Math.PI * 0.5, paintMat: 'police_black', sector: 'NORTH', alwaysPatrol: false },
      { id: 'police_car_13', name: 'Police Reserve #13 (Max Prison Gate L)', position: [-42.0, 0.06, -193.0], rotationY: 0, paintMat: 'police_black', sector: 'NORTH', alwaysPatrol: false },
      { id: 'police_car_14', name: 'Police Reserve #14 (Max Prison Gate R)', position: [-22.0, 0.06, -193.0], rotationY: 0, paintMat: 'police_black', sector: 'NORTH', alwaysPatrol: false },
      { id: 'police_car_15', name: 'Police Reserve #15 (South Ring Reserve)', position: [-42.0, 0.06, 168.9], rotationY: Math.PI * 0.5, paintMat: 'police_black', sector: 'SOUTH', alwaysPatrol: false },
    ];

    // ==================== 12. PERIPHERY & REAR-ALLEY GARBAGE SPAWNS (Strictly Outside Downtown Core) ====================
    const garbageSpawns: CityGarbageSpawn[] = [
      // Rear alleys behind outer buildings & Precinct backyard
      { id: 'garb_01', name: 'Precinct Rear Alley Garbage', kind: 'bag', position: [-22.5, 0, 72.5], rotationY: 0.4 },
      { id: 'garb_02', name: 'Gas Station #1 Rear Dump', kind: 'crate', position: [-18.5, 0, 65.5], rotationY: 1.1 },
      { id: 'garb_03', name: 'South-Central Backyard Litter', kind: 'bag', position: [21.5, 0, 72.0], rotationY: -0.6 },
      { id: 'garb_04', name: 'SmallHouse SW Alley Trash', kind: 'bag', position: [-82.0, 0, 69.0], rotationY: 0.2 },
      // Far West Periphery Streets (X = -152..-168)
      { id: 'garb_05', name: 'West Perimeter Hwy Curb #1', kind: 'bag', position: [-153.2, 0, 26.5], rotationY: 0.8 },
      { id: 'garb_06', name: 'West Perimeter Hwy Curb #2', kind: 'crate', position: [-166.5, 0, 62.0], rotationY: -0.5 },
      { id: 'garb_07', name: 'Far-West Suburb Trash #1', kind: 'bag', position: [-144.0, 0, 96.5], rotationY: 1.5 },
      { id: 'garb_08', name: 'Far-West Suburb Alley #2', kind: 'crate', position: [-138.0, 0, 134.0], rotationY: 0.3 },
      // South Ring / Metro South Periphery (Z = 148..180)
      { id: 'garb_09', name: 'Metro Ring South Curb #1', kind: 'bag', position: [-68.0, 0, 166.8], rotationY: 2.1 },
      { id: 'garb_10', name: 'Metro Ring South Curb #2', kind: 'crate', position: [-16.0, 0, 166.8], rotationY: -0.9 },
      { id: 'garb_11', name: 'Metro Ring South Curb #3', kind: 'bag', position: [44.0, 0, 181.2], rotationY: 0.7 },
      { id: 'garb_12', name: 'Metro Ring South Curb #4', kind: 'bag', position: [118.0, 0, 166.8], rotationY: -1.2 },
      { id: 'garb_13', name: 'East South Periphery Litter', kind: 'crate', position: [194.0, 0, 136.0], rotationY: 0.5 },
      // Harbor East Periphery (X = 166..231)
      { id: 'garb_14', name: 'Harbor Expressway Curb #1', kind: 'bag', position: [216.8, 0, 48.0], rotationY: 1.8 },
      { id: 'garb_15', name: 'Harbor Expressway Curb #2', kind: 'crate', position: [231.2, 0, 18.0], rotationY: -0.4 },
      { id: 'garb_16', name: 'Harbor Backyard Litter', kind: 'bag', position: [204.0, 0, -64.0], rotationY: 0.9 },
      // Far North Parkway Periphery (Z = -97..-112)
      { id: 'garb_17', name: 'Far North Parkway Curb #1', kind: 'bag', position: [-78.0, 0, -96.8], rotationY: 1.3 },
      { id: 'garb_18', name: 'Far North Parkway Curb #2', kind: 'crate', position: [24.0, 0, -111.2], rotationY: -0.7 },
      { id: 'garb_19', name: 'Far North Parkway Curb #3', kind: 'bag', position: [118.0, 0, -96.8], rotationY: 2.4 },
      { id: 'garb_20', name: 'NW Gas Station Rear Litter', kind: 'bag', position: [-140.0, 0, -124.0], rotationY: 0.1 },
    ];

    // ==================== 13. MOVEABLE ROADSIDE PROPS ====================
    const propSpawns: CityWorldData['propSpawns'] = [
      { kind: 'cone', name: 'GasStation1_Cone_01', pos: [-16.2, 0.54, 48.0], mass: 0.55, restitution: 0.45 },
      { kind: 'cone', name: 'GasStation1_Cone_02', pos: [-3.8, 0.54, 48.0], mass: 0.55, restitution: 0.45 },
      { kind: 'barrel', name: 'GasStation1_Drum_01', pos: [-18.2, 0.62, 54.0], mass: 1.25, restitution: 0.42 },
      { kind: 'bin', name: 'GasStation1_Bin_01', pos: [-7.5, 0.46, 51.2], mass: 0.65, restitution: 0.40 },
      { kind: 'octacrate', name: 'LivingHouse_Front_Crate', pos: [16.5, 0.57, 46.5], mass: 1.0, restitution: 0.38 },
      { kind: 'cone', name: 'MainBlvd_Crosswalk_Cone', pos: [21.0, 0.56, 27.2], mass: 0.55, restitution: 0.45 },
      { kind: 'bin', name: 'SmallHouse_Street_Bin', pos: [-51.5, 0.48, 42.0], mass: 0.65, restitution: 0.40 },
      { kind: 'crate', name: 'GasStation2_Supply_Crate', pos: [124.0, 0.55, 48.5], mass: 1.0, restitution: 0.38 },
      { kind: 'barrel', name: 'HarborCafe_Drum_01', pos: [174.0, 0.62, 48.0], mass: 1.25, restitution: 0.42 },
      { kind: 'crate', name: 'CivicDeli_Crate_01', pos: [-60.0, 0.54, 24.0], mass: 1.0, restitution: 0.38 },
    ];

    // ==================== 14. SKY CLOUDS (Drifting Low-Poly 3D Cloud Clusters across High Sky) ====================
    const cloudKeys: CityCloudSpawn['meshKey'][] = ['cloud_cluster_a', 'cloud_cluster_b', 'cloud_cluster_c'];
    const clouds: CityCloudSpawn[] = [];
    for (let i = 0; i < 22; i++) {
      const col = i % 5;
      const row = Math.floor(i / 5);
      const jitterX = ((i * 37) % 29) - 14;
      const jitterZ = ((i * 53) % 31) - 15;
      const sBase = 1.05 + (i % 4) * 0.28;
      clouds.push({
        meshKey: cloudKeys[i % cloudKeys.length],
        name: `SkyCloud_${i + 1}`,
        x: -185 + col * 105 + jitterX,
        y: 78 + (i % 5) * 7.5,
        z: -195 + row * 92 + jitterZ,
        scaleX: sBase * (1.1 + (i % 3) * 0.18),
        scaleY: 0.85 + (i % 3) * 0.16,
        scaleZ: sBase * (0.95 + (i % 2) * 0.22),
        rotationY: ((i * 0.73) % (Math.PI * 2)),
        speed: 1.35 + (i % 4) * 0.42,
        radius: 18.0 * sBase,
      });
    }

    const landmarks: MinimapLandmark[] = [
      { id: 'lm_tower_main', label: 'DTN', kind: 'tower', x: 0, z: 0, halfW: 20, halfD: 20 },
      { id: 'lm_tower_sec', label: 'DT2', kind: 'tower', x: 60, z: 0, halfW: 20, halfD: 20 },
      { id: 'lm_police', label: 'P', kind: 'police', x: -11, z: 82, halfW: 11, halfD: 11 },
      { id: 'lm_gunshop', label: 'G', kind: 'gunshop', x: 44, z: 52, halfW: 6, halfD: 5 },
      { id: 'lm_prison', label: 'PRISON', kind: 'prison', x: -32, z: -220, halfW: 22, halfD: 20 },
      { id: 'lm_stadium', label: 'STADIUM', kind: 'stadium', x: stadX, z: stadZ, halfW: 44, halfD: 58 },
      { id: 'lm_lunapark', label: 'LUNA', kind: 'lunapark', x: -128, z: 209, halfW: 24, halfD: 26 },
      { id: 'lm_cemetery', label: 'GRAVE', kind: 'cemetery', x: -192, z: -139, halfW: 24, halfD: 26 },
      { id: 'lm_park_nw', label: 'PARK', kind: 'park', x: -64, z: -139, halfW: 24, halfD: 26 },
      { id: 'lm_park_e', label: 'PARK', kind: 'park', x: 128, z: -139, halfW: 24, halfD: 26 },
      { id: 'lm_park_s', label: 'PARK', kind: 'park', x: -64, z: 209, halfW: 24, halfD: 26 },
    ];

    return {
      meshes,
      materials,
      placements,
      colliders,
      cars,
      policeCars,
      cctvCameras,
      semaphores,
      billboards,
      garbageSpawns,
      clouds,
      landmarks,
      stadiumMatch,
      gunShopCounterPos,
      policeJailCellPos,
      maxPrisonCellPos,
      propSpawns,
    };
  }
}
