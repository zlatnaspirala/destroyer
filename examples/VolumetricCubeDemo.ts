/**
 * Destroyer Engine - Out-of-Core WebGPU Example (/examples)
 * Scene: Ground Plane + One Rotating Cube + One Volumetric Light Cone
 *
 * Uses the exported `engine` instance directly from '../src/engine' without
 * touching or depending on the Destroyer Anarchy game template.
 */

import { Camera, engine, Mat4, ProceduralModels } from '../src/engine';

export interface VolumetricDemoStats {
  fps: number;
  cubeRotating: boolean;
  volumetricEnabled: boolean;
  ssrEnabled: boolean;
  bloomEnabled: boolean;
  motionBlurEnabled: boolean;
  fxaaEnabled: boolean;
}

export class VolumetricCubeDemo {
  public cubeRotating = true;
  public volumetricEnabled = true;
  public ssrEnabled = true;
  public bloomEnabled = true;
  public motionBlurEnabled = true;
  public fxaaEnabled = true;

  private cubeEntityId = -1;
  private volumetricConeEntityId = -1;
  private bulbEntityId = -1;

  private cubeAngleY = 0.5;
  private cubeAngleX = 0.15;
  private elapsedSim = 0;
  private readonly spinVelocityY = 1.35;
  private cubeMatrix = Mat4.create();

  public onDeviceLost?: (info: GPUDeviceLostInfo) => void;
  public onStatsUpdate?: (stats: VolumetricDemoStats) => void;

  public get camera(): Camera {
    return engine.camera;
  }

  async init(canvas: HTMLCanvasElement): Promise<{ success: boolean; error?: string }> {
    // Ensure a clean engine instance before initializing this example
    engine.dispose();

    engine.onDeviceLost = (info) => {
      if (this.onDeviceLost) this.onDeviceLost(info);
    };
    engine.onStatsUpdate = (frameStats) => {
      if (this.onStatsUpdate) {
        this.onStatsUpdate({
          fps: frameStats.fps,
          cubeRotating: this.cubeRotating,
          volumetricEnabled: this.volumetricEnabled,
          ssrEnabled: this.ssrEnabled,
          bloomEnabled: this.bloomEnabled,
          motionBlurEnabled: this.motionBlurEnabled,
          fxaaEnabled: this.fxaaEnabled,
        });
      }
    };

    const res = await engine.init(canvas, {
      enableSubgroups: true,
      enableCulling: true,
      cullDistance: 120.0,
    });
    if (!res.success) return res;

    this.configureLightingAndCamera();
    this.buildScene();
    return { success: true };
  }

  private configureLightingAndCamera(): void {
    engine.renderer.dayNightEnabled = false;
    engine.renderer.postProcessEnabled = true;
    engine.renderer.ssrEnabled = this.ssrEnabled;
    engine.renderer.bloomEnabled = this.bloomEnabled;
    engine.renderer.motionBlurEnabled = this.motionBlurEnabled;
    engine.renderer.fxaaEnabled = this.fxaaEnabled;
    engine.renderer.motionBlurStrength = 0.9;
    engine.renderer.ssrIntensity = 1.0;
    engine.renderer.bloomIntensity = 0.78;
    engine.renderer.cubeSpinSpeed = this.cubeRotating ? this.spinVelocityY : 0;
    engine.renderer.cubeCenterY = 1.85;
    engine.renderer.volumetricEnabled = this.volumetricEnabled;
    engine.renderer.trafficGridOverlay = false;

    // Directional spotlight pointing from [3.8, 8.0, 2.8] toward [0, 1.4, 0]
    engine.renderer.lightDir = [-0.41, -0.86, -0.30];
    engine.renderer.lightColor = [1.0, 0.88, 0.64];
    engine.renderer.lightIntensity = 2.85;
    engine.renderer.ambientColor = [0.20, 0.28, 0.48];
    engine.renderer.ambientIntensity = 0.22;
    engine.renderer.skyHorizonColor = [0.03, 0.045, 0.09];
    engine.renderer.shadowStrength = 0.82;
    engine.renderer.exposure = 1.18;
    engine.renderer.fogDensity = 0.0024;

    engine.camera.setMode('ORBIT');
    this.resetCamera();
  }

