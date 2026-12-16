/**
 * Destroyer Engine - Minimal WebGPU Example
 * Scene: Ground Plane + One Rotating Cube + One Volumetric Light Cone
 *
 * Demonstrates how to compose a clean standalone 3D scene using:
 *   DeviceManager -> FlatEntityManager -> Camera -> IndirectRenderer -> ProceduralModels
 */

import { Camera } from '../camera/Camera';
import { DeviceManager } from '../core/Device';
import { FlatEntityManager } from '../core/FlatEntityManager';
import { GLBLoader, ParsedGLBPrimitive } from '../loaders/GLBLoader';
import { ProceduralModels } from '../loaders/ProceduralModels';
import { Mat4 } from '../math/Mat4';
import { IndirectRenderer } from '../render/IndirectRenderer';

export interface VolumetricDemoStats {
  fps: number;
  cubeRotating: boolean;
  volumetricEnabled: boolean;
}

export class VolumetricCubeDemo {
  public deviceManager: DeviceManager;
  public entityManager: FlatEntityManager;
  public camera: Camera;
  public renderer: IndirectRenderer;

  private canvas: HTMLCanvasElement | null = null;
  private isRunning = false;
  private isDeviceLost = false;
  private rafId: number | null = null;

  private startTime = 0;
  private lastTime = 0;
  private frameCount = 0;
  private lastFpsUpdate = 0;
  public fps = 60;

  // Interactive demo flags
  public cubeRotating = true;
  public volumetricEnabled = true;

  // Entity IDs
  private groundEntityId = -1;
  private cubeEntityId = -1;
  private volumetricConeEntityId = -1;
  private bulbEntityId = -1;

  // Zero-alloc animation state
  private cubeAngleY = 0.5;
  private cubeAngleX = 0.15;
  private elapsedSim = 0;
  private cubeMatrix = Mat4.create();

  public onDeviceLost?: (info: GPUDeviceLostInfo) => void;
  public onStatsUpdate?: (stats: VolumetricDemoStats) => void;

  constructor() {
    this.deviceManager = new DeviceManager();
    this.entityManager = new FlatEntityManager(256, 32, 64);
    this.camera = new Camera();
    this.renderer = new IndirectRenderer(this.deviceManager, this.entityManager, this.camera);

    this.deviceManager.onDeviceLost((info) => {
      this.isDeviceLost = true;
      this.stop();
      if (this.onDeviceLost) this.onDeviceLost(info);
    });
  }

