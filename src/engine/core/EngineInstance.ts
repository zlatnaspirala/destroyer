/**
 * Destroyer Engine - Standalone Reusable Engine Instance
 * Clean public facade for out-of-core examples (/examples) and custom 3D apps
 * without coupling to the Anarchy game world.
 */

import { Camera } from '../camera/Camera';
import { DeviceManager } from './Device';
import { AddEntityParams, FlatEntityManager } from './FlatEntityManager';
import { FlatMaterial } from './Types';
import { GLBLoader, ParsedGLBPrimitive } from '../loaders/GLBLoader';
import { IndirectRenderer } from '../render/IndirectRenderer';

export interface EngineInstanceOptions {
  maxEntities?: number;
  maxMaterials?: number;
  maxJoints?: number;
  enableSubgroups?: boolean;
  enableCulling?: boolean;
  cullDistance?: number;
  maxDpr?: number;
}

export interface EngineFrameStats {
  fps: number;
  elapsedSeconds: number;
}

export class EngineInstance {
  public deviceManager: DeviceManager;
  public entityManager: FlatEntityManager;
  public camera: Camera;
  public renderer: IndirectRenderer;

  private canvas: HTMLCanvasElement | null = null;
  private isRunning = false;
  public isDeviceLost = false;
  private rafId: number | null = null;
  private maxDpr = 2.0;

  private startTime = 0;
  private lastTime = 0;
  private frameCount = 0;
  private lastFpsUpdate = 0;
  public fps = 60;

  private frameCallbacks: ((deltaSec: number, elapsedSec: number) => void)[] = [];
  public onDeviceLost?: (info: GPUDeviceLostInfo) => void;
  public onStatsUpdate?: (stats: EngineFrameStats) => void;

  private readonly maxEntities: number;
  private readonly maxMaterials: number;
  private readonly maxJoints: number;

  constructor(options: EngineInstanceOptions = {}) {
    this.maxEntities = options.maxEntities ?? 1024;
    this.maxMaterials = options.maxMaterials ?? 64;
    this.maxJoints = options.maxJoints ?? 128;
    this.maxDpr = options.maxDpr ?? 2.0;

    this.deviceManager = new DeviceManager();
    this.entityManager = new FlatEntityManager(this.maxEntities, this.maxMaterials, this.maxJoints);
    this.camera = new Camera();
    this.renderer = new IndirectRenderer(this.deviceManager, this.entityManager, this.camera);
    this.attachDeviceLostHandler();
  }

  private attachDeviceLostHandler(): void {
    this.deviceManager.onDeviceLost((info) => {
      this.isDeviceLost = true;
      this.stop();
      if (this.onDeviceLost) this.onDeviceLost(info);
    });
  }