  private buildScene(): void {
    // 1. Procedural meshes: Ground, Cube, Volumetric Light Cone, Light Fixture Cap
    const groundPrim = ProceduralModels.createCube(0.5);
    groundPrim.name = 'Ground_Slab';

    const cubePrim = ProceduralModels.createCube(0.95);
    cubePrim.name = 'Rotating_Cube';

    const conePrim = ProceduralModels.createVolumetricCone(0.32, 3.8, 10.6, 36);
    conePrim.name = 'Volumetric_Light_Cone';

    const bulbPrim = ProceduralModels.createCube(0.24);
    bulbPrim.name = 'Light_Fixture_Core';

    const [groundMeshId, cubeMeshId, coneMeshId, bulbMeshId] = engine.uploadPrimitives([
      groundPrim,
      cubePrim,
      conePrim,
      bulbPrim,
    ]);

    // 2. Materials (calibrated for HDR post-processing: dark obsidian mirror floor + luminous metallic cube)
    const groundMatId = engine.registerMaterial({
      baseColor: [0.07, 0.09, 0.13, 1.0],
      emissiveColor: [0, 0, 0, 0],
      roughness: 0.22,
      metallic: 0.55,
      ao: 1.0,
      alphaCutoff: 0.5,
      flags: 4,
    });

    const cubeMatId = engine.registerMaterial({
      baseColor: [0.16, 0.78, 0.98, 1.0],
      emissiveColor: [0.07, 0.34, 0.52, 1.25],
      roughness: 0.16,
      metallic: 0.92,
      ao: 1.0,
      alphaCutoff: 0.5,
    });

    const volumetricMatId = engine.registerMaterial({
      baseColor: [1.0, 0.92, 0.72, 1.0],
      emissiveColor: [1.0, 0.84, 0.48, 2.2],
      roughness: 1.0,
      metallic: 0.0,
      ao: 1.0,
      alphaCutoff: 0.0,
      flags: 32,
    });

    const bulbMatId = engine.registerMaterial({
      baseColor: [1.0, 0.96, 0.85, 1.0],
      emissiveColor: [1.0, 0.90, 0.58, 4.2],
      roughness: 0.12,
      metallic: 0.1,
      ao: 1.0,
      alphaCutoff: 0.5,
    });

    // 3. Ground Plane Entity (36m x 0.25m x 36m centered at [0, -0.125, 0])
    const groundWorld = Mat4.create();
    Mat4.fromTranslationRotationScale([0, -0.125, 0], [0, 0, 0, 1], [36, 0.25, 36], groundWorld);
    engine.addEntity({
      meshId: groundMeshId,
      materialId: groundMatId,
      worldMatrix: groundWorld,
      sphereCenter: [0, -0.125, 0, 30.0],
      flags: 1,
      name: 'Demo_Ground',
    });

    // 4. Rotating Cube Entity
    Mat4.fromTranslationXYZ(0, 1.85, 0, this.cubeMatrix);
    this.cubeEntityId = engine.addEntity({
      meshId: cubeMeshId,
      materialId: cubeMatId,
      worldMatrix: this.cubeMatrix,
      sphereCenter: [0, 1.85, 0, 2.2],
      flags: 1,
      name: 'Demo_Rotating_Cube',
    });

    // 5. Volumetric Light Cone & Fixture oriented along beam direction
    const beamDir = [-0.41, -0.86, -0.30];
    const dLen = Math.hypot(beamDir[0], beamDir[1], beamDir[2]) || 1;
    const tx = beamDir[0] / dLen;
    const ty = beamDir[1] / dLen;
    const tz = beamDir[2] / dLen;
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

    const coneWorld = Mat4.create();
    Mat4.fromTranslationRotationScale([3.8, 8.0, 2.8], [qx, qy, qz, qw], [1, 1, 1], coneWorld);
    this.volumetricConeEntityId = engine.addEntity({
      meshId: coneMeshId,
      materialId: volumetricMatId,
      worldMatrix: coneWorld,
      sphereCenter: [1.9, 4.0, 1.4, 8.0],
      flags: 1,
      name: 'Demo_Volumetric_Light',
    });

    const bulbWorld = Mat4.create();
    Mat4.fromTranslationRotationScale([3.8, 8.05, 2.8], [qx, qy, qz, qw], [1.2, 0.7, 1.2], bulbWorld);
    this.bulbEntityId = engine.addEntity({
      meshId: bulbMeshId,
      materialId: bulbMatId,
      worldMatrix: bulbWorld,
      sphereCenter: [3.8, 8.05, 2.8, 1.0],
      flags: 1,
      name: 'Demo_Spotlight_Emitter',
    });

    engine.commitEntities();

    // 6. Per-frame animation hook: smoothly rotate the cube & update rotational blur state
    engine.onFrame((deltaSec) => {
      if (!this.cubeRotating || this.cubeEntityId < 0) {
        engine.renderer.cubeSpinSpeed = 0;
        return;
      }

      engine.renderer.cubeSpinSpeed = this.spinVelocityY;
      this.elapsedSim += deltaSec;
      this.cubeAngleY += deltaSec * this.spinVelocityY;
      this.cubeAngleX = Math.sin(this.elapsedSim * 0.85) * 0.30;
      const hoverY = 1.85 + Math.sin(this.elapsedSim * 1.4) * 0.18;
      engine.renderer.cubeCenterY = hoverY;

      const cyRot = Math.cos(this.cubeAngleY * 0.5);
      const syRot = Math.sin(this.cubeAngleY * 0.5);
      const cxRot = Math.cos(this.cubeAngleX * 0.5);
      const sxRot = Math.sin(this.cubeAngleX * 0.5);
      const rQw = cyRot * cxRot;
      const rQx = cyRot * sxRot;
      const rQy = syRot * cxRot;
      const rQz = -syRot * sxRot;

      Mat4.fromTRSValues(0, hoverY, 0, rQx, rQy, rQz, rQw, 1, 1, 1, this.cubeMatrix);
      engine.updateEntityMatrix(this.cubeEntityId, this.cubeMatrix, 0, hoverY, 0, 2.2);
    });
  }