  async init(canvas: HTMLCanvasElement): Promise<{ success: boolean; error?: string }> {
    this.canvas = canvas;
    this.isDeviceLost = false;

    try {
      const res = await this.deviceManager.init(true);
      if (!res.device) {
        return { success: false, error: 'WebGPU device initialization failed.' };
      }

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(1, Math.floor((rect.width || window.innerWidth || 800) * dpr));
      const h = Math.max(1, Math.floor((rect.height || window.innerHeight || 600) * dpr));
      canvas.width = w;
      canvas.height = h;

      this.deviceManager.configureCanvas(canvas);
      this.entityManager.initGPU(this.deviceManager.getDevice());

      await this.renderer.initPipelines({
        enableSubgroups: res.hasSubgroups,
        enableCulling: true,
        cullDistance: 120.0,
      });

      if (this.deviceManager.isDeviceLost || this.isDeviceLost) {
        return { success: false, error: 'WebGPU device lost during initialization.' };
      }

      // Configure atmospheric studio lighting for the volumetric spotlight scene
      this.renderer.dayNightEnabled = false;
      this.renderer.bloomEnabled = true;
      this.renderer.ssrEnabled = true;
      this.renderer.volumetricEnabled = this.volumetricEnabled;
      this.renderer.trafficGridOverlay = false;

      // Light shines from emitter [3.8, 8.0, 2.8] toward scene center [0, 1.4, 0]
      this.renderer.lightDir = [-0.41, -0.86, -0.30];
      this.renderer.lightColor = [1.0, 0.88, 0.62];
      this.renderer.lightIntensity = 2.65;
      this.renderer.ambientColor = [0.22, 0.28, 0.45];
      this.renderer.ambientIntensity = 0.24;
      this.renderer.skyHorizonColor = [0.05, 0.07, 0.12];
      this.renderer.shadowStrength = 0.80;
      this.renderer.exposure = 1.15;
      this.renderer.fogDensity = 0.0022;

      // Camera frames ground + rotating cube + volumetric cone
      this.camera.setMode('ORBIT');
      this.camera.target = [0, 1.75, 0];
      this.camera.theta = 0.55;
      this.camera.phi = 1.12;
      this.camera.radius = 11.5;
      this.camera.updatePositionFromSpherical();

      this.buildScene();

      this.renderer.updateBindGroups(
        this.entityManager.getEntityBuffer(),
        this.entityManager.getMaterialBuffer(),
        this.entityManager.getVisibleIndicesBuffer(),
        this.entityManager.getIndirectArgsBuffer(),
        this.entityManager.getJointMatricesBuffer()
      );
      this.renderer.resize(w, h);

      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || String(err) };
    }
  }

  private buildScene(): void {
    // 1. Build 3 procedural geometries: Ground, Cube, Volumetric Light Cone (plus tiny bulb fixture)
    const groundPrim = ProceduralModels.createCube(0.5);
    groundPrim.name = 'Ground_Slab';

    const cubePrim = ProceduralModels.createCube(0.95);
    cubePrim.name = 'Rotating_Cube';

    const conePrim = ProceduralModels.createVolumetricCone(0.32, 3.8, 10.6, 36);
    conePrim.name = 'Volumetric_Light_Cone';

    const bulbPrim = ProceduralModels.createCube(0.24);
    bulbPrim.name = 'Light_Fixture_Core';

    const prims: ParsedGLBPrimitive[] = [groundPrim, cubePrim, conePrim, bulbPrim];

    // 2. Interleave vertex buffers & upload unified geometry to GPU
    let totalVerts = 0;
    let totalIndices = 0;
    const stride = 22;
    for (const p of prims) {
      totalVerts += Math.floor(p.positions.length / 3);
      totalIndices += p.indices.length;
    }

    const combinedVerts = new Float32Array(totalVerts * stride);
    const combinedIndices = new Uint32Array(totalIndices);
    let vFloatOffset = 0;
    let iOffset = 0;
    let baseVertex = 0;

    const meshIds: number[] = [];
    for (const p of prims) {
      const interleaved = GLBLoader.interleavePrimitive(p);
      combinedVerts.set(interleaved, vFloatOffset);
      vFloatOffset += interleaved.length;

      combinedIndices.set(p.indices, iOffset);

      const vCount = Math.floor(p.positions.length / 3);
      const meshId = this.entityManager.registerMesh({
        name: p.name,
        firstIndex: iOffset,
        indexCount: p.indices.length,
        baseVertex,
        vertexCount: vCount,
        boundingRadius: p.boundingRadius,
        hasSkinning: false,
        hasMorphTargets: false,
        morphTargetCount: 0,
      });
      meshIds.push(meshId);

      baseVertex += vCount;
      iOffset += p.indices.length;
    }

    this.renderer.uploadGeometry(combinedVerts, combinedIndices);

    // 3. Register Materials
    const groundMatId = this.entityManager.registerMaterial({
      baseColor: [0.16, 0.19, 0.22, 1.0],
      emissiveColor: [0, 0, 0, 0],
      roughness: 0.55,
      metallic: 0.25,
      ao: 1.0,
      alphaCutoff: 0.5,
      flags: 4, // Procedural tile grid shading on ground
    });

    const cubeMatId = this.entityManager.registerMaterial({
      baseColor: [0.18, 0.72, 0.94, 1.0],
      emissiveColor: [0.04, 0.18, 0.28, 0.6],
      roughness: 0.22,
      metallic: 0.88,
      ao: 1.0,
      alphaCutoff: 0.5,
    });

    const volumetricMatId = this.entityManager.registerMaterial({
      baseColor: [1.0, 0.92, 0.72, 1.0],
      emissiveColor: [1.0, 0.84, 0.48, 1.9],
      roughness: 1.0,
      metallic: 0.0,
      ao: 1.0,
      alphaCutoff: 0.0,
      flags: 32,
    });

    const bulbMatId = this.entityManager.registerMaterial({
      baseColor: [1.0, 0.95, 0.82, 1.0],
      emissiveColor: [1.0, 0.88, 0.55, 3.5],
      roughness: 0.15,
      metallic: 0.1,
      ao: 1.0,
      alphaCutoff: 0.5,
    });

    // 4. Spawn Ground Entity (36m x 0.25m x 36m centered at [0, -0.125, 0])
    const groundWorld = Mat4.create();
    Mat4.fromTranslationRotationScale([0, -0.125, 0], [0, 0, 0, 1], [36, 0.25, 36], groundWorld);
    this.groundEntityId = this.entityManager.addEntity({
      meshId: meshIds[0],
      materialId: groundMatId,
      worldMatrix: groundWorld,
      sphereCenter: [0, -0.125, 0, 30.0],
      flags: 1,
      name: 'Demo_Ground',
    });

    // 5. Spawn Rotating Cube Entity ([0, 1.85, 0])
    Mat4.fromTranslationXYZ(0, 1.85, 0, this.cubeMatrix);
    this.cubeEntityId = this.entityManager.addEntity({
      meshId: meshIds[1],
      materialId: cubeMatId,
      worldMatrix: this.cubeMatrix,
      sphereCenter: [0, 1.85, 0, 2.2],
      flags: 1,
      name: 'Demo_Rotating_Cube',
    });

    // 6. Spawn Volumetric Light Cone tilted from emitter [3.8, 8.0, 2.8] toward ground through cube
    // Local cone extends along -Y. Rotate -Y axis onto direction (-0.41, -0.86, -0.30).
    const coneWorld = Mat4.create();
    const beamDir = [-0.41, -0.86, -0.30];
    const dLen = Math.hypot(beamDir[0], beamDir[1], beamDir[2]) || 1;
    const tx = beamDir[0] / dLen;
    const ty = beamDir[1] / dLen;
    const tz = beamDir[2] / dLen;
    // Axis-angle from [0, -1, 0] to [tx, ty, tz]: cross = [-tz, 0, tx], dot = -ty
    const cx = -tz;
    const cy = 0;
    const cz = tx;
    const crossLen = Math.hypot(cx, cy, cz);
    const angle = Math.atan2(crossLen, -ty);
    const halfA = angle * 0.5;
    const invC = crossLen > 1e-5 ? Math.sin(halfA) / crossLen : 0;
    const qx = cx * invC;
    const qy = cy * invC;
    const qz = cz * invC;
    const qw = Math.cos(halfA);

    Mat4.fromTranslationRotationScale([3.8, 8.0, 2.8], [qx, qy, qz, qw], [1, 1, 1], coneWorld);
    this.volumetricConeEntityId = this.entityManager.addEntity({
      meshId: meshIds[2],
      materialId: volumetricMatId,
      worldMatrix: coneWorld,
      sphereCenter: [1.9, 4.0, 1.4, 8.0],
      flags: 1,
      name: 'Demo_Volumetric_Light',
    });

    // Emissive fixture cap at the top of the volumetric cone
    const bulbWorld = Mat4.create();
    Mat4.fromTranslationRotationScale([3.8, 8.05, 2.8], [qx, qy, qz, qw], [1.2, 0.7, 1.2], bulbWorld);
    this.bulbEntityId = this.entityManager.addEntity({
      meshId: meshIds[3],
      materialId: bulbMatId,
      worldMatrix: bulbWorld,
      sphereCenter: [3.8, 8.05, 2.8, 1.0],
      flags: 1,
      name: 'Demo_Spotlight_Emitter',
    });

    this.entityManager.uploadToGPU(this.deviceManager.getDevice());
  }

  start(): void {
    if (this.isRunning || this.isDeviceLost) return;
    this.isRunning = true;
    this.startTime = performance.now();
    this.lastTime = this.startTime;
    this.lastFpsUpdate = this.startTime;
    this.loop(this.startTime);
  }

  stop(): void {
    this.isRunning = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  dispose(): void {
    this.stop();
    this.deviceManager.dispose();
  }

  resize(width: number, height: number): void {
    if (this.isDeviceLost || !this.canvas) return;
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    this.renderer.resize(width, height);
  }

  toggleCubeRotation(): boolean {
    this.cubeRotating = !this.cubeRotating;
    return this.cubeRotating;
  }

  toggleVolumetricLight(): boolean {
    this.volumetricEnabled = !this.volumetricEnabled;
    this.renderer.volumetricEnabled = this.volumetricEnabled;
    this.entityManager.setEntityVisible(this.volumetricConeEntityId, this.volumetricEnabled);
    this.entityManager.setEntityVisible(this.bulbEntityId, this.volumetricEnabled);
    return this.volumetricEnabled;
  }

  resetCamera(): void {
    this.camera.target = [0, 1.75, 0];
    this.camera.theta = 0.55;
    this.camera.phi = 1.12;
    this.camera.radius = 11.5;
    this.camera.updatePositionFromSpherical();
  }

  private loop = (now: number) => {
    if (!this.isRunning || this.isDeviceLost) return;

    if (this.canvas) {
      const cw = this.canvas.clientWidth;
      const ch = this.canvas.clientHeight;
      if (cw > 0 && ch > 0) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const tw = Math.max(1, Math.floor(cw * dpr));
        const th = Math.max(1, Math.floor(ch * dpr));
        if (this.canvas.width !== tw || this.canvas.height !== th) {
          this.resize(tw, th);
        }
      }
    }

    const deltaSec = Math.min((now - this.lastTime) / 1000, 0.1);
    this.lastTime = now;

    this.frameCount++;
    if (now - this.lastFpsUpdate >= 500) {
      this.fps = Math.round((this.frameCount * 1000) / (now - this.lastFpsUpdate));
      this.frameCount = 0;
      this.lastFpsUpdate = now;
      if (this.onStatsUpdate) {
        this.onStatsUpdate({
          fps: this.fps,
          cubeRotating: this.cubeRotating,
          volumetricEnabled: this.volumetricEnabled,
        });
      }
    }

    if (this.cubeRotating && this.cubeEntityId >= 0) {
      this.elapsedSim += deltaSec;
      this.cubeAngleY += deltaSec * 0.95;
      this.cubeAngleX = Math.sin(this.elapsedSim * 0.75) * 0.28;
      const hoverY = 1.85 + Math.sin(this.elapsedSim * 1.4) * 0.18;

      const cy = Math.cos(this.cubeAngleY * 0.5);
      const sy = Math.sin(this.cubeAngleY * 0.5);
      const cx = Math.cos(this.cubeAngleX * 0.5);
      const sx = Math.sin(this.cubeAngleX * 0.5);
      const qw = cy * cx;
      const qx = cy * sx;
      const qy = sy * cx;
      const qz = -sy * sx;

      Mat4.fromTRSValues(0, hoverY, 0, qx, qy, qz, qw, 1, 1, 1, this.cubeMatrix);
      this.entityManager.updateEntityMatrixXYZ(this.cubeEntityId, this.cubeMatrix, 0, hoverY, 0, 2.2);
    }

    const dev = this.deviceManager.getDevice();
    this.entityManager.uploadToGPU(dev);
    this.camera.update(deltaSec);
    this.renderer.render((now - this.startTime) * 0.001, {});

    if (this.isRunning && !this.isDeviceLost) {
      this.rafId = requestAnimationFrame(this.loop);
    }
  };
}