  async init(
    canvas: HTMLCanvasElement,
    options: Omit<EngineInstanceOptions, 'maxEntities' | 'maxMaterials' | 'maxJoints'> = {}
  ): Promise<{ success: boolean; error?: string }> {
    this.canvas = canvas;
    this.isDeviceLost = false;
    if (options.maxDpr !== undefined) {
      this.maxDpr = options.maxDpr;
    }

    try {
      const res = await this.deviceManager.init(options.enableSubgroups ?? true);
      if (!res.device) {
        return { success: false, error: 'WebGPU device initialization failed.' };
      }

      const dpr = Math.min(window.devicePixelRatio || 1, this.maxDpr);
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(1, Math.floor((rect.width || window.innerWidth || 800) * dpr));
      const h = Math.max(1, Math.floor((rect.height || window.innerHeight || 600) * dpr));
      canvas.width = w;
      canvas.height = h;

      this.deviceManager.configureCanvas(canvas);
      this.entityManager.initGPU(this.deviceManager.getDevice());

      await this.renderer.initPipelines({
        enableSubgroups: res.hasSubgroups && (options.enableSubgroups ?? true),
        enableCulling: options.enableCulling ?? true,
        cullDistance: options.cullDistance ?? 160.0,
      });

      if (this.deviceManager.isDeviceLost || this.isDeviceLost) {
        return { success: false, error: 'WebGPU device lost during initialization.' };
      }

      this.syncBindGroups();
      this.renderer.resize(w, h);
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || String(err) };
    }
  }

  /**
   * Interleaves an array of procedural/GLB primitives into the unified vertex/index buffers,
   * registers each mesh in FlatEntityManager, refreshes bind groups, and returns their mesh IDs.
   */
  uploadPrimitives(primitives: ParsedGLBPrimitive[]): number[] {
    let totalVerts = 0;
    let totalIndices = 0;
    const stride = 22;

    for (const p of primitives) {
      totalVerts += Math.floor(p.positions.length / 3);
      totalIndices += p.indices.length;
    }

    const combinedVerts = new Float32Array(totalVerts * stride);
    const combinedIndices = new Uint32Array(totalIndices);
    let vFloatOffset = 0;
    let iOffset = 0;
    let baseVertex = 0;

    const meshIds: number[] = [];
    for (const p of primitives) {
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
    this.syncBindGroups();
    return meshIds;
  }

  syncBindGroups(): void {
    this.renderer.updateBindGroups(
      this.entityManager.getEntityBuffer(),
      this.entityManager.getMaterialBuffer(),
      this.entityManager.getVisibleIndicesBuffer(),
      this.entityManager.getIndirectArgsBuffer(),
      this.entityManager.getJointMatricesBuffer()
    );
  }

  registerMaterial(material: FlatMaterial): number {
    return this.entityManager.registerMaterial(material);
  }

  addEntity(params: AddEntityParams): number {
    return this.entityManager.addEntity(params);
  }

  updateEntityMatrix(
    entityId: number,
    worldMatrix: Float32Array,
    posX: number,
    posY: number,
    posZ: number,
    boundingRadius = 2.5
  ): void {
    this.entityManager.updateEntityMatrixXYZ(entityId, worldMatrix, posX, posY, posZ, boundingRadius);
  }

  setEntityVisible(entityId: number, visible: boolean): void {
    this.entityManager.setEntityVisible(entityId, visible);
  }

  commitEntities(): void {
    if (this.isDeviceLost) return;
    this.entityManager.uploadToGPU(this.deviceManager.getDevice());
  }

  onFrame(callback: (deltaSec: number, elapsedSec: number) => void): () => void {
    this.frameCallbacks.push(callback);
    return () => {
      this.frameCallbacks = this.frameCallbacks.filter((fn) => fn !== callback);
    };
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

  resize(width: number, height: number): void {
    if (this.isDeviceLost || !this.canvas) return;
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    this.renderer.resize(width, height);
  }

  dispose(): void {
    this.stop();
    this.frameCallbacks = [];
    this.deviceManager.dispose();
    this.entityManager = new FlatEntityManager(this.maxEntities, this.maxMaterials, this.maxJoints);
    this.camera = new Camera();
    this.deviceManager = new DeviceManager();
    this.renderer = new IndirectRenderer(this.deviceManager, this.entityManager, this.camera);
    this.attachDeviceLostHandler();
    this.canvas = null;
    this.isDeviceLost = false;
  }

  private loop = (now: number) => {
    if (!this.isRunning || this.isDeviceLost) return;

    if (this.canvas) {
      const cw = this.canvas.clientWidth;
      const ch = this.canvas.clientHeight;
      if (cw > 0 && ch > 0) {
        const dpr = Math.min(window.devicePixelRatio || 1, this.maxDpr);
        const tw = Math.max(1, Math.floor(cw * dpr));
        const th = Math.max(1, Math.floor(ch * dpr));
        if (this.canvas.width !== tw || this.canvas.height !== th) {
          this.resize(tw, th);
        }
      }
    }

    const deltaSec = Math.min((now - this.lastTime) / 1000, 0.1);
    const elapsedSec = (now - this.startTime) * 0.001;
    this.lastTime = now;

    this.frameCount++;
    if (now - this.lastFpsUpdate >= 500) {
      this.fps = Math.round((this.frameCount * 1000) / (now - this.lastFpsUpdate));
      this.frameCount = 0;
      this.lastFpsUpdate = now;
      if (this.onStatsUpdate) {
        this.onStatsUpdate({ fps: this.fps, elapsedSeconds: elapsedSec });
      }
    }

    for (let i = 0; i < this.frameCallbacks.length; i++) {
      this.frameCallbacks[i](deltaSec, elapsedSec);
    }

    const dev = this.deviceManager.getDevice();
    this.entityManager.uploadToGPU(dev);
    this.camera.update(deltaSec);
    this.renderer.render(elapsedSec, {});

    if (this.isRunning && !this.isDeviceLost) {
      this.rafId = requestAnimationFrame(this.loop);
    }
  };
}

export function createEngine(options?: EngineInstanceOptions): EngineInstance {
  return new EngineInstance(options);
}