  start(): void {
    engine.start();
  }

  stop(): void {
    engine.stop();
  }

  dispose(): void {
    engine.dispose();
  }

  resize(width: number, height: number): void {
    engine.resize(width, height);
  }

  toggleCubeRotation(): boolean {
    this.cubeRotating = !this.cubeRotating;
    engine.renderer.cubeSpinSpeed = this.cubeRotating ? this.spinVelocityY : 0;
    return this.cubeRotating;
  }

  toggleVolumetricLight(): boolean {
    this.volumetricEnabled = !this.volumetricEnabled;
    engine.renderer.volumetricEnabled = this.volumetricEnabled;
    engine.setEntityVisible(this.volumetricConeEntityId, this.volumetricEnabled);
    engine.setEntityVisible(this.bulbEntityId, this.volumetricEnabled);
    return this.volumetricEnabled;
  }

  toggleSSR(): boolean {
    this.ssrEnabled = !this.ssrEnabled;
    engine.renderer.ssrEnabled = this.ssrEnabled;
    return this.ssrEnabled;
  }

  toggleBloom(): boolean {
    this.bloomEnabled = !this.bloomEnabled;
    engine.renderer.bloomEnabled = this.bloomEnabled;
    return this.bloomEnabled;
  }

  toggleMotionBlur(): boolean {
    this.motionBlurEnabled = !this.motionBlurEnabled;
    engine.renderer.motionBlurEnabled = this.motionBlurEnabled;
    return this.motionBlurEnabled;
  }

  toggleFXAA(): boolean {
    this.fxaaEnabled = !this.fxaaEnabled;
    engine.renderer.fxaaEnabled = this.fxaaEnabled;
    return this.fxaaEnabled;
  }

  resetCamera(): void {
    engine.camera.target = [0, 1.55, 0];
    engine.camera.theta = 0.55;
    engine.camera.phi = 1.18;
    engine.camera.radius = 10.8;
    engine.camera.updatePositionFromSpherical();
  }
}
