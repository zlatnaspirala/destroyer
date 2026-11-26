/**
 * Destroyer Engine - Core Type Definitions & Flat Buffer Structs
 * Optimized for WebGPU compute indirect draws & subgroup compaction
 */

// DrawIndexedIndirect argument struct (5 x uint32 = 20 bytes, aligned to 4 bytes)
export const DRAW_INDEXED_INDIRECT_STRIDE_BYTES = 20;
export const DRAW_INDEXED_INDIRECT_STRIDE_U32 = 5;

export interface DrawIndexedIndirectArgs {
  indexCount: number;
  instanceCount: number;
  firstIndex: number;
  baseVertex: number;
  firstInstance: number;
}

// Flat Mesh metadata in storage buffer
export interface MeshMetadata {
  id: number;
  name: string;
  firstIndex: number;
  indexCount: number;
  baseVertex: number;
  vertexCount: number;
  boundingRadius: number;
  hasSkinning: boolean;
  hasMorphTargets: boolean;
  morphTargetCount: number;
}

// Flat Entity Record
export interface EntityRecord {
  id: number;
  meshId: number;
  materialId: number;
  isActive: boolean;
  castShadows: boolean;
  animationClipIndex?: number;
  animationTime?: number;
  lightId?: number;
}

// Light Entity Types
export type LightType = 'SPOTLIGHT' | 'AREA_LIGHT';

export interface LightRecord {
  id: number;
  entityId: number;
  type: LightType;
  color: [number, number, number]; // r, g, b (0..1)
  intensity: number;               // 0.1..20.0
  range: number;                   // 1.0..100.0
  direction: [number, number, number];
  innerAngle: number;
  outerAngle: number;
  width: number;
  height: number;
  normal: [number, number, number];
}

// PBR Material parameters in flat buffer (16 floats per material = 64 bytes)
export interface FlatMaterial {
  baseColor: [number, number, number, number]; // r, g, b, a
  emissiveColor: [number, number, number, number]; // r, g, b, intensity
  roughness: number;
  metallic: number;
  ao: number;
  alphaCutoff: number;
  flags?: number; // bit 0 (1): Mech PBR override, bit 1 (2): Diffuse texture atlas
  atlasRect?: [number, number, number]; // [uOffset, vOffset, uvScale]
}

// Vertex Animation Types
export interface MorphTargetData {
  name: string;
  deltaPositions: Float32Array; // 3 floats per vertex (dx, dy, dz)
  deltaNormals?: Float32Array;
}

export interface SkeletonJoint {
  name: string;
  parentIndex: number;
  inverseBindMatrix: Float32Array; // 16 floats
  localMatrix: Float32Array;       // 16 floats
  worldMatrix: Float32Array;       // 16 floats
  initialTranslation?: [number, number, number];
  initialRotation?: [number, number, number, number];
  initialScale?: [number, number, number];
}

export interface AnimationChannel {
  targetNode: number; // joint index
  path: 'translation' | 'rotation' | 'scale';
  times: Float32Array;
  values: Float32Array;
  interpolation: 'LINEAR' | 'STEP';
}

export interface AnimationClip {
  name: string;
  duration: number;
  channels: AnimationChannel[];
}

// Engine Telemetry Stats
export interface EngineStats {
  fps: number;
  frameTimeMs: number;
  gpuCullTimeMs: number;
  gpuRenderTimeMs: number;
  totalInstances: number;
  visibleInstances: number;
  culledInstances: number;
  subgroupsSupported: boolean;
  subgroupsActive: boolean;
  subgroupMinSize: number;
  subgroupMaxSize: number;
  totalVertices: number;
  totalTriangles: number;
  indirectDrawCommands: number;
  bufferMemoryBytes: number;
  smartCullingEnabled: boolean;
  smartCullMode: 'EXTERIOR' | 'INTERIOR';
  smartCullBuilding: number;
  smartCullFloor: number;
  smartCullMinFloor: number;
  smartCullMaxFloor: number;
  smartCulledCount: number;
  isDriving: boolean;
  activeVehicleName: string;
  vehicleSpeedKmh: number;
  activeVehicleHealth: number;
  nearbyVehicleName: string;
  nearbyVehicleHealth: number;
  timeOfDayHours: number;
  dayNightPhase: 'DAWN' | 'DAY' | 'SUNSET' | 'NIGHT';
  dayNightPaused: boolean;
  dayNightSpeed: number;
  policeAlertActive: boolean;
  policeWantedLevel: number;
  policeDispatchCount: number;
  policeNearestDistMeters: number;
  policeEtaSeconds: number;
  policeCallerInfo: string;
  policeSpotted: boolean;
  policeHideSecondsLeft: number;
  policeHideTotalSeconds: number;
  cityCitizenCount: number;
  cctvCameraCount: number;
  bigCrimeActive: boolean;
  policeSirenWarningActive: boolean;
  policeSirenCountdown: number;
  isJailed: boolean;
  jailTimeLeft: number;
  jailLocationName: string;
  jailReason: string;
  custodyStage: 'NONE' | 'SLOWED' | 'ESCORT_TO_CAR' | 'DRIVING_TO_STATION' | 'WALKING_TO_CELL' | 'JAILED' | 'RELEASE_PAPER';
  custodyDistLeft: number;
  offenseCount: number;
  firstHooliganEligible: boolean;
  socialWorkActive: boolean;
  socialWorkCollected: number;
  socialWorkRequired: number;
  garbageNearby: boolean;
  hasWeapon: boolean;
  weaponAmmo: number;
  gunShopNearby: boolean;
  activePatrolCount: number;
  trafficGridOverlay: boolean;
  currentDistrict: string;
  stadiumScoreHome: number;
  stadiumScoreAway: number;
}

export interface MinimapLandmark {
  id: string;
  label: string;
  kind: 'stadium' | 'lunapark' | 'cemetery' | 'park' | 'police' | 'gunshop' | 'prison' | 'tower';
  x: number;
  z: number;
  halfW: number;
  halfD: number;
}

export interface MinimapSnapshot {
  playerX: number;
  playerZ: number;
  playerRotY: number;
  camTheta: number;
  isDriving: boolean;
  policeAlertActive: boolean;
  bigCrimeActive: boolean;
  ballX: number;
  ballZ: number;
  landmarks: MinimapLandmark[];
  vehicles: { x: number; z: number; rotY: number; kind: 'police' | 'traffic' | 'parked'; activeAlert: boolean }[];
}

export interface DriveableVehicle {
  id: string;
  name: string;
  position: [number, number, number];
  rotationY: number;
  speed: number;
  velX: number;
  velZ: number;
  angularVelY: number;
  tiltX: number;
  tiltZ: number;
  steerAngle: number;
  health: number;
  maxHealth: number;
  impactCooldown: number;
  isAiControlled?: boolean;
  entityIds: number[];
  colliderId: string;
}

export interface DestroyerConfig {
  canvas: HTMLCanvasElement;
  enableSubgroups?: boolean;
  enableCulling?: boolean;
  maxEntities?: number;
  maxMaterials?: number;
  maxJoints?: number;
}
