/**
 * Destroyer Engine - Complete High-Performance WebGPU Game Engine
 * Features:
 * - Mobile-resilient device acquisition and auto-scaled workloads
 * - Device-lost recovery and graceful loop shutdown
 * - Indirect Draw Instancing & GPU Compute Frustum Culling
 */

import { VertexAnimationController } from './animation/VertexAnimation';
import { MixamoAnimations } from './animation/MixamoAnimations';
import { Camera } from './camera/Camera';
import { PlayerController } from './controls/PlayerController';
import { DeviceManager } from './core/Device';
import { FlatEntityManager } from './core/FlatEntityManager';
import { DestroyerConfig, DriveableVehicle, EngineStats, MinimapLandmark, MinimapSnapshot } from './core/Types';
import { FREE_3D_ASSETS_CATALOG, Free3DAssetEntry } from './loaders/FreeAssetCatalog';
import { GLBLoader, GLBParseResult, GLBTextureImage, ParsedGLBPrimitive } from './loaders/GLBLoader';
import { CityBuilder, StadiumMatchData } from './loaders/CityBuilder';
import { ProceduralModels } from './loaders/ProceduralModels';
import { Mat4 } from './math/Mat4';
import { IndirectRenderer } from './render/IndirectRenderer';
import { FBXLoader } from './loaders/FBXLoader';

export type { DriveableVehicle };

export const isMobileBrowser = (): boolean => {
  if (typeof navigator === 'undefined') return false;
  const uaMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
  const narrowScreen = typeof window !== 'undefined' && window.innerWidth < 768;
  const coarseTouch =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches &&
    (navigator.maxTouchPoints ?? 0) > 0;
  return uaMobile || narrowScreen || coarseTouch;
};

import { JoltPhysics } from './physics/JoltPhysics';

export class DestroyerEngine {
  public deviceManager: DeviceManager;
  public entityManager: FlatEntityManager;
  public camera: Camera;
  public renderer: IndirectRenderer;
  public animController: VertexAnimationController;
  public npcAnimController: VertexAnimationController;
  public citizenAnimController: VertexAnimationController;
  public cubicAnimController: VertexAnimationController;
  public playerController: PlayerController;
  public physics: JoltPhysics;

  private doorLeftEntityId = -1;
  private doorRightEntityId = -1;
  private elevatorEntityId = -1;
  private elevatorBtnUpEntityId = -1;
  private elevatorBtnDownEntityId = -1;

  private isRunning = false;
  private animationFrameId: number | null = null;
  private lastTime = 0;
  private frameCount = 0;
  private lastFpsUpdate = 0;
  private currentFps = 60;
  private currentFrameTime = 16.6;
  public readonly isMobile = isMobileBrowser();
  private mobileRenderScale = 1.0;
  private lowFpsAccumSec = 0;
  private highFpsAccumSec = 0;
  private simFrameCounter = 0;
  private lastSmartCullModeKey = -99;

  public isDeviceLost = false;
  public onDeviceLost?: (info: GPUDeviceLostInfo) => void;

  public stats: EngineStats = {
    fps: 60,
    frameTimeMs: 16.6,
    gpuCullTimeMs: 0.2,
    gpuRenderTimeMs: 1.4,
    totalInstances: 0,
    visibleInstances: 0,
    culledInstances: 0,
    subgroupsSupported: false,
    subgroupsActive: false,
    subgroupMinSize: 4,
    subgroupMaxSize: 64,
    totalVertices: 0,
    totalTriangles: 0,
    indirectDrawCommands: 0,
    bufferMemoryBytes: 0,
    smartCullingEnabled: true,
    smartCullMode: 'EXTERIOR',
    smartCullBuilding: -1,
    smartCullFloor: -1,
    smartCullMinFloor: 0,
    smartCullMaxFloor: 10,
    smartCulledCount: 0,
    isDriving: false,
    activeVehicleName: '',
    vehicleSpeedKmh: 0,
    activeVehicleHealth: 100,
    nearbyVehicleName: '',
    nearbyVehicleHealth: 100,
    timeOfDayHours: 10.5,
    dayNightPhase: 'DAY',
    dayNightPaused: false,
    dayNightSpeed: 1.0,
    policeAlertActive: false,
    policeWantedLevel: 0,
    policeDispatchCount: 0,
    policeNearestDistMeters: 0,
    policeEtaSeconds: 0,
    policeCallerInfo: '',
    policeSpotted: false,
    policeHideSecondsLeft: 0,
    policeHideTotalSeconds: 0,
    cityCitizenCount: 0,
    cctvCameraCount: 0,
    bigCrimeActive: false,
    policeSirenWarningActive: false,
    policeSirenCountdown: 0,
    isJailed: false,
    jailTimeLeft: 0,
    jailLocationName: '',
    jailReason: '',
    hasWeapon: false,
    weaponAmmo: 0,
    gunShopNearby: false,
    activePatrolCount: 2,
    custodyStage: 'NONE',
    custodyDistLeft: 0,
    offenseCount: 0,
    firstHooliganEligible: false,
    socialWorkActive: false,
    socialWorkCollected: 0,
    socialWorkRequired: 5,
    garbageNearby: false,
    trafficGridOverlay: true,
    currentDistrict: 'Downtown Core',
    stadiumScoreHome: 0,
    stadiumScoreAway: 0,
  };

  private currentCanvas: HTMLCanvasElement | null = null;
  private currentSubgroupsPreference = true;
  private currentCullingPreference = true;

  public smartCullingEnabled = true;
  private buildingFloorEntities: { buildingIndex: 0 | 1; floor: number; entityIds: number[] }[] = [];
  private buildingBannerEntityIds: [number, number] = [-1, -1];
  private groundSlabEntityId = -1;
  private playerEntityIds: number[] = [];
  private npcEntityIds: number[] = [];
  private cityEntityIds: number[] = [];
  public vehicles: DriveableVehicle[] = [];

  private customPlayerGLB: { buffer: ArrayBuffer; name: string } | null = null;
  private customNpcGLB: { buffer: ArrayBuffer; name: string } | null = null;
  private preferCubicPlayer = false;
  private isCustomPlayerRig = false;
  private playerWalkClipName = 'Human_Walk_Cycle';
  private playerIdleClipName: string | null = 'BVH_Idle_Mocap';
  private playerJumpClipName: string | null = 'BVH_Jump_Mocap';
  private playerPunchClipName: string | null = 'BVH_Punch_Mocap';

  // Sitting Desk Office Worker NPC state (placed at Floor 0 Front Reception Desk)
  private npcJointOffset = 0;
  private npcHasSkinning = false;
  private npcIdleClipName: string | null = null;
  private npcHitClipName: string | null = null;
  private npcHitTimer = 0;
  private npcHitDuration = 0.9;
  private npcBasePos: [number, number, number] = [-2.5, 0.45, 16.82];
  public activeNpcSourceLabel = 'Procedural Sitting Worker';

  // Scaled & Colored Remy + Cubic Custom Street Citizens + Police Officers + Traffic + 15 Police Cars + 18 CCTV Cameras (zero alloc)
  private citizenJointOffset = 0;
  private citizenJointCount = 0;
  private citizenHasSkinning = false;
  private citizenTrackCount = 6; // 0:WalkA, 1:WalkB, 2:WalkFast, 3:PhoneCall, 4:PoliceWalk, 5:PolicePunch
  private citizenWalkClipName: string | null = null;
  private citizenPhoneClipName: string | null = null;
  private citizenPunchClipName: string | null = null;
  private citizenRagdollAirClipName: string | null = null;
  private citizenRagdollGroundClipName: string | null = null;
  private cubicJointOffset = 0;
  private cubicJointCount = 0;
  private cubicHasSkinning = false;
  private cubicTrackCount = 6; // 0:WalkA, 1:WalkB, 2:WalkFast, 3:PhoneCall, 4:Punch, 5:Idle
  private citizenSimTime = 0;
  private citizenAgents: {
    id: string;
    name: string;
    rigType: 'remy' | 'cubic';
    trait: 'FLEE' | 'FIGHTER' | 'CALLER';
    propKind: 'briefcase' | 'backpack' | 'cap' | 'sunglasses' | 'coffee' | 'hardhat' | 'wrench' | 'headphones';
    propEntityId: number;
    entityIds: number[];
    phoneEntityId: number;
    x: number;
    z: number;
    rotY: number;
    scaleXZ: number;
    scaleY: number;
    walkSpeed: number;
    axis: 'x' | 'z';
    minBound: number;
    maxBound: number;
    dir: 1 | -1;
    walkTrackOffset: number;
    fastWalkTrackOffset: number;
    phoneTrackOffset: number;
    punchTrackOffset: number;
    idleTrackOffset: number;
    ragdollJointOffset: number;
    stumbleTimer: number;
    animPauseTimer: number;
    pushVelX: number;
    pushVelZ: number;
    phoneCallTimer: number;
    fleeTimer: number;
    aggroTimer: number;
    punchSwingTimer: number;
    attackCooldown: number;
    usingPhoneTrack: boolean;
    usingPunchTrack: boolean;
    usingIdleTrack: boolean;
    usingRagdollTrack: boolean;
    ragdollActive: boolean;
    ragdollTimer: number;
    ragdollAge: number;
    ragdollHitCooldown: number;
    ragdollComX: number;
    ragdollComY: number;
    ragdollComZ: number;
    ragdollVx: number;
    ragdollVy: number;
    ragdollVz: number;
    ragdollPitch: number;
    ragdollRoll: number;
    ragdollAngVelX: number;
    ragdollAngVelY: number;
    ragdollAngVelZ: number;
    punchTarget: import('./physics/JoltPhysics').NPCPunchTarget;
  }[] = [];
  private policeOfficers: {
    id: string;
    name: string;
    entityIds: number[];
    x: number;
    y: number;
    z: number;
    rotY: number;
    homeX: number;
    homeZ: number;
    patrolDir: 1 | -1;
    patrolAxis: 'x' | 'z';
    patrolRange: number;
    scaleXZ: number;
    scaleY: number;
    trackOffset: number;
    punchTrackOffset: number;
    ragdollJointOffset: number;
    usingPunchTrack: boolean;
    usingRagdollTrack: boolean;
    ragdollActive: boolean;
    ragdollTimer: number;
    ragdollAge: number;
    ragdollHitCooldown: number;
    ragdollComX: number;
    ragdollComY: number;
    ragdollComZ: number;
    ragdollVx: number;
    ragdollVy: number;
    ragdollVz: number;
    ragdollPitch: number;
    ragdollRoll: number;
    ragdollAngVelX: number;
    ragdollAngVelY: number;
    ragdollAngVelZ: number;
    stumbleTimer: number;
    kickCooldown: number;
    firstPunchLanded: boolean;
    cuffWindupTimer: number;
    punchAnimTimer: number;
    isCruiserUnit: boolean;
    activeInScene: boolean;
    assignedCarIdx: number;
    punchTarget: import('./physics/JoltPhysics').NPCPunchTarget;
  }[] = [];
  private policeCarAgents: {
    vehicle: DriveableVehicle;
    vehicleIndex: number;
    barRedEntityId: number;
    barBlueEntityId: number;
    patrolAxis: 'x' | 'z';
    laneCoord: number;
    patrolDir: 1 | -1;
    minCoord: number;
    maxCoord: number;
    patrolSpeed: number;
    pursuitSpeed: number;
    evadeTimer: number;
    evadeSign: number;
    patrolTurnCooldown: number;
    ramCooldown: number;
    dispatched: boolean;
    deployedThisAlert: boolean;
    sector: 'NORTH' | 'SOUTH';
    alwaysPatrol: boolean;
    homeX: number;
    homeY: number;
    homeZ: number;
    homeRotY: number;
    blockedTimer: number;
    loopSampleX: number;
    loopSampleZ: number;
    loopWindowTimer: number;
    loopCumYaw: number;
    lastTrackYaw: number;
    loopEscapeTimer: number;
    loopBreakTargetX: number;
    loopBreakTargetZ: number;
    forceDirectTarget: boolean;
    lastIntersectionKey: number;
    patrolTurnSeed: number;
  }[] = [];
  private cctvNodes: {
    id: string;
    name: string;
    x: number;
    y: number;
    z: number;
    baseRotY: number;
    headEntityId: number;
    ledEntityId: number;
    phase: number;
    alertCooldown: number;
  }[] = [];

  // Police Dispatch, Continuous Visual Arrest, Police Station Jail (2:00), Obligations & Periphery Garbage
  private policeAlertActive = false;
  private policeAlertTimer = 0;
  private policeHideTotalSeconds = 0;
  private policeSpotted = false;
  private lastKnownPlayerX = 0;
  private lastKnownPlayerY = 0;
  private lastKnownPlayerZ = 25;
  private policeWantedLevel = 0;
  private policeDispatchCount = 0;
  private policeCallerInfo = '';
  private policeNearestDistMeters = 0;
  private policeEtaSeconds = 0;
  private policeLightbarTimer = 0;
  private bigCrimeActive = false;
  private policeSirenWarningActive = false;
  private policeSirenCountdown = 0;
  private static readonly POLICE_OFFICER_SIGHT_RADIUS = 30.0;
  private static readonly POLICE_CAR_SIGHT_RADIUS = 48.0;
  private static readonly CCTV_SIGHT_RADIUS = 22.0;
  private isJailed = false;
  private jailTimeLeft = 0;
  private jailLocationName = '';
  private jailReason = '';
  private policeJailCellPos: [number, number, number] = [-17.6, 0.14, 77.2];
  private gunShopCounterPos: [number, number, number] = [44.0, 0.12, 52.4];
  private hasWeapon = false;
  private weaponAmmo = 0;
  private gunShopNearby = false;
  private activePatrolCount = 2;
  private pistolEntityId = -1;
  private scratchPistolMat = Mat4.create();
  private billboardScreenEntityIds: number[] = [];
  private billboardNormalMatId = 0;
  private billboardWantedMatId = 0;
  private audioCtx: AudioContext | null = null;
  private sirenAudioCooldown = 0;

  private custodyStage: EngineStats['custodyStage'] = 'NONE';
  public custodyCameraTarget: [number, number, number] = [0, 1.4, 25.0];
  private custodyCarIdx = -1;
  private custodyOfficerIdx = -1;
  private custodyEscortTimer = 0;
  private custodyCarDoorX = 0;
  private custodyCarDoorZ = 0;
  private custodyDriveWaypointsX = new Float64Array(8);
  private custodyDriveWaypointsZ = new Float64Array(8);
  private custodyDriveWaypointCount = 0;
  private custodyDriveWaypointIdx = 0;
  private custodyDriveStuckTimer = 0;
  private custodyDriveTotalTimer = 0;
  private custodyWalkWaypointsX = new Float64Array(6);
  private custodyWalkWaypointsZ = new Float64Array(6);
  private custodyWalkWaypointCount = 0;
  private custodyWalkWaypointIdx = 0;
  private custodyDistLeft = 0;
  private offenseCount = 0;
  private firstHooliganEligible = false;
  private socialWorkActive = false;
  private socialWorkCollected = 0;
  private readonly socialWorkRequired = 5;
  private garbageNearby = false;
  private nearestGarbageIdx = -1;
  private garbageItems: {
    id: string;
    name: string;
    entityId: number;
    x: number;
    y: number;
    z: number;
    collected: boolean;
  }[] = [];
  private policeJailGateEntityId = -1;
  private policeJailGateOpenFactor = 1.0;

  // Zero-alloc scratch helpers for citizens, police officers, CCTV, clouds & dispatch
  private tempCitizenMat = Mat4.create();
  private scratchPhoneMat = Mat4.create();
  private scratchPropMat = Mat4.create();
  private scratchFireMat = Mat4.create();
  private scratchCctvMat = Mat4.create();
  private tempCloudMat = Mat4.create();
  private scratchAgentPos: [number, number, number] = [0, 0, 0];
  private scratchAgentDisp: [number, number, number] = [0, 0, 0];
  private trafficCarAgents: {
    vehicle: DriveableVehicle;
    vehicleIndex: number;
    patrolAxis: 'x' | 'z';
    laneCoord: number;
    patrolDir: 1 | -1;
    speed: number;
    lastIntersectionKey: number;
    turnCooldown: number;
    turnSeed: number;
    stunTimer: number;
    prevHealth: number;
    stuckTimer: number;
    lastSampleX: number;
    lastSampleZ: number;
  }[] = [];
  private semaphoreNodes: {
    avIdx: number;
    stIdx: number;
    phaseOffset: number;
    cycleSeconds: number;
    ewRedId: number;
    ewYellowId: number;
    ewGreenId: number;
    nsRedId: number;
    nsYellowId: number;
    nsGreenId: number;
    ewState: number; // 0=RED, 1=YELLOW, 2=GREEN
    nsState: number;
  }[] = [];
  private semaphoreGridLookup = new Int8Array(63);
  private semaphoreElapsed = 0;
  private scratchHopX = 0;
  private scratchHopZ = 0;
  private scratchHopAxis: 'x' | 'z' = 'x';
  private scratchHopDir: 1 | -1 = 1;
  private scratchHopLane = 0;
  private vehicleFireSlots: {
    coreEntityId: number;
    smokeEntityId: number;
    active: boolean;
  }[] = [];
  private cloudNodes: {
    entityId: number;
    x: number;
    y: number;
    z: number;
    scaleX: number;
    scaleY: number;
    scaleZ: number;
    sinH: number;
    cosH: number;
    speed: number;
    radius: number;
  }[] = [];
  private cityLandmarks: MinimapLandmark[] = [];
  private animatedRideNodes: {
    entityId: number;
    tag: 'ferris_wheel' | 'ferris_gondola' | 'carousel_deck' | 'drop_tower_car';
    pivotX: number;
    pivotY: number;
    pivotZ: number;
    phase: number;
    sphereRadius: number;
  }[] = [];
  private stadiumMatchSpec: StadiumMatchData | null = null;
  private stadiumSoccerBall = {
    entityId: -1,
    x: 350,
    y: 0.28,
    z: 68,
    vx: 0,
    vy: 0,
    vz: 0,
    rotX: 0,
    rotZ: 0,
    homeScore: 0,
    awayScore: 0,
    goalCooldown: 0,
  };
  private stadiumPlayers: {
    id: string;
    team: 'HOME' | 'AWAY';
    isKeeper: boolean;
    entityIds: number[];
    homeX: number;
    homeZ: number;
    x: number;
    z: number;
    rotY: number;
    walkTrackOffset: number;
    fastWalkTrackOffset: number;
    usingFastTrack: boolean;
    kickCooldown: number;
    ragdollSlotIdx: number;
    ragdollActive: boolean;
    ragdollTimer: number;
    ragdollAge: number;
    ragdollHitCooldown: number;
    ragdollComX: number;
    ragdollComY: number;
    ragdollComZ: number;
    ragdollVx: number;
    ragdollVy: number;
    ragdollVz: number;
    ragdollPitch: number;
    ragdollRoll: number;
    ragdollAngVelX: number;
    ragdollAngVelY: number;
    ragdollAngVelZ: number;
    ragdollJointOffset: number;
    usingRagdollTrack: boolean;
    scaleXZ: number;
    scaleY: number;
    punchTarget: import('./physics/JoltPhysics').NPCPunchTarget;
  }[] = [];
  private stadiumRagdollPoolOffsets: number[] = [];
  private stadiumRagdollPoolOwner: number[] = [];
  private tempRideMat = Mat4.create();
  private tempBallMat = Mat4.create();
  private minimapVehiclesBuf: MinimapSnapshot['vehicles'] = [];
  private minimapSnapshotBuf: MinimapSnapshot = {
    playerX: 0,
    playerZ: 25,
    playerRotY: Math.PI,
    camTheta: 0,
    isDriving: false,
    policeAlertActive: false,
    bigCrimeActive: false,
    ballX: 350,
    ballZ: 68,
    landmarks: [],
    vehicles: [],
  };
  private static readonly PATROL_AVENUES_Z = [-174, -104, -34, 34, 104, 174, 244];
  private static readonly PATROL_STREETS_X = [-224, -160, -96, -32, 30, 96, 160, 224, 288];
  private static readonly RIGHT_LANE_OFFSET = 2.7;
  private static readonly PATROL_TURN_AXES: ('x' | 'z')[] = ['x', 'x', 'x'];
  private static readonly PATROL_TURN_DIRS: (1 | -1)[] = [1, 1, 1];
  private static readonly PATROL_TURN_LANES = new Float64Array(3);
  private static readonly ROAD_BFS_QUEUE = new Int8Array(63);
  private static readonly ROAD_BFS_PARENT = new Int8Array(63);
  private static readonly ROAD_BFS_VISITED = new Uint8Array(63);

  // Moveable prop mesh/material caches (primitives + mid-level convex)
  private anarchyCrateMeshId = -1;
  private anarchyCrateMatId = -1;
  private anarchyBarrelMeshId = -1;
  private anarchyBarrelMatId = -1;
  private anarchyOctaCrateMeshId = -1;
  private anarchyOctaCrateMatId = -1;
  private anarchyConeMeshId = -1;
  private anarchyConeMatId = -1;
  private anarchyBinMeshId = -1;
  private anarchyBinMatId = -1;

  // Dynamic mesh + shared texture atlas state for runtime GLB prop spawning
  private loadedGeometryPrims: ParsedGLBPrimitive[] = [];
  private sharedAtlasImages: GLBTextureImage[] = [];
  private sharedAtlasMatRefs: { matId: number; globalTexIdx: number }[] = [];

  private tempPropMat = Mat4.create();
  private tempDynamicMat = Mat4.create();
  private userLockedClip = false;
  public activePlayerSourceLabel = 'Procedural Humanoid';

  constructor() {
    this.deviceManager = new DeviceManager();
    // Allocate capacity: 50,000 entities on desktop, 18,000 on mobile; 8192 joints for per-human ragdolls
    const entityCap = isMobileBrowser() ? 18000 : 50000;
    this.entityManager = new FlatEntityManager(entityCap, 512, 8192);
    this.camera = new Camera();
    this.renderer = new IndirectRenderer(this.deviceManager, this.entityManager, this.camera);
    this.animController = new VertexAnimationController(this.entityManager);
    this.npcAnimController = new VertexAnimationController();
    this.citizenAnimController = new VertexAnimationController();
    this.cubicAnimController = new VertexAnimationController();
    this.physics = new JoltPhysics();
    this.playerController = new PlayerController(this);

    // Listen to device loss
    this.deviceManager.onDeviceLost((info) => {
      this.isDeviceLost = true;
      this.stop();
      if (this.onDeviceLost) {
        this.onDeviceLost(info);
      }
    });
  }

  async init(config: DestroyerConfig): Promise<{ success: boolean; error?: string }> {
    this.currentCanvas = config.canvas;
    this.currentSubgroupsPreference = config.enableSubgroups ?? true;
    this.currentCullingPreference = config.enableCulling ?? true;
    this.isDeviceLost = false;

    try {
      const res = await this.deviceManager.init(this.currentSubgroupsPreference);
      if (!res.device) {
        return { success: false, error: 'WebGPU device acquisition failed.' };
      }

      // Resize canvas to match screen DPR before initial configure
      const rect = config.canvas.getBoundingClientRect();
      const dpr = this.getEffectiveDpr();
      const w = Math.max(1, Math.floor((rect.width || window.innerWidth || 800) * dpr));
      const h = Math.max(1, Math.floor((rect.height || window.innerHeight || 600) * dpr));
      config.canvas.width = w;
      config.canvas.height = h;

      this.deviceManager.configureCanvas(config.canvas);
      this.entityManager.initGPU(this.deviceManager.getDevice());

      await this.renderer.initPipelines({
        enableSubgroups: res.hasSubgroups,
        enableCulling: this.currentCullingPreference,
        cullDistance: this.isMobile ? 125.0 : 240.0,
        enableMobileOptimizations: this.isMobile,
      });

      if (this.deviceManager.isDeviceLost || this.isDeviceLost) {
        return { success: false, error: 'WebGPU device lost during initialization.' };
      }

      this.renderer.updateBindGroups(
        this.entityManager.getEntityBuffer(),
        this.entityManager.getMaterialBuffer(),
        this.entityManager.getVisibleIndicesBuffer(),
        this.entityManager.getIndirectArgsBuffer(),
        this.entityManager.getJointMatricesBuffer()
      );

      this.renderer.resize(w, h);

      // Update initial stats
      this.stats.subgroupsSupported = res.hasSubgroups;
      this.stats.subgroupsActive = this.renderer.subgroupsActive;
      this.stats.subgroupMinSize = res.subgroupMinSize;
      this.stats.subgroupMaxSize = res.subgroupMaxSize;

      // Load Anarchy game world
      await this.loadAnarchyWorld();

      return { success: true };
    } catch (err: any) {
      if (this.deviceManager.isDeviceLost || this.isDeviceLost) {
        console.warn('[DestroyerEngine Init Cancelled]:', err?.message || err);
      } else {
        console.error('[DestroyerEngine Init Error]:', err);
      }
      return { success: false, error: err?.message || String(err) };
    }
  }

  start(): void {
    if (this.isRunning || this.isDeviceLost) return;
    this.isRunning = true;
    this.lastTime = performance.now();
    this.lastFpsUpdate = this.lastTime;
    this.loop(this.lastTime);
  }

  stop(): void {
    this.isRunning = false;
    if (this.animationFrameId !== null) {
      cancelAnimationFrame(this.animationFrameId);
      this.animationFrameId = null;
    }
  }

  async restoreDevice(): Promise<{ success: boolean; error?: string }> {
    if (!this.currentCanvas) {
      return { success: false, error: 'No canvas associated with engine.' };
    }
    this.stop();
    this.deviceManager.dispose();

    // Settle delay allows mobile OS and GPU driver to release previous context
    await new Promise((resolve) => setTimeout(resolve, 250));

    this.deviceManager = new DeviceManager();
    this.renderer = new IndirectRenderer(this.deviceManager, this.entityManager, this.camera);
    this.deviceManager.onDeviceLost((info) => {
      this.isDeviceLost = true;
      this.stop();
      if (this.onDeviceLost) {
        this.onDeviceLost(info);
      }
    });

    const res = await this.init({
      canvas: this.currentCanvas,
      enableSubgroups: this.currentSubgroupsPreference,
      enableCulling: this.currentCullingPreference,
    });

    if (res.success) {
      this.isDeviceLost = false;
      this.start();
    }
    return res;
  }

  public getEffectiveDpr(): number {
    const rawDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    const cap = this.isMobile ? 1.0 : 2.0;
    return Math.max(0.5, Math.min(rawDpr, cap) * (this.isMobile ? this.mobileRenderScale : 1.0));
  }

  resize(width: number, height: number): void {
    if (this.isDeviceLost) return;
    if (this.currentCanvas) {
      if (this.currentCanvas.width !== width || this.currentCanvas.height !== height) {
        this.currentCanvas.width = width;
        this.currentCanvas.height = height;
      }
    }
    this.renderer.resize(width, height);
  }

  public setPlayerEntitiesVisible(visible: boolean): void {
    const ids = this.playerEntityIds;
    for (let i = 0; i < ids.length; i++) {
      this.entityManager.setEntityVisible(ids[i], visible);
    }
  }

  private loop = (currentTime: number) => {
    if (!this.isRunning || this.isDeviceLost) return;

    try {
      const workStart = performance.now();

      // Ensure canvas dimensions match DOM layout
      if (this.currentCanvas) {
        const clientW = this.currentCanvas.clientWidth;
        const clientH = this.currentCanvas.clientHeight;
        if (clientW > 0 && clientH > 0) {
          const dpr = this.getEffectiveDpr();
          const targetW = Math.max(1, Math.floor(clientW * dpr));
          const targetH = Math.max(1, Math.floor(clientH * dpr));
          if (this.currentCanvas.width !== targetW || this.currentCanvas.height !== targetH) {
            this.currentCanvas.width = targetW;
            this.currentCanvas.height = targetH;
            this.renderer.resize(targetW, targetH);
          }
        }
      }

      const deltaMs = currentTime - this.lastTime;
      const deltaSec = Math.min(deltaMs / 1000, 0.1);
      this.lastTime = currentTime;
      this.simFrameCounter = (this.simFrameCounter + 1) & 0x7fffffff;

      // FPS calculation & adaptive mobile resolution scaling
      this.frameCount++;
      if (currentTime - this.lastFpsUpdate >= 500) {
        const windowMs = currentTime - this.lastFpsUpdate;
        this.currentFps = Math.round((this.frameCount * 1000) / windowMs);
        this.frameCount = 0;
        this.lastFpsUpdate = currentTime;
        if (this.isMobile) {
          const winSec = windowMs * 0.001;
          if (this.currentFps < 20) {
            this.lowFpsAccumSec += winSec;
            this.highFpsAccumSec = 0;
            if (this.lowFpsAccumSec >= 2.0 && this.mobileRenderScale > 0.70) {
              this.mobileRenderScale = Math.max(0.70, Math.round((this.mobileRenderScale - 0.1) * 100) / 100);
              this.lowFpsAccumSec = 0;
            }
          } else if (this.currentFps >= 48) {
            this.highFpsAccumSec += winSec;
            this.lowFpsAccumSec = 0;
            if (this.highFpsAccumSec >= 4.0 && this.mobileRenderScale < 1.0) {
              this.mobileRenderScale = Math.min(1.0, Math.round((this.mobileRenderScale + 0.05) * 100) / 100);
              this.highFpsAccumSec = 0;
            }
          } else {
            this.lowFpsAccumSec = 0;
            this.highFpsAccumSec = 0;
          }
        }
      }

      // Advance dynamic Day-Night cycle lighting & atmosphere (zero alloc)
      this.renderer.updateDayNightCycle(deltaSec);

      // Update dynamic physics objects (automatic sliding door, elevator, moveable props) - zero alloc
      if (this.physics) {
        const physDyn = this.physics.updateDynamicPhysics(deltaSec, this.playerController.position);
        const elevatorDeltaY = physDyn.elevatorDeltaY;
        const dynMat = this.tempDynamicMat;

        // Update Left Sliding Door Matrix
        if (this.doorLeftEntityId >= 0) {
          const doorX = -2.0 - this.physics.doorOpenFactor * 3.5;
          Mat4.fromTranslationXYZ(doorX, 1.2, 20.0, dynMat);
          this.entityManager.updateEntityMatrixXYZ(this.doorLeftEntityId, dynMat, doorX, 1.2, 20.0, 4.0);
        }

        // Update Right Sliding Door Matrix
        if (this.doorRightEntityId >= 0) {
          const doorX = 2.0 + this.physics.doorOpenFactor * 3.5;
          Mat4.fromTranslationXYZ(doorX, 1.2, 20.0, dynMat);
          this.entityManager.updateEntityMatrixXYZ(this.doorRightEntityId, dynMat, doorX, 1.2, 20.0, 4.0);
        }

        // Update Moving Elevator Platform Matrix
        const eleY = this.physics.elevatorY;
        if (this.elevatorEntityId >= 0) {
          Mat4.fromTranslationXYZ(14.0, eleY, 10.0, dynMat);
          this.entityManager.updateEntityMatrixXYZ(this.elevatorEntityId, dynMat, 14.0, eleY, 10.0, 5.0);
        }

        // Update Elevator Cab Buttons
        if (this.elevatorBtnUpEntityId >= 0) {
          Mat4.fromTranslationXYZ(12.02, eleY + 1.7, 10.8, dynMat);
          this.entityManager.updateEntityMatrixXYZ(this.elevatorBtnUpEntityId, dynMat, 12.02, eleY + 1.7, 10.8, 1.0);
        }

        if (this.elevatorBtnDownEntityId >= 0) {
          Mat4.fromTranslationXYZ(12.02, eleY + 1.3, 10.8, dynMat);
          this.entityManager.updateEntityMatrixXYZ(this.elevatorBtnDownEntityId, dynMat, 12.02, eleY + 1.3, 10.8, 1.0);
        }

        // If player is standing inside elevator cab, ride elevator synchronously (only on foot)
        if (this.playerController.activeVehicleIndex < 0) {
          const pPos = this.playerController.position;
          const newEleTop = eleY + 0.15;
          const prevEleTop = newEleTop - elevatorDeltaY;
          const insideCabXZ =
            Math.abs(pPos[0] - 14.0) <= 2.38 &&
            Math.abs(pPos[2] - 10.0) <= 2.38;
          const onPrevDeck =
            pPos[1] >= prevEleTop - 0.45 &&
            pPos[1] <= prevEleTop + 0.40 &&
            this.playerController.velocityY <= 0.5;

          if (insideCabXZ && onPrevDeck && elevatorDeltaY !== 0) {
            pPos[1] = elevatorDeltaY > 0
              ? Math.max(pPos[1] + elevatorDeltaY, newEleTop)
              : Math.max(0, newEleTop);
            if (this.playerController.velocityY < 0) {
              this.playerController.velocityY = 0;
            }
            this.playerController.isGrounded = true;
          }
        }

        // Update moveable crates & barrels physics and sync entity matrices (zero alloc, skip sleeping)
        this.physics.updateMoveableObjects(deltaSec);
        const moveObjs = this.physics.moveableObjects;
        for (let i = 0; i < moveObjs.length; i++) {
          const obj = moveObjs[i];
          if (obj.entityId < 0 || (obj.sleeping && !obj.needsMatrixSync)) continue;
          obj.needsMatrixSync = false;
          const cx = Math.cos(obj.tiltX * 0.5), sx = Math.sin(obj.tiltX * 0.5);
          const cy = Math.cos(obj.rotationY * 0.5), sy = Math.sin(obj.rotationY * 0.5);
          const cz = Math.cos(obj.tiltZ * 0.5), sz = Math.sin(obj.tiltZ * 0.5);
          const qw = cy * cx * cz + sy * sx * sz;
          const qx = cy * sx * cz + sy * cx * sz;
          const qy = sy * cx * cz - cy * sx * sz;
          const qz = cy * cx * sz - sy * sx * cz;
          const op = obj.position;
          Mat4.fromTRSValues(op[0], op[1], op[2], qx, qy, qz, qw, 1, 1, 1, this.tempPropMat);
          const rad = Math.max(1.2, Math.hypot(obj.halfExtents[0], obj.halfExtents[1], obj.halfExtents[2]) + 0.3);
          this.entityManager.updateEntityMatrixXYZ(obj.entityId, this.tempPropMat, op[0], op[1], op[2], rad);
          if (obj.extraEntityIds) {
            const extras = obj.extraEntityIds;
            for (let ex = 0; ex < extras.length; ex++) {
              this.entityManager.updateEntityMatrixXYZ(extras[ex], this.tempPropMat, op[0], op[1], op[2], rad);
            }
          }
        }

        // Update non-driven parked/coasting cars (knockback, spin, tilt wobble & chain collisions) - zero alloc
        const custodyVehIdx =
          this.custodyCarIdx >= 0 && this.custodyCarIdx < this.policeCarAgents.length && this.isCustodyLocked()
            ? this.policeCarAgents[this.custodyCarIdx].vehicleIndex
            : -1;
        const anyParkedMoved = this.physics.updateNonDrivenVehicles(
          deltaSec,
          this.playerController.activeVehicleIndex,
          custodyVehIdx
        );
        if (anyParkedMoved) {
          const activeVehIdx = this.playerController.activeVehicleIndex;
          for (let vIdx = 0; vIdx < this.vehicles.length; vIdx++) {
            if (vIdx === activeVehIdx || vIdx === custodyVehIdx) continue;
            const car = this.vehicles[vIdx];
            const cx = Math.cos(car.tiltX * 0.5), sx = Math.sin(car.tiltX * 0.5);
            const cy = Math.cos(car.rotationY * 0.5), sy = Math.sin(car.rotationY * 0.5);
            const cz = Math.cos(car.tiltZ * 0.5), sz = Math.sin(car.tiltZ * 0.5);
            const qw = cy * cx * cz + sy * sx * sz;
            const qx = cy * sx * cz + sy * cx * sz;
            const qy = sy * cx * cz - cy * sx * sz;
            const qz = cy * cx * sz - sy * sx * cz;
            const cp = car.position;
            Mat4.fromTRSValues(cp[0], cp[1], cp[2], qx, qy, qz, qw, 1, 1, 1, this.tempPropMat);
            const carEnts = car.entityIds;
            for (let eIdx = 0; eIdx < carEnts.length; eIdx++) {
              this.entityManager.updateEntityMatrixXYZ(carEnts[eIdx], this.tempPropMat, cp[0], cp[1], cp[2], 3.2);
            }
          }
        }
      }

      // Continuous custody sequence (Escort to cruiser -> Live street transport -> Walk into real cell -> 2:00 sentence -> Paper)
      this.citizenSimTime += deltaSec;
      this.updateCustodySequence(deltaSec);

      // Camera update
      this.camera.update(deltaSec);

      // Player / Vehicle controller update
      this.playerController.update(deltaSec);

      // Vertex animation update (skipped when inside a car to save CPU skinning work)
      if (this.playerController.activeVehicleIndex >= 0 || this.custodyStage === 'DRIVING_TO_STATION') {
        // Player character hidden inside vehicle
      } else if (this.userLockedClip) {
        this.animController.update(deltaSec);
      } else if (!this.isCustomPlayerRig) {
        if (this.playerController.isPunching) {
          this.animController.evaluateClipAtTime('BVH_Punch_Mocap', this.playerController.punchTime);
        } else if (!this.playerController.isGrounded) {
          const jumpTime = Math.min(0.82, this.playerController.jumpTime);
          this.animController.evaluateClipAtTime('BVH_Jump_Mocap', jumpTime);
        } else if (this.playerController.landingImpactTimer > 0) {
          this.animController.evaluateClipAtTime('BVH_Jump_Mocap', 0.80);
        } else if (this.playerController.isMoving) {
          const currentClip = this.animController.getCurrentClipName();
          if (currentClip !== 'Human_Walk_Cycle') {
            this.animController.playClipByName('Human_Walk_Cycle', true);
          }
          const speedFactor = this.playerController.isRunning ? 1.6 : 1.0;
          this.animController.update(deltaSec * speedFactor);
        } else {
          const currentClip = this.animController.getCurrentClipName();
          if (currentClip !== 'BVH_Idle_Mocap') {
            this.animController.playClipByName('BVH_Idle_Mocap', true);
          }
          this.animController.update(deltaSec);
        }
      } else {
        // Custom rigged GLB (e.g. Mixamo Remy / standard-walk.glb)
        if (this.playerController.isPunching && this.playerPunchClipName) {
          this.animController.evaluateClipAtTime(this.playerPunchClipName, this.playerController.punchTime);
        } else if (!this.playerController.isGrounded && this.playerJumpClipName) {
          this.animController.evaluateClipAtTime(this.playerJumpClipName, this.playerController.jumpTime);
        } else if (this.playerController.isMoving && this.playerWalkClipName) {
          const currentClip = this.animController.getCurrentClipName();
          if (currentClip !== this.playerWalkClipName) {
            this.animController.playClipByName(this.playerWalkClipName, true);
          }
          const speedFactor = this.playerController.isRunning ? 1.5 : 1.0;
          this.animController.update(deltaSec * speedFactor);
        } else if (this.playerIdleClipName) {
          const currentClip = this.animController.getCurrentClipName();
          if (currentClip !== this.playerIdleClipName) {
            this.animController.playClipByName(this.playerIdleClipName, true);
          }
          this.animController.update(deltaSec);
        } else if (this.playerWalkClipName) {
          this.animController.evaluateClipAtTime(this.playerWalkClipName, 0);
        }
      }

      // Independent Sitting Desk Woman NPC Animation Evaluation (writes at npcJointOffset, zero alloc)
      if (this.npcHasSkinning && this.npcAnimController.joints.length > 0) {
        const bx = this.npcBasePos[0], by = this.npcBasePos[1], bz = this.npcBasePos[2];
        const npcIds = this.npcEntityIds;
        if (this.npcHitTimer > 0 && this.npcHitClipName) {
          const hitPlaybackRate = this.npcHitDuration > 3.0 ? 1.35 : 1.0;
          const prevRemaining = this.npcHitTimer;
          this.npcHitTimer = Math.max(0, this.npcHitTimer - deltaSec * hitPlaybackRate);
          const elapsed = this.npcHitDuration - prevRemaining;
          this.npcAnimController.evaluateClipAtTime(
            this.npcHitClipName,
            elapsed,
            this.entityManager.jointMatrices,
            this.npcJointOffset
          );
          if (npcIds.length > 0) {
            const impactWindow = Math.min(0.55, this.npcHitDuration);
            const flinch =
              elapsed < impactWindow
                ? Math.sin((elapsed / Math.max(0.05, impactWindow)) * Math.PI) * 0.08
                : 0;
            Mat4.fromTranslationXYZ(bx, by, bz - flinch, this.tempPropMat);
            for (let nIdx = 0; nIdx < npcIds.length; nIdx++) {
              this.entityManager.updateEntityMatrixXYZ(npcIds[nIdx], this.tempPropMat, bx, by + 0.7, bz - flinch, 2.0);
            }
          }
        } else {
          if (this.npcIdleClipName) {
            if (this.npcAnimController.getCurrentClipName() !== this.npcIdleClipName) {
              this.npcAnimController.playClipByName(this.npcIdleClipName, true);
            }
            this.npcAnimController.update(deltaSec, this.entityManager.jointMatrices, this.npcJointOffset);
          } else if (this.npcHitClipName) {
            this.npcAnimController.evaluateClipAtTime(
              this.npcHitClipName,
              0,
              this.entityManager.jointMatrices,
              this.npcJointOffset
            );
          }
          if (npcIds.length > 0) {
            Mat4.fromTranslationXYZ(bx, by, bz, this.tempPropMat);
            for (let nIdx = 0; nIdx < npcIds.length; nIdx++) {
              this.entityManager.updateEntityMatrixXYZ(npcIds[nIdx], this.tempPropMat, bx, by + 0.7, bz, 2.0);
            }
          }
        }
      }

      // Scaled & Colored Remy Citizens + Mobile Phones + Police Officers + Police Cars + CCTV Cameras (zero alloc)
      this.updateCitizensPoliceAndCCTV(deltaSec, currentTime * 0.001);

      // Animated Luna Park Rides + Live 22-Player Stadium Match & Soccer Ball Physics (zero alloc)
      this.updateLunaRidesAndStadiumMatch(deltaSec, currentTime * 0.001);

      // Update Smart Floor/Interior Culling before uploading entity flags to GPU
      this.updateSmartCulling();

      // Upload dynamic entities & joint matrices to GPU and execute culled render
      if (!this.deviceManager.isDeviceLost) {
        const device = this.deviceManager.getDevice();
        this.entityManager.uploadToGPU(device);

        const timeSec = currentTime * 0.001;
        this.renderer.render(timeSec, this.stats);
      }

      const workMs = performance.now() - workStart;
      this.currentFrameTime += (workMs - this.currentFrameTime) * 0.2;

      // Update telemetry stats (zero allocation)
      this.stats.fps = this.currentFps;
      this.stats.frameTimeMs = Math.round(this.currentFrameTime * 10) * 0.1;
      const totalEnt = this.entityManager.activeEntityCount;
      this.stats.totalInstances = totalEnt;
      const renderedCount = this.entityManager.lastCulledVisibleCount;
      this.stats.visibleInstances = renderedCount;
      this.stats.culledInstances = Math.max(0, totalEnt - renderedCount);
      this.stats.totalVertices = this.entityManager.getTotalVertices();
      this.stats.totalTriangles = this.entityManager.getTotalTriangles();
      const vIdx = this.playerController.activeVehicleIndex;
      const nIdx = this.playerController.nearbyVehicleIndex;
      if (vIdx >= 0 && vIdx < this.vehicles.length) {
        const car = this.vehicles[vIdx];
        this.stats.isDriving = true;
        this.stats.activeVehicleName = car.name;
        this.stats.vehicleSpeedKmh = Math.round(Math.abs(car.speed) * 3.6);
        this.stats.activeVehicleHealth = Math.round(car.health);
        this.stats.nearbyVehicleName = '';
        this.stats.nearbyVehicleHealth = 100;
      } else {
        this.stats.isDriving = false;
        this.stats.activeVehicleName = '';
        this.stats.vehicleSpeedKmh = 0;
        this.stats.activeVehicleHealth = 100;
        if (nIdx >= 0 && nIdx < this.vehicles.length) {
          const nearCar = this.vehicles[nIdx];
          this.stats.nearbyVehicleName = nearCar.name;
          this.stats.nearbyVehicleHealth = Math.round(nearCar.health);
        } else {
          this.stats.nearbyVehicleName = '';
          this.stats.nearbyVehicleHealth = 100;
        }
      }
      this.stats.timeOfDayHours = this.renderer.timeOfDayHours;
      this.stats.dayNightPhase = this.renderer.dayNightPhase;
      this.stats.dayNightPaused = !this.renderer.dayNightAutoCycle;
      this.stats.dayNightSpeed = this.renderer.dayNightSpeed;
      this.stats.policeAlertActive = this.policeAlertActive;
      this.stats.policeWantedLevel = this.policeWantedLevel;
      this.stats.policeDispatchCount = this.policeDispatchCount;
      this.stats.policeNearestDistMeters = this.policeNearestDistMeters;
      this.stats.policeEtaSeconds = this.policeEtaSeconds;
      this.stats.policeCallerInfo = this.policeCallerInfo;
      this.stats.policeSpotted = this.policeSpotted;
      this.stats.policeHideSecondsLeft = Math.max(0, Math.ceil(this.policeAlertTimer));
      this.stats.policeHideTotalSeconds = this.policeHideTotalSeconds;
      this.stats.cityCitizenCount = this.citizenAgents.length;
      this.stats.cctvCameraCount = this.cctvNodes.length;
      this.stats.bigCrimeActive = this.bigCrimeActive;
      this.stats.policeSirenWarningActive = this.policeSirenWarningActive;
      this.stats.policeSirenCountdown = this.policeSirenCountdown;
      this.stats.isJailed = this.isJailed;
      this.stats.jailTimeLeft = Math.max(0, Math.round(this.jailTimeLeft * 10) * 0.1);
      this.stats.jailLocationName = this.jailLocationName;
      this.stats.jailReason = this.jailReason;
      this.stats.hasWeapon = this.hasWeapon;
      this.stats.weaponAmmo = this.weaponAmmo;
      this.stats.gunShopNearby = this.gunShopNearby;
      this.stats.activePatrolCount = this.activePatrolCount;
      this.stats.custodyStage = this.custodyStage;
      this.stats.custodyDistLeft = Math.max(0, Math.round(this.custodyDistLeft));
      this.stats.offenseCount = this.offenseCount;
      this.stats.firstHooliganEligible = this.firstHooliganEligible;
      this.stats.socialWorkActive = this.socialWorkActive;
      this.stats.socialWorkCollected = this.socialWorkCollected;
      this.stats.socialWorkRequired = this.socialWorkRequired;
      this.stats.garbageNearby = this.garbageNearby;
      this.stats.trafficGridOverlay = this.renderer.trafficGridOverlay;
      this.stats.currentDistrict = this.computeDistrictName(
        this.playerController.position[0],
        this.playerController.position[2]
      );
      this.stats.stadiumScoreHome = this.stadiumSoccerBall.homeScore;
      this.stats.stadiumScoreAway = this.stadiumSoccerBall.awayScore;
    } catch (err) {
      console.warn('Loop frame error:', err);
    }

    if (this.isRunning && !this.isDeviceLost) {
      this.animationFrameId = requestAnimationFrame(this.loop);
    }
  };

  uploadGeometries(geometries: ParsedGLBPrimitive[]): void {
    let totalVerts = 0;
    let totalIndices = 0;
    const stride = 22;

    for (const g of geometries) {
      totalVerts += Math.floor(g.positions.length / 3);
      totalIndices += g.indices.length;
    }

    const combinedVerts = new Float32Array(totalVerts * stride);
    const combinedIndices = new Uint32Array(totalIndices);

    let vOffsetFloats = 0;
    let iOffset = 0;

    for (const g of geometries) {
      const interleaved = GLBLoader.interleavePrimitive(g);
      combinedVerts.set(interleaved, vOffsetFloats);
      vOffsetFloats += interleaved.length;

      combinedIndices.set(g.indices, iOffset);
      iOffset += g.indices.length;
    }

    this.renderer.uploadGeometry(combinedVerts, combinedIndices);
  }

  private async tryFetchGLB(url: string, allowCache = true): Promise<ArrayBuffer | null> {
    const isRemote = /^https?:\/\//i.test(url);
    const controller = isRemote && typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 3500) : null;
    try {
      const res = await fetch(url, {
        cache: allowCache ? 'default' : 'no-store',
        signal: controller ? controller.signal : undefined,
      });
      if (!res.ok) return null;
      const buf = await res.arrayBuffer();
      if (buf.byteLength < 12) return null;
      const dv = new DataView(buf);
      // Verify binary GLB magic header ('glTF' = 0x46546c67) to ignore Vite SPA HTML fallbacks
      if (dv.getUint32(0, true) !== 0x46546c67) return null;
      return buf;
    } catch {
      return null;
    } finally {
      if (timer !== null) clearTimeout(timer);
    }
  }

  private async tryFetchGLBWithTimeout(url: string, timeoutMs = 4000): Promise<ArrayBuffer | null> {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
    try {
      const res = await fetch(url, {
        cache: 'default',
        signal: controller ? controller.signal : undefined,
      });
      if (!res.ok) return null;
      const buf = await res.arrayBuffer();
      if (buf.byteLength < 12) return null;
      const dv = new DataView(buf);
      if (dv.getUint32(0, true) !== 0x46546c67) return null;
      return buf;
    } catch {
      return null;
    } finally {
      if (timer !== null) clearTimeout(timer);
    }
  }

  public setTimeOfDay(hours: number): void {
    this.renderer.dayNightEnabled = true;
    this.renderer.timeOfDayHours = ((hours % 24) + 24) % 24;
    this.renderer.updateDayNightCycle(0);
    this.stats.timeOfDayHours = this.renderer.timeOfDayHours;
    this.stats.dayNightPhase = this.renderer.dayNightPhase;
  }

  public toggleDayNightPause(): boolean {
    this.renderer.dayNightAutoCycle = !this.renderer.dayNightAutoCycle;
    if (this.renderer.dayNightAutoCycle) {
      this.renderer.dayNightEnabled = true;
      this.renderer.updateDayNightCycle(0);
    }
    this.stats.dayNightPaused = !this.renderer.dayNightAutoCycle;
    return this.renderer.dayNightAutoCycle;
  }

  public setDayNightSpeed(speed: number): void {
    this.renderer.dayNightSpeed = Math.max(0.1, Math.min(60, speed));
    this.stats.dayNightSpeed = this.renderer.dayNightSpeed;
  }

  public toggleTrafficGridOverlay(): boolean {
    this.renderer.trafficGridOverlay = !this.renderer.trafficGridOverlay;
    this.stats.trafficGridOverlay = this.renderer.trafficGridOverlay;
    return this.renderer.trafficGridOverlay;
  }

  /**
   * Appends used texture images from a parsed GLB into the shared GPU diffuse atlas
   * and rebuilds the atlas texture without clobbering previously loaded models.
   * Returns a map from local textureImageIndex -> global sharedAtlasImages index.
   */
  private registerTexturesInSharedAtlas(
    textures: GLBTextureImage[],
    primitives: ParsedGLBPrimitive[]
  ): Map<number, number> {
    const localToGlobal = new Map<number, number>();
    if (textures.length === 0) return localToGlobal;

    const usedLocalIndices = new Set<number>();
    for (const p of primitives) {
      if (p.textureImageIndex !== undefined && p.textureImageIndex !== null) {
        usedLocalIndices.add(p.textureImageIndex);
      }
    }
    if (usedLocalIndices.size === 0) return localToGlobal;

    // Keep mobile VRAM light by capping combined atlas tiles at 16 (mobile) / 25 (desktop)
    const maxTiles = isMobileBrowser() ? 16 : 25;
    for (const tex of textures) {
      if (!usedLocalIndices.has(tex.index)) continue;
      if (this.sharedAtlasImages.length >= maxTiles) break;
      const globalIdx = this.sharedAtlasImages.length;
      this.sharedAtlasImages.push({
        index: globalIdx,
        bytes: tex.bytes,
        mimeType: tex.mimeType,
      });
      localToGlobal.set(tex.index, globalIdx);
    }
    return localToGlobal;
  }

  private async rebuildSharedDiffuseAtlas(): Promise<void> {
    if (this.sharedAtlasImages.length === 0 || typeof document === 'undefined') {
      this.renderer.clearDiffuseAtlas();
      return;
    }

    const cols = Math.ceil(Math.sqrt(this.sharedAtlasImages.length));
    const tileSize = isMobileBrowser() ? (cols <= 2 ? 256 : 192) : (cols <= 4 ? 512 : 256);

    const decoded: { globalIdx: number; bitmap: ImageBitmap }[] = [];
    for (const tex of this.sharedAtlasImages) {
      try {
        const copy = new Uint8Array(tex.bytes);
        const blob = new Blob([copy], { type: tex.mimeType || 'image/png' });
        let bitmap: ImageBitmap;
        try {
          // Decode directly at target tile size so 4K PNGs never exhaust mobile memory
          bitmap = await createImageBitmap(blob, {
            resizeWidth: tileSize,
            resizeHeight: tileSize,
            resizeQuality: 'medium',
          });
        } catch {
          bitmap = await createImageBitmap(blob);
        }
        decoded.push({ globalIdx: tex.index, bitmap });
      } catch (err) {
        console.warn('[GLB Texture Decode] Skipping image', tex.index, err);
      }
    }

    if (decoded.length === 0) {
      this.renderer.clearDiffuseAtlas();
      for (const ref of this.sharedAtlasMatRefs) {
        const mat = this.entityManager.getMaterial(ref.matId);
        if (mat) {
          mat.flags = (mat.flags ?? 0) & ~2;
          this.entityManager.updateMaterial(ref.matId, mat);
        }
      }
      return;
    }

    const atlasSize = cols * tileSize;

    const canvas = document.createElement('canvas');
    canvas.width = atlasSize;
    canvas.height = atlasSize;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      for (const d of decoded) d.bitmap.close();
      return;
    }

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, atlasSize, atlasSize);

    const newRects: ([number, number, number] | undefined)[] = new Array(this.sharedAtlasImages.length);
    for (let i = 0; i < decoded.length; i++) {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const x = col * tileSize;
      const y = row * tileSize;
      ctx.drawImage(decoded[i].bitmap, x, y, tileSize, tileSize);
      decoded[i].bitmap.close();

      newRects[decoded[i].globalIdx] = [
        (x + 0.5) / atlasSize,
        (y + 0.5) / atlasSize,
        (tileSize - 1.0) / atlasSize,
      ];
    }

    const imgData = ctx.getImageData(0, 0, atlasSize, atlasSize);
    this.renderer.setDiffuseAtlas(new Uint8Array(imgData.data.buffer), atlasSize, atlasSize);

    // Refresh existing material atlas UVs whenever the shared atlas grows, or fall back to baseColor if tile decode failed
    for (const ref of this.sharedAtlasMatRefs) {
      const mat = this.entityManager.getMaterial(ref.matId);
      const rect = newRects[ref.globalTexIdx];
      if (mat && rect) {
        mat.atlasRect = rect;
        mat.flags = 2;
        this.entityManager.updateMaterial(ref.matId, mat);
      } else if (mat) {
        mat.flags = (mat.flags ?? 0) & ~2;
        this.entityManager.updateMaterial(ref.matId, mat);
      }
    }
  }

  private registerTexturedPrimitivesMaterials(
    primitives: ParsedGLBPrimitive[],
    localToGlobalTex: Map<number, number>,
    defaultMatId: number
  ): number[] {
    return primitives.map((prim) => {
      if (!prim.material && (prim.textureImageIndex === undefined || prim.textureImageIndex === null)) {
        return defaultMatId;
      }
      const m = prim.material || {
        baseColor: [0.85, 0.85, 0.88, 1.0] as [number, number, number, number],
        emissiveColor: [0, 0, 0, 0] as [number, number, number, number],
        roughness: 0.55,
        metallic: 0.1,
        ao: 1.0,
        alphaCutoff: 0.5,
      };
      const globalTexIdx =
        prim.textureImageIndex !== undefined && prim.textureImageIndex !== null
          ? localToGlobalTex.get(prim.textureImageIndex)
          : undefined;
      const matId = this.entityManager.registerMaterial({
        ...m,
        flags: globalTexIdx !== undefined ? 2 : 0,
      });
      if (globalTexIdx !== undefined) {
        this.sharedAtlasMatRefs.push({ matId, globalTexIdx });
      }
      return matId;
    });
  }

  private async resolveAnarchyPlayer(): Promise<{
    primitives: ParsedGLBPrimitive[];
    joints: import('./core/Types').SkeletonJoint[];
    clips: import('./core/Types').AnimationClip[];
    textures: GLBTextureImage[];
    isCustomRig: boolean;
    sourceLabel: string;
  }> {
    if (this.preferCubicPlayer) {
      const cubic = ProceduralModels.createCubicCustomCharacter();
      return {
        primitives: cubic.primitives,
        joints: cubic.joints,
        clips: cubic.allClips,
        textures: [],
        isCustomRig: false,
        sourceLabel: 'Cubic Hero (Custom)',
      };
    }

    // 1. Check in-memory uploaded GLB first
    let glbBuffer: ArrayBuffer | null = this.customPlayerGLB?.buffer ?? null;
    let glbName = this.customPlayerGLB?.name ?? '';

    // 2. Check server-persisted GLB uploads (/api/assets, ignoring NPC worker-woman uploads)
    if (!glbBuffer) {
      try {
        const res = await fetch('/api/assets', { cache: 'no-store' });
        if (res.ok) {
          const assets: { name: string; url: string }[] = await res.json();
          const glbAssets = assets.filter(
            (a) => /\.glb$/i.test(a.name) && !/worker[-_]?woman|^npc_/i.test(a.name)
          );
          if (glbAssets.length > 0) {
            const preferred = glbAssets[0];
            glbBuffer = await this.tryFetchGLB(preferred.url);
            if (glbBuffer) glbName = preferred.name;
          }
        }
      } catch {
        // Server asset lookup optional
      }
    }

    // 3. Check Vite-discovered workspace assets & standard paths (excluding worker-woman NPC files)
    if (!glbBuffer) {
      const globUrls = Object.values(
        import.meta.glob('/src/assets/**/*.glb', { query: '?url', eager: true, import: 'default' })
      ) as string[];

      const filteredGlobs = globUrls.filter((u) => !/worker[-_]?woman|\/npc\//i.test(u));
      const candidatePaths = [
        ...filteredGlobs.sort((a, b) => (/remy/i.test(a) ? -1 : /remy/i.test(b) ? 1 : 0)),
        '/src/assets/animations/character-remy/remy.glb',
        '/src/assets/animations/character-remy/Remy.glb',
        '/src/assets/animations/character-remy/standard-walk.glb',
        '/assets/animations/character-remy/remy.glb',
        '/assets/animations/character-remy/standard-walk.glb',
        '/assets/remy.glb',
        '/assets/standard-walk.glb',
        '/remy.glb',
        '/standard-walk.glb',
      ];
      for (const candidate of candidatePaths) {
        if (!candidate) continue;
        const buf = await this.tryFetchGLB(candidate);
        if (buf) {
          glbBuffer = buf;
          glbName = candidate.split('/').pop()?.split('?')[0] || 'player.glb';
          break;
        }
      }
    }

    if (glbBuffer) {
      try {
        const parsed = GLBLoader.parse(glbBuffer, { normalizeToHeight: 1.75 });
        if (parsed.primitives.length > 0) {
          let finalClips = [...parsed.clips];
          if (parsed.hasSkinning && MixamoAnimations.isMixamoSkeleton(parsed.joints)) {
            const generated = MixamoAnimations.generateStandardClips(parsed.joints);
            if (finalClips.length === 0) {
              finalClips = generated;
            } else {
              const hasWalk = finalClips.some((c) => /walk|run|move/i.test(c.name));
              const hasIdle = finalClips.some((c) => /idle|stand|breath/i.test(c.name));
              const hasJump = finalClips.some((c) => /jump|air/i.test(c.name));
              const hasPunch = finalClips.some((c) => /punch|jab|hit|attack/i.test(c.name));
              for (const g of generated) {
                if (!hasWalk && g.name === 'Mixamo_Walk_Cycle') finalClips.push(g);
                if (!hasIdle && g.name === 'Mixamo_Idle_Cycle') finalClips.push(g);
                if (!hasJump && g.name === 'Mixamo_Jump_Cycle') finalClips.push(g);
                if (!hasPunch && g.name === 'Mixamo_Punch_Cycle') finalClips.push(g);
              }
            }
          }

          return {
            primitives: parsed.primitives,
            joints: parsed.joints,
            clips: finalClips,
            textures: parsed.textures,
            isCustomRig: parsed.hasSkinning && parsed.joints.length > 0,
            sourceLabel: `GLB: ${glbName}`,
          };
        }
      } catch (err) {
        console.warn('[Player GLB Parse Error] Falling back:', err);
      }
    }

    // 4. Optional FBX workspace check (verifies binary/non-HTML before passing to Three FBXLoader)
    try {
      const fbxPath = '/src/assets/animations/character-remy/standard-walk.fbx';
      const fbxHead = await fetch(fbxPath, { cache: 'no-store' });
      const contentType = fbxHead.headers.get('content-type') || '';
      if (fbxHead.ok && !contentType.includes('text/html')) {
        const fbxResult = await FBXLoader.load(fbxPath);
        if (fbxResult.primitives.length > 0) {
          const sanitizedPrims = fbxResult.primitives.map((p) => ({
            ...p,
            joints: undefined,
            weights: undefined,
          }));
          return {
            primitives: sanitizedPrims,
            joints: [],
            clips: [],
            textures: [],
            isCustomRig: false,
            sourceLabel: 'FBX Mesh (Static)',
          };
        }
      }
    } catch {
      // Fall through cleanly to procedural humanoid
    }

    // 5. Default procedural humanoid fallback
    const proc = ProceduralModels.createSimpleHumanoidPlayer();
    return {
      primitives: [proc.primitive],
      joints: proc.joints,
      clips: proc.allClips,
      textures: [],
      isCustomRig: false,
      sourceLabel: 'Procedural Humanoid',
    };
  }

  /**
   * Resolves the Sitting Desk Woman NPC from:
   * 1. Uploaded customNpcGLB,
   * 2. Server-persisted /api/assets matching worker-woman or npc_,
   * 3. Workspace src/assets/animations/worker-woman-1/worker-woman-1.glb,
   * 4. Procedural articulated Sitting Office Worker fallback.
   */
  private async resolveOfficeWorkerNPC(): Promise<{
    primitives: ParsedGLBPrimitive[];
    joints: import('./core/Types').SkeletonJoint[];
    clips: import('./core/Types').AnimationClip[];
    textures: GLBTextureImage[];
    hasSkinning: boolean;
    sourceLabel: string;
  }> {
    let glbBuffer: ArrayBuffer | null = this.customNpcGLB?.buffer ?? null;
    let glbName = this.customNpcGLB?.name ?? '';

    if (!glbBuffer) {
      try {
        const res = await fetch('/api/assets', { cache: 'no-store' });
        if (res.ok) {
          const assets: { name: string; url: string }[] = await res.json();
          const npcAssets = assets.filter((a) => /\.glb$/i.test(a.name) && /worker[-_]?woman|^npc_/i.test(a.name));
          if (npcAssets.length > 0) {
            glbBuffer = await this.tryFetchGLB(npcAssets[0].url);
            if (glbBuffer) glbName = npcAssets[0].name;
          }
        }
      } catch {
        // optional
      }
    }

    if (!glbBuffer) {
      const globUrls = Object.values(
        import.meta.glob('/src/assets/**/*.glb', { query: '?url', eager: true, import: 'default' })
      ) as string[];
      const workerGlobs = globUrls.filter((u) => /worker[-_]?woman/i.test(u));
      const candidatePaths = [
        ...workerGlobs,
        '/src/assets/animations/worker-woman-1/worker-woman-1.glb',
        '/assets/animations/worker-woman-1/worker-woman-1.glb',
        '/assets/worker-woman-1.glb',
        '/worker-woman-1.glb',
        'https://raw.githubusercontent.com/zlatnaspirala/destroyer/main/src/assets/animations/worker-woman-1/worker-woman-1.glb',
      ];
      for (const candidate of candidatePaths) {
        if (!candidate) continue;
        const buf = /^https?:\/\//i.test(candidate)
          ? await this.tryFetchGLBWithTimeout(candidate, 3500)
          : await this.tryFetchGLB(candidate, true);
        if (buf) {
          glbBuffer = buf;
          glbName = candidate.split('/').pop()?.split('?')[0] || 'worker-woman-1.glb';
          break;
        }
      }
    }

    if (glbBuffer) {
      try {
        const parsed = GLBLoader.parse(glbBuffer, { normalizeToHeight: 1.30 });
        if (parsed.primitives.length > 0) {
          let finalClips = [...parsed.clips];
          if (parsed.hasSkinning && MixamoAnimations.isMixamoSkeleton(parsed.joints) && finalClips.length === 0) {
            finalClips = MixamoAnimations.generateSeatedClips(parsed.joints);
          }
          return {
            primitives: parsed.primitives,
            joints: parsed.joints,
            clips: finalClips,
            textures: parsed.textures,
            hasSkinning: parsed.hasSkinning && parsed.joints.length > 0,
            sourceLabel: `GLB: ${glbName}`,
          };
        }
      } catch (err) {
        console.warn('[NPC GLB Parse Error] Falling back to procedural sitting worker:', err);
      }
    }

    const proc = ProceduralModels.createSittingOfficeWorker();
    return {
      primitives: proc.primitives,
      joints: proc.joints,
      clips: proc.clips,
      textures: [],
      hasSkinning: true,
      sourceLabel: 'Procedural Sitting Worker',
    };
  }

  public triggerNpcPunchReaction(npcId: string, dirX?: number, dirZ?: number): void {
    if (npcId === 'office_worker_woman') {
      this.npcHitTimer = Math.max(0.45, this.npcHitDuration);
      this.onCrimeReported(this.npcBasePos[0], this.npcBasePos[1], this.npcBasePos[2], 'Desk Worker (911 Phone)');
      return;
    }

    const pPos = this.playerController.position;
    for (let i = 0; i < this.citizenAgents.length; i++) {
      const c = this.citizenAgents[i];
      if (c.id === npcId) {
        let fx = dirX ?? c.x - pPos[0];
        let fz = dirZ ?? c.z - pPos[2];
        const fLen = Math.hypot(fx, fz) || 1;
        fx /= fLen;
        fz /= fLen;
        if (c.trait === 'FIGHTER') {
          c.aggroTimer = Math.max(c.aggroTimer, 16.0);
        } else {
          c.fleeTimer = Math.max(c.fleeTimer, 10.0);
          c.phoneCallTimer = 0;
        }
        this.launchCitizenRagdoll(
          i,
          fx * 8.2,
          4.4,
          fz * 8.2,
          (i % 2 === 0 ? 1 : -1) * 3.8,
          c.trait === 'FIGHTER' ? 2.4 : 4.2,
          `${c.name} (${c.trait === 'FIGHTER' ? 'Brawl 911' : c.trait === 'FLEE' ? 'Panic 911' : 'Mobile 911'})`,
          false
        );
        return;
      }
    }

    for (let i = 0; i < this.policeOfficers.length; i++) {
      const off = this.policeOfficers[i];
      if (off.id === npcId) {
        off.stumbleTimer = 0.55;
        this.onCrimeReported(off.x, off.y, off.z, `${off.name} (Officer Assaulted!)`);
        return;
      }
    }

    for (let i = 0; i < this.stadiumPlayers.length; i++) {
      const sp = this.stadiumPlayers[i];
      if (sp.id === npcId) {
        let fx = dirX ?? sp.x - pPos[0];
        let fz = dirZ ?? sp.z - pPos[2];
        const fLen = Math.hypot(fx, fz) || 1;
        fx /= fLen;
        fz /= fLen;
        this.launchStadiumPlayerRagdoll(i, fx * 9.0, 4.2, fz * 9.0, (i % 2 === 0 ? 1 : -1) * 4.0, 1.25);
        return;
      }
    }
  }

  private launchCitizenRagdoll(
    idx: number,
    vx: number,
    vy: number,
    vz: number,
    spinBias: number,
    duration: number,
    reportReason?: string,
    fromVehicle = false
  ): void {
    const c = this.citizenAgents[idx];
    if (!c) return;
    if (!c.ragdollActive) {
      c.ragdollComX = c.x;
      c.ragdollComY = 0.88 * c.scaleY;
      c.ragdollComZ = c.z;
      c.ragdollPitch = 0;
      c.ragdollRoll = 0;
      c.ragdollAge = 0;
    }
    c.ragdollActive = true;
    c.ragdollTimer = Math.max(c.ragdollTimer, duration);
    c.ragdollHitCooldown = 0.28;
    c.stumbleTimer = 0;
    c.animPauseTimer = 0;
    c.pushVelX = 0;
    c.pushVelZ = 0;
    c.ragdollVx = Math.max(-30, Math.min(30, vx));
    c.ragdollVy = Math.max(-4, Math.min(13.5, vy));
    c.ragdollVz = Math.max(-30, Math.min(30, vz));

    const speedH = Math.hypot(vx, vz);
    const hitDirYaw = speedH > 0.25 ? Math.atan2(vx, vz) : c.rotY;
    c.rotY = hitDirYaw;
    c.ragdollAngVelX = -(4.8 + speedH * 0.42);
    c.ragdollAngVelY = (idx % 2 === 0 ? 1 : -1) * (2.6 + Math.min(5.0, speedH * 0.28));
    c.ragdollAngVelZ = spinBias;

    if (c.ragdollJointOffset >= 0 && !c.usingRagdollTrack) {
      c.usingRagdollTrack = true;
      for (let p = 0; p < c.entityIds.length; p++) {
        this.entityManager.setEntityAnimOffset(c.entityIds[p], c.ragdollJointOffset);
      }
    }
    if (c.phoneEntityId >= 0) {
      this.entityManager.setEntityVisible(c.phoneEntityId, false);
    }
    if (c.propEntityId >= 0) {
      this.entityManager.setEntityVisible(c.propEntityId, false);
    }

    if (fromVehicle) {
      c.aggroTimer = 0;
      c.phoneCallTimer = 0;
      c.fleeTimer = Math.max(c.fleeTimer, 11.0);
    }

    if (reportReason) {
      if (fromVehicle) {
        c.fleeTimer = Math.max(c.fleeTimer, 11.5);
      } else if (c.trait === 'FIGHTER') {
        c.aggroTimer = Math.max(c.aggroTimer, 14.0);
      } else {
        c.fleeTimer = Math.max(c.fleeTimer, 10.0);
        c.phoneCallTimer = 0;
      }
      this.onCrimeReported(c.ragdollComX, 0, c.ragdollComZ, reportReason);
      this.alertBystanderPhones(c.ragdollComX, c.ragdollComZ, c.id, fromVehicle, fromVehicle ? 38.0 : 26.0);
    } else if (fromVehicle) {
      this.alertBystanderPhones(c.ragdollComX, c.ragdollComZ, c.id, true, 34.0);
    }
  }

  private launchOfficerRagdoll(
    idx: number,
    vx: number,
    vy: number,
    vz: number,
    spinBias: number,
    duration: number
  ): void {
    const off = this.policeOfficers[idx];
    if (!off || !off.activeInScene) return;
    if (!off.ragdollActive) {
      off.ragdollComX = off.x;
      off.ragdollComY = Math.max(0, off.y) + 0.88 * off.scaleY;
      off.ragdollComZ = off.z;
      off.ragdollPitch = 0;
      off.ragdollRoll = 0;
      off.ragdollAge = 0;
    }
    off.ragdollActive = true;
    off.ragdollTimer = Math.max(off.ragdollTimer, duration);
    off.ragdollHitCooldown = 0.30;
    off.stumbleTimer = 0;
    off.firstPunchLanded = false;
    off.cuffWindupTimer = 0;
    off.ragdollVx = Math.max(-30, Math.min(30, vx));
    off.ragdollVy = Math.max(-4, Math.min(13.5, vy));
    off.ragdollVz = Math.max(-30, Math.min(30, vz));

    const speedH = Math.hypot(vx, vz);
    if (speedH > 0.25) off.rotY = Math.atan2(vx, vz);
    off.ragdollAngVelX = -(4.8 + speedH * 0.42);
    off.ragdollAngVelY = (idx % 2 === 0 ? 1 : -1) * (2.6 + Math.min(5.0, speedH * 0.28));
    off.ragdollAngVelZ = spinBias;

    if (off.ragdollJointOffset >= 0 && !off.usingRagdollTrack) {
      off.usingRagdollTrack = true;
      for (let p = 0; p < off.entityIds.length; p++) {
        this.entityManager.setEntityAnimOffset(off.entityIds[p], off.ragdollJointOffset);
      }
    }
  }

  private stepAndRenderRagdoll(
    dt: number,
    rag: {
      entityIds: number[];
      rigType?: 'remy' | 'cubic';
      rotY: number;
      scaleXZ: number;
      scaleY: number;
      ragdollJointOffset: number;
      ragdollTimer: number;
      ragdollAge: number;
      ragdollComX: number;
      ragdollComY: number;
      ragdollComZ: number;
      ragdollVx: number;
      ragdollVy: number;
      ragdollVz: number;
      ragdollPitch: number;
      ragdollRoll: number;
      ragdollAngVelX: number;
      ragdollAngVelY: number;
      ragdollAngVelZ: number;
    },
    phaseOffset: number
  ): void {
    rag.ragdollAge += dt;
    rag.ragdollTimer = Math.max(0, rag.ragdollTimer - dt);
    rag.ragdollVy -= 23.0 * dt;

    // Orient-aware ground clearance so COM sits cleanly at ~0.20m when horizontal and ~0.88m when upright
    const cosP = Math.cos(rag.ragdollPitch);
    const cosR = Math.cos(rag.ragdollRoll);
    const clearanceY = 0.20 * rag.scaleXZ + 0.68 * rag.scaleY * Math.abs(cosP * cosR);

    const prevComX = rag.ragdollComX;
    const prevComY = rag.ragdollComY;
    const prevComZ = rag.ragdollComZ;
    const dispX = rag.ragdollVx * dt;
    const dispY = rag.ragdollVy * dt;
    const dispZ = rag.ragdollVz * dt;

    this.scratchAgentPos[0] = prevComX;
    this.scratchAgentPos[1] = Math.max(0, prevComY - clearanceY);
    this.scratchAgentPos[2] = prevComZ;
    this.scratchAgentDisp[0] = dispX;
    this.scratchAgentDisp[1] = dispY;
    this.scratchAgentDisp[2] = dispZ;

    const res = this.physics.updateCharacterPhysics(this.scratchAgentPos, this.scratchAgentDisp, 0.36, 0.55);
    rag.ragdollComX = Math.max(-260, Math.min(420, res.newPos[0]));
    rag.ragdollComZ = Math.max(-268, Math.min(275, res.newPos[2]));
    const minComY = res.newPos[1] + clearanceY;

    // Detect building/car side wall slam -> elastic bounce & tumble kick
    const blockErrX = Math.abs(rag.ragdollComX - (prevComX + dispX));
    const blockErrZ = Math.abs(rag.ragdollComZ - (prevComZ + dispZ));
    if (blockErrX > 0.025 && Math.abs(rag.ragdollVx) > 1.2) {
      rag.ragdollVx = -rag.ragdollVx * 0.42;
      rag.ragdollAngVelY *= -0.7;
    }
    if (blockErrZ > 0.025 && Math.abs(rag.ragdollVz) > 1.2) {
      rag.ragdollVz = -rag.ragdollVz * 0.42;
      rag.ragdollAngVelX *= -0.65;
    }

    const nextComY = prevComY + dispY;
    const airborne = nextComY > minComY + 0.06;
    if (!airborne && rag.ragdollVy <= 0) {
      rag.ragdollComY = minComY;
      if (Math.abs(rag.ragdollVy) > 3.2) {
        // Elastic pavement bounce
        rag.ragdollVy = -rag.ragdollVy * 0.30;
        rag.ragdollVx *= 0.72;
        rag.ragdollVz *= 0.72;
        rag.ragdollAngVelX *= 0.55;
        rag.ragdollAngVelY *= 0.45;
        rag.ragdollAngVelZ *= 0.55;
      } else {
        // Sliding & settling limp onto nearest flat posture (+/- PI/2)
        rag.ragdollVy = 0;
        const slideDamp = Math.max(0, 1.0 - dt * 6.8);
        rag.ragdollVx *= slideDamp;
        rag.ragdollVz *= slideDamp;
        if (Math.hypot(rag.ragdollVx, rag.ragdollVz) < 0.12) {
          rag.ragdollVx = 0;
          rag.ragdollVz = 0;
        }
        const angDamp = Math.max(0, 1.0 - dt * 8.5);
        rag.ragdollAngVelX *= angDamp;
        rag.ragdollAngVelY *= angDamp;
        rag.ragdollAngVelZ *= angDamp;

        const targetPitch = rag.ragdollPitch >= 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
        rag.ragdollPitch += (targetPitch - rag.ragdollPitch) * Math.min(1.0, dt * 8.0);
        rag.ragdollRoll *= Math.max(0, 1.0 - dt * 8.0);
      }
    } else {
      rag.ragdollComY = Math.max(minComY, nextComY);
    }

    // Integrate tumble angles
    rag.ragdollPitch += rag.ragdollAngVelX * dt;
    rag.rotY += rag.ragdollAngVelY * dt;
    rag.ragdollRoll += rag.ragdollAngVelZ * dt;
    // Wrap pitch cleanly within [-PI, PI]
    while (rag.ragdollPitch > Math.PI) rag.ragdollPitch -= Math.PI * 2;
    while (rag.ragdollPitch < -Math.PI) rag.ragdollPitch += Math.PI * 2;

    // Evaluate articulated airborne flail vs sprawled ground limbs on per-human joint slice (zero alloc)
    if (rag.ragdollJointOffset >= 0) {
      if (rag.rigType === 'cubic' && this.cubicHasSkinning && this.cubicAnimController.joints.length > 0) {
        const clipName =
          airborne || Math.hypot(rag.ragdollVx, rag.ragdollVz) > 3.8
            ? 'Mixamo_Ragdoll_Airborne'
            : 'Mixamo_Ragdoll_Ground';
        this.cubicAnimController.evaluateClipAtTime(
          clipName,
          rag.ragdollAge + phaseOffset,
          this.entityManager.jointMatrices,
          rag.ragdollJointOffset,
          true
        );
      } else if (this.citizenHasSkinning && this.citizenAnimController.joints.length > 0) {
        const clipName =
          (airborne || Math.hypot(rag.ragdollVx, rag.ragdollVz) > 3.8) && this.citizenRagdollAirClipName
            ? this.citizenRagdollAirClipName
            : this.citizenRagdollGroundClipName || this.citizenRagdollAirClipName;
        if (clipName) {
          this.citizenAnimController.evaluateClipAtTime(
            clipName,
            rag.ragdollAge + phaseOffset,
            this.entityManager.jointMatrices,
            rag.ragdollJointOffset,
            true
          );
        }
      }
    }

    // Compute world quaternion Q = qY(rotY) * qX(pitch) * qZ(roll) and pivot around Center of Mass!
    const cy = Math.cos(rag.rotY * 0.5), sy = Math.sin(rag.rotY * 0.5);
    const cx = Math.cos(rag.ragdollPitch * 0.5), sx = Math.sin(rag.ragdollPitch * 0.5);
    const cz = Math.cos(rag.ragdollRoll * 0.5), sz = Math.sin(rag.ragdollRoll * 0.5);
    const qw = cy * cx * cz + sy * sx * sz;
    const qx = cy * sx * cz + sy * cx * sz;
    const qy = sy * cx * cz - cy * sx * sz;
    const qz = cy * cx * sz - sy * sx * cz;

    const localComY = 0.88 * rag.scaleY;
    const offX = (-2 * qw * qz + 2 * qy * qx) * localComY;
    const offY = (1 - 2 * qz * qz - 2 * qx * qx) * localComY;
    const offZ = (2 * qw * qx + 2 * qy * qz) * localComY;

    const originX = rag.ragdollComX - offX;
    const originY = rag.ragdollComY - offY;
    const originZ = rag.ragdollComZ - offZ;

    Mat4.fromTRSValues(
      originX, originY, originZ,
      qx, qy, qz, qw,
      rag.scaleXZ, rag.scaleY, rag.scaleXZ,
      this.tempCitizenMat
    );
    for (let p = 0; p < rag.entityIds.length; p++) {
      this.entityManager.updateEntityMatrixXYZ(
        rag.entityIds[p],
        this.tempCitizenMat,
        rag.ragdollComX,
        rag.ragdollComY,
        rag.ragdollComZ,
        2.1
      );
    }
  }

  public onPlayerPunchWitnessCheck(pos: [number, number, number], alreadyHitNpc: boolean): void {
    if (!alreadyHitNpc) return;
    // Nearby street citizens within radius witness the violence against a person and run away (or close fighters square up)
    let witnessTriggered = alreadyHitNpc;
    for (let i = 0; i < this.citizenAgents.length; i++) {
      const c = this.citizenAgents[i];
      const cx = c.ragdollActive ? c.ragdollComX : c.x;
      const cz = c.ragdollActive ? c.ragdollComZ : c.z;
      const d = Math.hypot(cx - pos[0], cz - pos[2]);
      if (d <= 26.0 && this.physics.hasLineOfSight(cx, 1.48, cz, pos[0], pos[1] + 1.4, pos[2])) {
        if (c.trait === 'FIGHTER' && d <= 9.5 && !this.hasWeapon) {
          c.aggroTimer = Math.max(c.aggroTimer, 13.0);
        } else {
          c.aggroTimer = 0;
          c.phoneCallTimer = 0;
          c.fleeTimer = Math.max(c.fleeTimer, 8.5);
        }
        if (!witnessTriggered && c.trait === 'CALLER') {
          witnessTriggered = true;
          this.onCrimeReported(pos[0], pos[1], pos[2], `${c.name} (Witness 911)`);
        }
      }
    }

    // Check if any City 0 CCTV surveillance camera has unobstructed line-of-sight covering the punch location
    for (let i = 0; i < this.cctvNodes.length; i++) {
      const cam = this.cctvNodes[i];
      const d = Math.hypot(cam.x - pos[0], cam.z - pos[2]);
      if (
        d <= DestroyerEngine.CCTV_SIGHT_RADIUS &&
        cam.alertCooldown <= 0 &&
        this.physics.hasLineOfSight(cam.x, cam.y - 0.15, cam.z, pos[0], pos[1] + 1.4, pos[2])
      ) {
        cam.alertCooldown = 8.0;
        this.onCrimeReported(pos[0], pos[1], pos[2], `${cam.name} (City CCTV)`);
        break;
      }
    }
  }

  private alertBystanderPhones(
    cx: number,
    cz: number,
    excludeId: string,
    severeThreat = false,
    radius = 26.0
  ): void {
    for (let i = 0; i < this.citizenAgents.length; i++) {
      const c = this.citizenAgents[i];
      if (c.id === excludeId) continue;
      const px = c.ragdollActive ? c.ragdollComX : c.x;
      const pz = c.ragdollActive ? c.ragdollComZ : c.z;
      const d = Math.hypot(px - cx, pz - cz);
      if (d <= radius) {
        if (!severeThreat && c.trait === 'FIGHTER' && d <= 9.5 && !this.hasWeapon) {
          c.aggroTimer = Math.max(c.aggroTimer, 12.0);
        } else {
          c.aggroTimer = 0;
          c.phoneCallTimer = 0;
          c.fleeTimer = Math.max(c.fleeTimer, severeThreat ? 9.5 : 8.5);
        }
      }
    }
  }

  private ensureAudioContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.audioCtx) {
      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (Ctor) {
        try {
          this.audioCtx = new Ctor();
        } catch {
          return null;
        }
      }
    }
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      this.audioCtx.resume().catch(() => {});
    }
    return this.audioCtx;
  }

  private playPoliceSirenBeep(): void {
    if (this.sirenAudioCooldown > 0) return;
    this.sirenAudioCooldown = 0.65;
    const ctx = this.ensureAudioContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(660, now);
      osc.frequency.setValueAtTime(920, now + 0.16);
      osc.frequency.setValueAtTime(660, now + 0.32);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.06, now + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.50);
    } catch {
      // Ignore audio errors
    }
  }

  private playGunshotSound(): void {
    const ctx = this.ensureAudioContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(360, now);
      osc.frequency.exponentialRampToValueAtTime(48, now + 0.14);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.17);
    } catch {
      // Ignore audio errors
    }
  }

  private async createBillboardCanvasTexture(isWanted: boolean): Promise<Uint8Array | null> {
    if (typeof document === 'undefined') return null;
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 512;
      canvas.height = 512;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;

      if (!isWanted) {
        const grad = ctx.createLinearGradient(0, 0, 512, 512);
        grad.addColorStop(0, '#09111f');
        grad.addColorStop(1, '#172554');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 512, 512);

        ctx.strokeStyle = '#22d3ee';
        ctx.lineWidth = 14;
        ctx.strokeRect(18, 18, 476, 476);

        ctx.fillStyle = '#0ea5e9';
        ctx.fillRect(42, 48, 428, 72);
        ctx.fillStyle = '#082f49';
        ctx.font = 'bold 42px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('METRO CITY 0', 256, 98);

        ctx.fillStyle = '#e0f2fe';
        ctx.font = 'bold 34px sans-serif';
        ctx.fillText('DOWNTOWN PLAZA', 256, 200);

        ctx.fillStyle = '#7dd3fc';
        ctx.font = 'bold 24px monospace';
        ctx.fillText('SKYLINE BUSINESS TOWERS', 256, 255);
        ctx.fillText('GUN SHOP NOW OPEN · [E]', 256, 315);

        ctx.fillStyle = '#1e293b';
        ctx.fillRect(42, 372, 428, 86);
        ctx.fillStyle = '#38bdf8';
        ctx.font = 'bold 22px monospace';
        ctx.fillText('PATROL SECTORS: NORTH & SOUTH', 256, 412);
        ctx.fillText('24/7 CITY CCTV ACTIVE', 256, 444);
      } else {
        const grad = ctx.createLinearGradient(0, 0, 0, 512);
        grad.addColorStop(0, '#7f1d1d');
        grad.addColorStop(1, '#3b0712');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 512, 512);

        // Caution stripes top & bottom
        ctx.fillStyle = '#facc15';
        ctx.fillRect(0, 0, 512, 32);
        ctx.fillRect(0, 480, 512, 32);
        ctx.fillStyle = '#111827';
        for (let sx = -32; sx < 544; sx += 48) {
          ctx.beginPath();
          ctx.moveTo(sx, 0);
          ctx.lineTo(sx + 24, 0);
          ctx.lineTo(sx + 8, 32);
          ctx.lineTo(sx - 16, 32);
          ctx.closePath();
          ctx.fill();

          ctx.beginPath();
          ctx.moveTo(sx, 480);
          ctx.lineTo(sx + 24, 480);
          ctx.lineTo(sx + 8, 512);
          ctx.lineTo(sx - 16, 512);
          ctx.closePath();
          ctx.fill();
        }

        // Crisp WANTED Header
        ctx.fillStyle = '#fef2f2';
        ctx.fillRect(34, 48, 444, 108);
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 8;
        ctx.strokeRect(34, 48, 444, 108);
        ctx.fillStyle = '#b91c1c';
        ctx.font = 'bold 88px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('WANTED', 256, 132);

        // Mugshot Target Reticle + Criminal Silhouette
        ctx.fillStyle = '#1f2937';
        ctx.beginPath();
        ctx.arc(256, 250, 62, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#0f172a';
        ctx.beginPath();
        ctx.arc(256, 232, 24, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(256, 286, 40, 26, 0, Math.PI, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(256, 250, 74, 0, Math.PI * 2);
        ctx.moveTo(166, 250);
        ctx.lineTo(202, 250);
        ctx.moveTo(310, 250);
        ctx.lineTo(346, 250);
        ctx.moveTo(256, 160);
        ctx.lineTo(256, 196);
        ctx.moveTo(256, 304);
        ctx.lineTo(256, 340);
        ctx.stroke();

        ctx.fillStyle = '#fef08a';
        ctx.font = 'bold 30px monospace';
        ctx.fillText('BIG CRIME ALERT', 256, 376);
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 26px sans-serif';
        ctx.fillText('REWARD $50,000 · CALL 911', 256, 418);
        ctx.fillStyle = '#fca5a5';
        ctx.font = 'bold 20px monospace';
        ctx.fillText('ALL 15 UNITS DISPATCHED · MAX PRISON', 256, 456);
      }

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/png')
      );
      if (!blob) return null;
      return new Uint8Array(await blob.arrayBuffer());
    } catch {
      return null;
    }
  }

  private setBillboardWantedMode(wanted: boolean): void {
    const targetMat = wanted ? this.billboardWantedMatId : this.billboardNormalMatId;
    if (targetMat <= 0) return;
    for (let i = 0; i < this.billboardScreenEntityIds.length; i++) {
      this.entityManager.setEntityMaterialId(this.billboardScreenEntityIds[i], targetMat);
    }
  }

  public isPlayerJailed(): boolean {
    return this.isJailed;
  }

  public tryInteractGunShop(): boolean {
    if (this.isJailed || this.playerController.activeVehicleIndex >= 0) return false;
    const p = this.playerController.position;
    const dist = Math.hypot(p[0] - this.gunShopCounterPos[0], p[2] - this.gunShopCounterPos[2]);
    if (dist <= 4.2 && Math.abs(p[1] - this.gunShopCounterPos[1]) < 3.0) {
      this.hasWeapon = true;
      this.weaponAmmo = 24;
      if (this.pistolEntityId >= 0) {
        this.entityManager.setEntityVisible(this.pistolEntityId, true);
      }
      return true;
    }
    return false;
  }

  public consumeWeaponShot(): boolean {
    if (this.isJailed || !this.hasWeapon || this.weaponAmmo <= 0) return false;
    this.weaponAmmo--;
    return true;
  }

  public onWeaponFired(
    pos: [number, number, number],
    hitNpcId: string | null,
    hitPoliceCar: boolean,
    dirX?: number,
    dirZ?: number
  ): void {
    this.playGunshotSound();
    if (hitNpcId) {
      let launched = false;
      for (let i = 0; i < this.citizenAgents.length; i++) {
        const c = this.citizenAgents[i];
        if (c.id === hitNpcId) {
          let fx = dirX ?? c.x - pos[0];
          let fz = dirZ ?? c.z - pos[2];
          const fLen = Math.hypot(fx, fz) || 1;
          fx /= fLen;
          fz /= fLen;
          if (c.trait === 'FIGHTER') {
            c.aggroTimer = Math.max(c.aggroTimer, 16.0);
          } else if (c.trait === 'FLEE') {
            c.fleeTimer = Math.max(c.fleeTimer, 10.0);
          } else {
            c.phoneCallTimer = Math.max(c.phoneCallTimer, 10.0);
          }
          this.launchCitizenRagdoll(i, fx * 11.5, 4.8, fz * 11.5, (i % 2 === 0 ? 1 : -1) * 4.5, 7.5);
          launched = true;
          break;
        }
      }
      if (!launched) {
        for (let i = 0; i < this.policeOfficers.length; i++) {
          const off = this.policeOfficers[i];
          if (off.id === hitNpcId) {
            let fx = dirX ?? off.x - pos[0];
            let fz = dirZ ?? off.z - pos[2];
            const fLen = Math.hypot(fx, fz) || 1;
            fx /= fLen;
            fz /= fLen;
            this.launchOfficerRagdoll(i, fx * 10.5, 4.4, fz * 10.5, (i % 2 === 0 ? 1 : -1) * 4.0, 5.0);
            launched = true;
            break;
          }
        }
      }
      if (!launched) {
        for (let i = 0; i < this.stadiumPlayers.length; i++) {
          const sp = this.stadiumPlayers[i];
          if (sp.id === hitNpcId) {
            let fx = dirX ?? sp.x - pos[0];
            let fz = dirZ ?? sp.z - pos[2];
            const fLen = Math.hypot(fx, fz) || 1;
            fx /= fLen;
            fz /= fLen;
            this.launchStadiumPlayerRagdoll(i, fx * 11.5, 4.4, fz * 11.5, (i % 2 === 0 ? 1 : -1) * 4.5, 1.35);
            launched = true;
            break;
          }
        }
      }
      if (!launched) {
        this.triggerNpcPunchReaction(hitNpcId, dirX, dirZ);
      }
    }
    this.alertBystanderPhones(pos[0], pos[2], hitNpcId ?? '', true, 40.0);
    this.onBigCrimeCommitted(pos[0], pos[1], pos[2], hitPoliceCar ? 'Gunfire at Police Cruiser' : 'Downtown Gunshots');
  }

  public isCustodyLocked(): boolean {
    return (
      this.custodyStage === 'ESCORT_TO_CAR' ||
      this.custodyStage === 'DRIVING_TO_STATION' ||
      this.custodyStage === 'WALKING_TO_CELL'
    );
  }

  public isCustodyPlayerVisible(): boolean {
    return this.custodyStage === 'ESCORT_TO_CAR' || this.custodyStage === 'WALKING_TO_CELL';
  }

  public isCustodyDrivingStage(): boolean {
    return this.custodyStage === 'DRIVING_TO_STATION';
  }

  public onPoliceCarPunched(): void {
    if (this.isCustodyLocked() || this.isJailed || this.custodyStage === 'RELEASE_PAPER') return;
    const p = this.playerController.position;
    let bestCarIdx = -1;
    let bestDist = Infinity;
    for (let i = 0; i < this.policeCarAgents.length; i++) {
      const pa = this.policeCarAgents[i];
      if (pa.vehicle.health <= 0 || pa.vehicleIndex === this.playerController.activeVehicleIndex) continue;
      const d = Math.hypot(pa.vehicle.position[0] - p[0], pa.vehicle.position[2] - p[2]);
      if (d < bestDist) {
        bestDist = d;
        bestCarIdx = i;
      }
    }
    this.onCrimeReported(p[0], p[1], p[2], 'Punched Police Cruiser');
    if (bestCarIdx >= 0 && bestDist <= 12.0) {
      this.policeCarAgents[bestCarIdx].deployedThisAlert = true;
      this.deployOfficersFromCruiser(bestCarIdx, 1);
    }
  }

  public onBigCrimeCommitted(cx: number, cy: number, cz: number, callerLabel: string): void {
    this.bigCrimeActive = true;
    this.policeWantedLevel = Math.max(3, this.policeWantedLevel);
    this.setBillboardWantedMode(true);
    this.onCrimeReported(cx, cy, cz, callerLabel);
  }

  private deployOfficersFromCruiser(carIdx: number, count: number): void {
    if (carIdx < 0 || carIdx >= this.policeCarAgents.length) return;
    const pa = this.policeCarAgents[carIdx];
    const car = pa.vehicle;
    car.speed = 0;
    car.velX = 0;
    car.velZ = 0;

    const sinR = Math.sin(car.rotationY);
    const cosR = Math.cos(car.rotationY);
    let deployed = 0;
    for (let i = 0; i < this.policeOfficers.length && deployed < count; i++) {
      const off = this.policeOfficers[i];
      if (!off.isCruiserUnit || off.activeInScene) continue;

      const pPos = this.playerController.position;
      const sideDot = (pPos[0] - car.position[0]) * cosR - (pPos[2] - car.position[2]) * sinR;
      const primarySide = sideDot >= 0 ? 1.45 : -1.45;
      const sideSign = deployed === 0 ? primarySide : -primarySide;
      const rawX = car.position[0] + cosR * sideSign + sinR * 0.25;
      const rawZ = car.position[2] - sinR * sideSign + cosR * 0.25;
      this.scratchAgentPos[0] = rawX;
      this.scratchAgentPos[1] = 0;
      this.scratchAgentPos[2] = rawZ;
      this.scratchAgentDisp[0] = cosR * sideSign * 0.2;
      this.scratchAgentDisp[1] = 0;
      this.scratchAgentDisp[2] = -sinR * sideSign * 0.2;
      const res = this.physics.updateCharacterPhysics(this.scratchAgentPos, this.scratchAgentDisp, 0.4, 1.8);

      off.x = res.newPos[0];
      off.y = Math.max(0, res.newPos[1]);
      off.z = res.newPos[2];
      off.rotY = Math.atan2(this.playerController.position[0] - off.x, this.playerController.position[2] - off.z);
      off.firstPunchLanded = false;
      off.cuffWindupTimer = 0;
      off.punchAnimTimer = 0;
      off.stumbleTimer = 0;
      off.kickCooldown = 0;
      off.ragdollActive = false;
      off.ragdollTimer = 0;
      off.ragdollPitch = 0;
      off.ragdollRoll = 0;
      off.usingRagdollTrack = false;
      off.activeInScene = true;
      off.assignedCarIdx = carIdx;

      for (let p = 0; p < off.entityIds.length; p++) {
        this.entityManager.setEntityVisible(off.entityIds[p], true);
        this.entityManager.setEntityAnimOffset(off.entityIds[p], off.trackOffset);
      }
      const halfY = off.rotY * 0.5;
      Mat4.fromTRSValues(
        off.x, off.y, off.z,
        0, Math.sin(halfY), 0, Math.cos(halfY),
        off.scaleXZ, off.scaleY, off.scaleXZ,
        this.tempCitizenMat
      );
      for (let p = 0; p < off.entityIds.length; p++) {
        this.entityManager.updateEntityMatrixXYZ(off.entityIds[p], this.tempCitizenMat, off.x, off.y + 0.95, off.z, 1.9);
      }
      deployed++;
    }
  }

  private planPoliceDriveRoute(startX: number, startZ: number): void {
    // Clean City 0 street centerlines (zero building/prop collision path to Police Station curb [-11, 94.5])
    const avenues = [-104, -34, 34, 104, 174];
    const streets = [-160, -96, -32, 30, 96, 160, 224];

    let bestAveZ = 34;
    let bestAveDist = Infinity;
    for (let i = 0; i < avenues.length; i++) {
      const d = Math.abs(startZ - avenues[i]);
      if (d < bestAveDist) {
        bestAveDist = d;
        bestAveZ = avenues[i];
      }
    }

    let bestStX = -32;
    let bestStDist = Infinity;
    for (let i = 0; i < streets.length; i++) {
      const d = Math.abs(startX - streets[i]);
      if (d < bestStDist) {
        bestStDist = d;
        bestStX = streets[i];
      }
    }

    let count = 0;
    const pushWp = (wx: number, wz: number) => {
      if (count >= 8) return;
      if (count > 0 && Math.hypot(wx - this.custodyDriveWaypointsX[count - 1], wz - this.custodyDriveWaypointsZ[count - 1]) < 3.0) {
        return;
      }
      this.custodyDriveWaypointsX[count] = wx;
      this.custodyDriveWaypointsZ[count] = wz;
      count++;
    };

    // If very close to South Boulevard near Police Station, merge directly onto South_Blvd -> Curb
    if (Math.abs(startZ - 104) < 16 && startX >= -46 && startX <= 42) {
      pushWp(startX, 104.0);
      pushWp(-11.0, 104.0);
      pushWp(-11.0, 94.5);
    } else if (bestAveDist <= bestStDist) {
      // Snap out onto nearest EW Avenue -> drive to Civic Street (-32) -> South Blvd (104) -> Police Station Curb (-11, 94.5)
      pushWp(startX, bestAveZ);
      pushWp(-32.0, bestAveZ);
      pushWp(-32.0, 104.0);
      pushWp(-11.0, 104.0);
      pushWp(-11.0, 94.5);
    } else {
      // Snap out onto nearest NS Street -> drive to South Blvd (104) -> Police Station Curb (-11, 94.5)
      pushWp(bestStX, startZ);
      pushWp(bestStX, 104.0);
      pushWp(-11.0, 104.0);
      pushWp(-11.0, 94.5);
    }

    this.custodyDriveWaypointCount = count;
    this.custodyDriveWaypointIdx = 0;
    this.custodyDriveStuckTimer = 0;
    this.custodyDriveTotalTimer = 0;
  }

  public startVisualArrestSequence(reason: string, officerIdx: number): void {
    if (this.isCustodyLocked() || this.isJailed || this.custodyStage === 'RELEASE_PAPER') return;

    if (this.playerController.activeVehicleIndex >= 0) {
      this.playerController.activeVehicleIndex = -1;
      this.setPlayerEntitiesVisible(true);
    }

    this.offenseCount += 1;
    // Note: Central Max Security Prison is NOT used right now; always jail in Police Station Prison (2 min).
    this.firstHooliganEligible = this.offenseCount === 1 && !this.bigCrimeActive;

    this.jailReason = reason;
    this.jailLocationName = 'City 0 Police Station Prison';
    this.policeAlertActive = false;
    this.policeAlertTimer = 0;
    this.policeHideTotalSeconds = 0;
    this.policeSpotted = false;
    this.bigCrimeActive = false;
    this.policeWantedLevel = 0;
    this.policeDispatchCount = 0;
    this.policeCallerInfo = '';
    this.policeNearestDistMeters = 0;
    this.policeEtaSeconds = 0;
    this.policeSirenWarningActive = false;
    this.policeSirenCountdown = 0;
    this.setBillboardWantedMode(false);
    this.hasWeapon = false;
    this.weaponAmmo = 0;
    if (this.pistolEntityId >= 0) {
      this.entityManager.setEntityVisible(this.pistolEntityId, false);
    }

    // Select a police cruiser to escort into (prefer officer's cruiser or nearest non-wrecked cruiser)
    const pPos = this.playerController.position;
    let chosenCarIdx = -1;
    if (officerIdx >= 0 && officerIdx < this.policeOfficers.length) {
      const candIdx = this.policeOfficers[officerIdx].assignedCarIdx;
      if (candIdx >= 0 && candIdx < this.policeCarAgents.length && this.policeCarAgents[candIdx].vehicle.health > 0) {
        chosenCarIdx = candIdx;
      }
    }
    if (chosenCarIdx < 0) {
      let bestDist = Infinity;
      for (let i = 0; i < this.policeCarAgents.length; i++) {
        const pa = this.policeCarAgents[i];
        if (pa.vehicle.health <= 0 || pa.vehicleIndex === this.playerController.activeVehicleIndex) continue;
        const d = Math.hypot(pa.vehicle.position[0] - pPos[0], pa.vehicle.position[2] - pPos[2]);
        if (d < bestDist) {
          bestDist = d;
          chosenCarIdx = i;
        }
      }
    }
    if (chosenCarIdx < 0 && this.policeCarAgents.length > 0) {
      chosenCarIdx = 0;
      this.policeCarAgents[0].vehicle.health = 100;
    }

    // Disengage other units and return idle reserve units cleanly
    for (let i = 0; i < this.policeCarAgents.length; i++) {
      const pa = this.policeCarAgents[i];
      pa.dispatched = false;
      pa.deployedThisAlert = false;
      pa.blockedTimer = 0;
      pa.evadeTimer = 0;
      pa.patrolTurnCooldown = 0;
      pa.loopWindowTimer = 0;
      pa.loopCumYaw = 0;
      pa.loopEscapeTimer = 0;
      pa.forceDirectTarget = false;
      pa.loopSampleX = pa.vehicle.position[0];
      pa.loopSampleZ = pa.vehicle.position[2];
      pa.lastTrackYaw = pa.vehicle.rotationY;
      pa.vehicle.velX = 0;
      pa.vehicle.velZ = 0;
      pa.vehicle.angularVelY = 0;
      pa.vehicle.tiltX = 0;
      pa.vehicle.tiltZ = 0;
      if (i !== chosenCarIdx && !pa.alwaysPatrol && pa.vehicle.health > 0) {
        pa.vehicle.position[0] = pa.homeX;
        pa.vehicle.position[1] = pa.homeY;
        pa.vehicle.position[2] = pa.homeZ;
        pa.vehicle.rotationY = pa.homeRotY;
        pa.vehicle.speed = 0;
        this.physics.updateVehicleCollider(pa.vehicle.colliderId, pa.homeX, pa.homeY, pa.homeZ, pa.homeRotY);
        const hy = pa.homeRotY * 0.5;
        Mat4.fromTRSValues(pa.homeX, pa.homeY, pa.homeZ, 0, Math.sin(hy), 0, Math.cos(hy), 1, 1, 1, this.tempPropMat);
        for (let eIdx = 0; eIdx < pa.vehicle.entityIds.length; eIdx++) {
          this.entityManager.updateEntityMatrixXYZ(pa.vehicle.entityIds[eIdx], this.tempPropMat, pa.homeX, pa.homeY, pa.homeZ, 3.2);
        }
      }
    }

    for (let i = 0; i < this.policeOfficers.length; i++) {
      const off = this.policeOfficers[i];
      off.firstPunchLanded = false;
      off.cuffWindupTimer = 0;
      off.punchAnimTimer = 0;
      off.ragdollActive = false;
      off.ragdollTimer = 0;
      off.ragdollPitch = 0;
      off.ragdollRoll = 0;
      off.usingRagdollTrack = false;
      for (let p = 0; p < off.entityIds.length; p++) {
        this.entityManager.setEntityAnimOffset(off.entityIds[p], off.trackOffset);
      }
      if (i !== officerIdx && off.isCruiserUnit) {
        off.activeInScene = false;
        off.x = 0;
        off.y = -50;
        off.z = 0;
        off.punchTarget.position[1] = -50;
        for (let p = 0; p < off.entityIds.length; p++) {
          this.entityManager.setEntityVisible(off.entityIds[p], false);
        }
      }
    }

    this.custodyCarIdx = chosenCarIdx;
    this.custodyOfficerIdx = officerIdx >= 0 ? officerIdx : 0;
    this.custodyEscortTimer = 0;

    if (chosenCarIdx >= 0) {
      const pa = this.policeCarAgents[chosenCarIdx];
      const car = pa.vehicle;
      car.speed = 0;
      car.velX = 0;
      car.velZ = 0;
      car.angularVelY = 0;
      const sinR = Math.sin(car.rotationY);
      const cosR = Math.cos(car.rotationY);
      this.custodyCarDoorX = car.position[0] - cosR * 1.55 - sinR * 0.55;
      this.custodyCarDoorZ = car.position[2] + sinR * 1.55 - cosR * 0.55;
      this.custodyDistLeft = Math.hypot(this.custodyCarDoorX - pPos[0], this.custodyCarDoorZ - pPos[2]);
    } else {
      this.custodyCarDoorX = pPos[0];
      this.custodyCarDoorZ = pPos[2];
      this.custodyDistLeft = 0;
    }

    this.playerController.velocityY = 0;
    this.playerController.currentSpeed = 0;
    this.playerController.isPunching = false;
    this.playerController.knockbackVelX = 0;
    this.playerController.knockbackVelZ = 0;
    this.playerController.isMoving = true;
    this.playerController.isRunning = false;
    this.custodyCameraTarget[0] = pPos[0];
    this.custodyCameraTarget[1] = pPos[1] + 1.35;
    this.custodyCameraTarget[2] = pPos[2];
    this.custodyStage = 'ESCORT_TO_CAR';
  }

  private enterPoliceStationCell(): void {
    this.physics.setColliderTrigger('City0_PoliceStation_JailGate', false);
    this.physics.setColliderTrigger('MaxPrison_JailGate', true);

    this.isJailed = true;
    this.jailTimeLeft = 120.0; // Always 2:00 minutes inside Police Station Prison
    this.jailLocationName = 'City 0 Police Station Prison';
    this.custodyStage = 'JAILED';
    this.custodyDistLeft = 0;

    this.playerController.isMoving = false;
    this.playerController.isRunning = false;
    this.playerController.velocityY = 0;
    this.playerController.currentSpeed = 0;

    // Step arresting officer out of cell doorway cleanly (station guard remains outside or returns to cruiser pool)
    if (this.custodyOfficerIdx >= 0 && this.custodyOfficerIdx < this.policeOfficers.length) {
      const off = this.policeOfficers[this.custodyOfficerIdx];
      if (off.isCruiserUnit) {
        off.activeInScene = false;
        off.x = 0;
        off.y = -50;
        off.z = 0;
        off.punchTarget.position[1] = -50;
        for (let p = 0; p < off.entityIds.length; p++) {
          this.entityManager.setEntityVisible(off.entityIds[p], false);
        }
      } else {
        off.x = off.homeX;
        off.y = 0;
        off.z = off.homeZ;
      }
    }
    // Return transport cruiser cleanly to its original patrol lane / station slot so it never cuts across city blocks or circles!
    if (this.custodyCarIdx >= 0 && this.custodyCarIdx < this.policeCarAgents.length) {
      const pa = this.policeCarAgents[this.custodyCarIdx];
      const car = pa.vehicle;
      car.position[0] = pa.homeX;
      car.position[1] = pa.homeY;
      car.position[2] = pa.homeZ;
      car.rotationY = pa.homeRotY;
      car.speed = 0;
      car.velX = 0;
      car.velZ = 0;
      car.angularVelY = 0;
      car.tiltX = 0;
      car.tiltZ = 0;
      pa.evadeTimer = 0;
      pa.blockedTimer = 0;
      pa.patrolTurnCooldown = 0;
      pa.loopWindowTimer = 0;
      pa.loopCumYaw = 0;
      pa.loopEscapeTimer = 0;
      pa.forceDirectTarget = false;
      pa.loopSampleX = pa.homeX;
      pa.loopSampleZ = pa.homeZ;
      pa.lastTrackYaw = pa.homeRotY;
      pa.lastIntersectionKey = -1;
      pa.dispatched = false;
      pa.deployedThisAlert = false;
      pa.patrolDir = pa.patrolAxis === 'x'
        ? (Math.sin(pa.homeRotY) >= 0 ? 1 : -1)
        : (Math.cos(pa.homeRotY) >= 0 ? 1 : -1);
      this.physics.updateVehicleCollider(car.colliderId, pa.homeX, pa.homeY, pa.homeZ, pa.homeRotY);
      const hy = pa.homeRotY * 0.5;
      Mat4.fromTRSValues(pa.homeX, pa.homeY, pa.homeZ, 0, Math.sin(hy), 0, Math.cos(hy), 1, 1, 1, this.tempPropMat);
      for (let eIdx = 0; eIdx < car.entityIds.length; eIdx++) {
        this.entityManager.updateEntityMatrixXYZ(car.entityIds[eIdx], this.tempPropMat, pa.homeX, pa.homeY, pa.homeZ, 3.2);
      }
    }

    this.custodyOfficerIdx = -1;
    this.custodyCarIdx = -1;
  }

  public requestFirstHooliganDirectRelease(): void {
    if (this.custodyStage !== 'JAILED' || !this.firstHooliganEligible) return;
    this.isJailed = false;
    this.jailTimeLeft = 0;
    this.custodyStage = 'RELEASE_PAPER';
  }

  public signReleasePaperAndExit(): void {
    if (this.custodyStage !== 'RELEASE_PAPER') return;
    this.isJailed = false;
    this.jailTimeLeft = 0;
    this.custodyStage = 'NONE';
    this.firstHooliganEligible = false;
    this.jailReason = '';
    // Unlock and slide open the cell gate so the player physically walks out — never teleport!
    this.physics.setColliderTrigger('City0_PoliceStation_JailGate', true);
    this.physics.setColliderTrigger('MaxPrison_JailGate', true);
    // Assign real-world community service obligation to pick up periphery garbage
    if (!this.socialWorkActive) {
      this.socialWorkActive = true;
      this.socialWorkCollected = 0;
    }
  }

  public releaseFromJail(): void {
    if (this.custodyStage === 'JAILED') {
      if (this.firstHooliganEligible || this.jailTimeLeft <= 0) {
        this.isJailed = false;
        this.jailTimeLeft = 0;
        this.custodyStage = 'RELEASE_PAPER';
      }
    } else if (this.custodyStage === 'RELEASE_PAPER') {
      this.signReleasePaperAndExit();
    }
  }

  public tryPickUpGarbage(): boolean {
    if (this.isCustodyLocked() || this.isJailed || this.custodyStage === 'RELEASE_PAPER') return false;
    if (this.playerController.activeVehicleIndex >= 0) return false;
    if (this.nearestGarbageIdx < 0 || this.nearestGarbageIdx >= this.garbageItems.length) return false;
    const item = this.garbageItems[this.nearestGarbageIdx];
    if (item.collected) return false;
    const p = this.playerController.position;
    if (Math.hypot(item.x - p[0], item.z - p[2]) > 3.2) return false;

    item.collected = true;
    if (item.entityId >= 0) {
      this.entityManager.setEntityVisible(item.entityId, false);
    }
    this.garbageNearby = false;
    this.nearestGarbageIdx = -1;
    if (this.socialWorkActive) {
      this.socialWorkCollected = Math.min(this.socialWorkRequired, this.socialWorkCollected + 1);
      if (this.socialWorkCollected >= this.socialWorkRequired) {
        this.socialWorkActive = false;
      }
    }
    return true;
  }

  private updateCustodySequence(deltaSec: number): void {
    const dt = Math.min(deltaSec, 0.05);

    // Smoothly slide Police Station cell gate open (factor=1) or locked closed (factor=0)
    const gateShouldOpen =
      this.custodyStage === 'WALKING_TO_CELL' ||
      (this.custodyStage !== 'JAILED' && this.custodyStage !== 'RELEASE_PAPER');
    const targetOpen = gateShouldOpen ? 1.0 : 0.0;
    if (Math.abs(this.policeJailGateOpenFactor - targetOpen) > 0.002) {
      const rate = 2.8 * dt;
      if (this.policeJailGateOpenFactor < targetOpen) {
        this.policeJailGateOpenFactor = Math.min(targetOpen, this.policeJailGateOpenFactor + rate);
      } else {
        this.policeJailGateOpenFactor = Math.max(targetOpen, this.policeJailGateOpenFactor - rate);
      }
      if (this.policeJailGateEntityId >= 0) {
        const gx = -11.0 - 2.15 * this.policeJailGateOpenFactor;
        Mat4.fromTranslationXYZ(gx, 0, 82, this.tempDynamicMat);
        this.entityManager.updateEntityMatrixXYZ(this.policeJailGateEntityId, this.tempDynamicMat, gx - 6.85, 1.8, 79.8, 3.5);
      }
    }

    const pPos = this.playerController.position;

    if (this.custodyStage === 'ESCORT_TO_CAR') {
      this.custodyEscortTimer += dt;
      const pa = this.custodyCarIdx >= 0 && this.custodyCarIdx < this.policeCarAgents.length
        ? this.policeCarAgents[this.custodyCarIdx]
        : null;
      if (pa) {
        pa.vehicle.speed = 0;
      }

      const dx = this.custodyCarDoorX - pPos[0];
      const dz = this.custodyCarDoorZ - pPos[2];
      const dist = Math.hypot(dx, dz);
      this.custodyDistLeft = dist;

      if (dist <= 0.85 || this.custodyEscortTimer >= 14.0 || !pa) {
        if (pa) {
          this.planPoliceDriveRoute(pa.vehicle.position[0], pa.vehicle.position[2]);
          pPos[0] = pa.vehicle.position[0];
          pPos[1] = pa.vehicle.position[1];
          pPos[2] = pa.vehicle.position[2];
          this.custodyCameraTarget[0] = pa.vehicle.position[0];
          this.custodyCameraTarget[1] = pa.vehicle.position[1] + 1.5;
          this.custodyCameraTarget[2] = pa.vehicle.position[2];
        } else {
          this.planPoliceDriveRoute(pPos[0], pPos[2]);
        }

        this.setPlayerEntitiesVisible(false);
        if (this.custodyOfficerIdx >= 0 && this.custodyOfficerIdx < this.policeOfficers.length) {
          const off = this.policeOfficers[this.custodyOfficerIdx];
          off.activeInScene = false;
          off.y = -50;
          off.punchTarget.position[1] = -50;
          for (let p = 0; p < off.entityIds.length; p++) {
            this.entityManager.setEntityVisible(off.entityIds[p], false);
          }
        }
        this.playerController.isMoving = false;
        this.custodyStage = 'DRIVING_TO_STATION';
        return;
      }

      const escortSpeed = 4.6;
      const step = Math.min(dist, escortSpeed * dt);
      const nx = dx / Math.max(0.001, dist);
      const nz = dz / Math.max(0.001, dist);
      this.scratchAgentPos[0] = pPos[0];
      this.scratchAgentPos[1] = pPos[1];
      this.scratchAgentPos[2] = pPos[2];
      this.scratchAgentDisp[0] = nx * step;
      this.scratchAgentDisp[1] = 0;
      this.scratchAgentDisp[2] = nz * step;
      const res = this.physics.updateCharacterPhysics(this.scratchAgentPos, this.scratchAgentDisp, 0.4, 1.8);
      pPos[0] = res.newPos[0];
      pPos[1] = res.newPos[1];
      pPos[2] = res.newPos[2];
      this.playerController.rotationY = Math.atan2(nx, nz);
      this.playerController.isMoving = true;
      this.playerController.isRunning = false;

      if (this.custodyOfficerIdx >= 0 && this.custodyOfficerIdx < this.policeOfficers.length) {
        const off = this.policeOfficers[this.custodyOfficerIdx];
        off.activeInScene = true;
        off.x = pPos[0] - nx * 0.85 + nz * 0.45;
        off.y = Math.max(0, pPos[1]);
        off.z = pPos[2] - nz * 0.85 - nx * 0.45;
        off.rotY = this.playerController.rotationY;
      }

      this.custodyCameraTarget[0] = pPos[0];
      this.custodyCameraTarget[1] = pPos[1] + 1.35;
      this.custodyCameraTarget[2] = pPos[2];
      return;
    }

    if (this.custodyStage === 'DRIVING_TO_STATION') {
      const pa = this.custodyCarIdx >= 0 && this.custodyCarIdx < this.policeCarAgents.length
        ? this.policeCarAgents[this.custodyCarIdx]
        : null;
      if (!pa || this.custodyDriveWaypointIdx >= this.custodyDriveWaypointCount) {
        // Arrived at Police Station front curb [-11.0, 94.5] -> exit cruiser and walk inside into holding cell
        if (pa) {
          pa.vehicle.speed = 0;
          pa.vehicle.rotationY = Math.PI;
          this.physics.updateVehicleCollider(pa.vehicle.colliderId, pa.vehicle.position[0], pa.vehicle.position[1], pa.vehicle.position[2], pa.vehicle.rotationY);
        }
        pPos[0] = -12.4;
        pPos[1] = 0.02;
        pPos[2] = 93.2;
        this.playerController.rotationY = Math.PI;
        this.playerController.isMoving = true;
        this.playerController.isRunning = false;
        this.setPlayerEntitiesVisible(true);

        if (this.custodyOfficerIdx >= 0 && this.custodyOfficerIdx < this.policeOfficers.length) {
          const off = this.policeOfficers[this.custodyOfficerIdx];
          off.activeInScene = true;
          off.x = -10.1;
          off.y = 0.02;
          off.z = 93.2;
          off.rotY = Math.PI;
          for (let p = 0; p < off.entityIds.length; p++) {
            this.entityManager.setEntityVisible(off.entityIds[p], true);
          }
        }

        // Open Police Station Jail Gate ahead of walk-in
        this.physics.setColliderTrigger('City0_PoliceStation_JailGate', true);
        this.policeJailGateOpenFactor = 1.0;
        if (this.policeJailGateEntityId >= 0) {
          const gx = -11.0 - 2.15;
          Mat4.fromTranslationXYZ(gx, 0, 82, this.tempDynamicMat);
          this.entityManager.updateEntityMatrixXYZ(this.policeJailGateEntityId, this.tempDynamicMat, gx - 6.85, 1.8, 79.8, 3.5);
        }

        this.custodyWalkWaypointsX[0] = -11.0; this.custodyWalkWaypointsZ[0] = 89.8;
        this.custodyWalkWaypointsX[1] = -11.0; this.custodyWalkWaypointsZ[1] = 83.0;
        this.custodyWalkWaypointsX[2] = -17.85; this.custodyWalkWaypointsZ[2] = 81.8;
        this.custodyWalkWaypointsX[3] = this.policeJailCellPos[0]; this.custodyWalkWaypointsZ[3] = this.policeJailCellPos[2];
        this.custodyWalkWaypointCount = 4;
        this.custodyWalkWaypointIdx = 0;
        this.custodyDistLeft = Math.hypot(pPos[0] - this.policeJailCellPos[0], pPos[2] - this.policeJailCellPos[2]);
        this.custodyCameraTarget[0] = pPos[0];
        this.custodyCameraTarget[1] = pPos[1] + 1.35;
        this.custodyCameraTarget[2] = pPos[2];
        this.custodyStage = 'WALKING_TO_CELL';
        return;
      }

      const car = pa.vehicle;
      // Clear any residual crash knockback/spin so custody transport tracks street waypoints cleanly
      car.velX = 0;
      car.velZ = 0;
      car.angularVelY = 0;
      car.tiltX = 0;
      car.tiltZ = 0;
      this.custodyDriveTotalTimer += dt;

      const wpX = this.custodyDriveWaypointsX[this.custodyDriveWaypointIdx];
      const wpZ = this.custodyDriveWaypointsZ[this.custodyDriveWaypointIdx];
      const dx = wpX - car.position[0];
      const dz = wpZ - car.position[2];
      const wpDist = Math.hypot(dx, dz);

      // Total remaining distance to curb
      let totalRem = wpDist;
      for (let k = this.custodyDriveWaypointIdx; k + 1 < this.custodyDriveWaypointCount; k++) {
        totalRem += Math.hypot(
          this.custodyDriveWaypointsX[k + 1] - this.custodyDriveWaypointsX[k],
          this.custodyDriveWaypointsZ[k + 1] - this.custodyDriveWaypointsZ[k]
        );
      }
      this.custodyDistLeft = totalRem;
      this.playPoliceSirenBeep();

      const isFinalWp = this.custodyDriveWaypointIdx >= this.custodyDriveWaypointCount - 1;
      const snapRadius = isFinalWp ? 1.45 : 3.1;
      let passedIntermediate = false;
      if (!isFinalWp && wpDist < 5.5) {
        const nextWpX = this.custodyDriveWaypointsX[this.custodyDriveWaypointIdx + 1];
        const nextWpZ = this.custodyDriveWaypointsZ[this.custodyDriveWaypointIdx + 1];
        const segX = nextWpX - wpX;
        const segZ = nextWpZ - wpZ;
        if ((car.position[0] - wpX) * segX + (car.position[2] - wpZ) * segZ > 0) {
          passedIntermediate = true;
        }
      }

      if (wpDist <= snapRadius || passedIntermediate) {
        this.custodyDriveWaypointIdx++;
        this.custodyDriveStuckTimer = 0;
        return;
      }

      // Safety arrival cap in case a severe street obstacle pileup prevents waypoint arrival
      if (this.custodyDriveTotalTimer > 28.0) {
        car.position[0] = -11.0;
        car.position[1] = 0.06;
        car.position[2] = 94.5;
        car.rotationY = Math.PI;
        this.custodyDriveWaypointIdx = this.custodyDriveWaypointCount;
        this.physics.updateVehicleCollider(car.colliderId, car.position[0], car.position[1], car.position[2], car.rotationY);
        const cyFail = Math.cos(car.rotationY * 0.5), syFail = Math.sin(car.rotationY * 0.5);
        Mat4.fromTRSValues(car.position[0], car.position[1], car.position[2], 0, syFail, 0, cyFail, 1, 1, 1, this.tempPropMat);
        for (let eIdx = 0; eIdx < car.entityIds.length; eIdx++) {
          this.entityManager.updateEntityMatrixXYZ(car.entityIds[eIdx], this.tempPropMat, car.position[0], car.position[1], car.position[2], 3.2);
        }
        return;
      }

      const desiredYaw = Math.atan2(dx, dz);
      let yawDiff = desiredYaw - car.rotationY;
      while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
      while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;

      const absYaw = Math.abs(yawDiff);
      const maxTurn = (absYaw > 0.85 ? 7.6 : 5.8) * dt;
      if (absYaw <= maxTurn) {
        car.rotationY = desiredYaw;
      } else {
        car.rotationY += Math.sign(yawDiff) * maxTurn;
      }

      // Slow smoothly on sharp corners so turning radius stays tiny and cruiser NEVER orbits a waypoint
      const turnSlow = absYaw > 1.15 ? 0.16 : Math.max(0.24, 1.0 - absYaw / 1.45);
      const cruiseSpeed = totalRem < 11.0 ? Math.max(4.5, totalRem * 0.85) : 16.5;
      const driveSpeed = Math.min(cruiseSpeed, cruiseSpeed * turnSlow);
      car.speed = driveSpeed;
      const dispX = Math.sin(car.rotationY) * driveSpeed * dt;
      const dispZ = Math.cos(car.rotationY) * driveSpeed * dt;

      const prevX = car.position[0];
      const prevZ = car.position[2];
      const res = this.physics.resolveVehicleMovement(
        car.position[0], car.position[1], car.position[2],
        dispX, dispZ,
        car.rotationY,
        car.colliderId,
        driveSpeed,
        car
      );
      car.position[0] = res.x;
      car.position[1] = car.position[1] + (res.y - car.position[1]) * Math.min(1.0, dt * 16.0);
      car.position[2] = res.z;

      const movedDist = Math.hypot(car.position[0] - prevX, car.position[2] - prevZ);
      if (movedDist < 0.08 * dt && absYaw < 0.5) {
        this.custodyDriveStuckTimer += dt;
        if (this.custodyDriveStuckTimer > 0.35) {
          const stepFallback = Math.min(wpDist, 9.0 * dt);
          car.position[0] += (dx / Math.max(0.001, wpDist)) * stepFallback;
          car.position[2] += (dz / Math.max(0.001, wpDist)) * stepFallback;
          car.rotationY = desiredYaw;
        }
      } else {
        this.custodyDriveStuckTimer = Math.max(0, this.custodyDriveStuckTimer - dt);
      }

      this.physics.updateVehicleCollider(car.colliderId, car.position[0], car.position[1], car.position[2], car.rotationY);
      const cy = Math.cos(car.rotationY * 0.5), sy = Math.sin(car.rotationY * 0.5);
      Mat4.fromTRSValues(car.position[0], car.position[1], car.position[2], 0, sy, 0, cy, 1, 1, 1, this.tempPropMat);
      for (let eIdx = 0; eIdx < car.entityIds.length; eIdx++) {
        this.entityManager.updateEntityMatrixXYZ(car.entityIds[eIdx], this.tempPropMat, car.position[0], car.position[1], car.position[2], 3.2);
      }

      // Sync hidden player & camera target continuously onto moving cruiser
      pPos[0] = car.position[0];
      pPos[1] = car.position[1];
      pPos[2] = car.position[2];
      this.custodyCameraTarget[0] = car.position[0];
      this.custodyCameraTarget[1] = car.position[1] + 1.5;
      this.custodyCameraTarget[2] = car.position[2];
      return;
    }

    if (this.custodyStage === 'WALKING_TO_CELL') {
      if (this.custodyWalkWaypointIdx >= this.custodyWalkWaypointCount) {
        this.enterPoliceStationCell();
        return;
      }

      const wx = this.custodyWalkWaypointsX[this.custodyWalkWaypointIdx];
      const wz = this.custodyWalkWaypointsZ[this.custodyWalkWaypointIdx];
      const dx = wx - pPos[0];
      const dz = wz - pPos[2];
      const dist = Math.hypot(dx, dz);

      let rem = dist;
      for (let k = this.custodyWalkWaypointIdx; k + 1 < this.custodyWalkWaypointCount; k++) {
        rem += Math.hypot(
          this.custodyWalkWaypointsX[k + 1] - this.custodyWalkWaypointsX[k],
          this.custodyWalkWaypointsZ[k + 1] - this.custodyWalkWaypointsZ[k]
        );
      }
      this.custodyDistLeft = rem;

      if (dist <= 0.35) {
        this.custodyWalkWaypointIdx++;
        if (this.custodyWalkWaypointIdx >= this.custodyWalkWaypointCount) {
          pPos[0] = this.policeJailCellPos[0];
          pPos[1] = this.policeJailCellPos[1];
          pPos[2] = this.policeJailCellPos[2];
          this.enterPoliceStationCell();
        }
        return;
      }

      const nx = dx / Math.max(0.001, dist);
      const nz = dz / Math.max(0.001, dist);
      const walkStep = Math.min(dist, 3.4 * dt);
      pPos[0] += nx * walkStep;
      pPos[2] += nz * walkStep;
      pPos[1] = pPos[2] < 89.2 ? 0.14 : 0.04;
      this.playerController.rotationY = Math.atan2(nx, nz);
      this.playerController.isMoving = true;
      this.playerController.isRunning = false;

      if (this.custodyOfficerIdx >= 0 && this.custodyOfficerIdx < this.policeOfficers.length) {
        const off = this.policeOfficers[this.custodyOfficerIdx];
        off.activeInScene = true;
        off.x = pPos[0] - nx * 0.95 + nz * 0.35;
        off.y = pPos[1];
        off.z = pPos[2] - nz * 0.95 - nx * 0.35;
        off.rotY = this.playerController.rotationY;
      }

      this.custodyCameraTarget[0] = pPos[0];
      this.custodyCameraTarget[1] = pPos[1] + 1.35;
      this.custodyCameraTarget[2] = pPos[2];
    }
  }

  private getCrimeHideDurationSeconds(callerLabel: string): number {
    if (/gun|shot|vehicle assault|ram|murder/i.test(callerLabel)) return 600; // 10:00 severe gunfire / vehicle assault
    if (/officer assaulted|hit & run/i.test(callerLabel)) return 420;       // 07:00 assaulting officer / hit & run
    if (/cruiser|blocked/i.test(callerLabel)) return 360;                   // 06:00 punching / blocking police car
    return 300;                                                             // 05:00 single punch / citizen 911 / petty CCTV
  }

  public onCrimeReported(cx: number, cy: number, cz: number, callerLabel: string): void {
    if (this.isJailed) return;
    const crimeDuration = this.getCrimeHideDurationSeconds(callerLabel);
    if (!this.policeAlertActive) {
      this.policeAlertActive = true;
      this.policeAlertTimer = crimeDuration;
      this.policeHideTotalSeconds = crimeDuration;
    } else {
      const bumped = Math.max(this.policeAlertTimer + 30.0, crimeDuration);
      this.policeAlertTimer = Math.min(600.0, bumped);
      this.policeHideTotalSeconds = Math.max(this.policeHideTotalSeconds, this.policeAlertTimer);
    }
    this.lastKnownPlayerX = cx;
    this.lastKnownPlayerY = cy;
    this.lastKnownPlayerZ = cz;
    this.policeWantedLevel = Math.min(5, this.policeWantedLevel + 1);
    this.policeCallerInfo = callerLabel;

    // Escalate to Big Crime -> switch Downtown billboards to WANTED poster & dispatch reserve police fleet
    if (
      this.bigCrimeActive ||
      this.policeWantedLevel >= 2 ||
      /gun|shot|officer|prison|wanted/i.test(callerLabel)
    ) {
      this.bigCrimeActive = true;
      this.setBillboardWantedMode(true);
    }

    // Normal patrol split: only 2 patrolling cars (North #01 + South #02). Other 13 dispatch only on Big Crime!
    const targetDispatched = this.bigCrimeActive
      ? Math.min(
          this.policeCarAgents.length,
          this.policeWantedLevel <= 2 ? 6 : this.policeWantedLevel === 3 ? 10 : this.policeWantedLevel === 4 ? 13 : 15
        )
      : 2;

    const activeVeh = this.playerController.activeVehicleIndex;
    let bestDist = Infinity;
    let bestSpeed = 19.0;

    // Reset & measure live distances of police cars eligible for this response tier
    for (let i = 0; i < this.policeCarAgents.length; i++) {
      const pa = this.policeCarAgents[i];
      pa.dispatched = false;
      if (pa.vehicleIndex === activeVeh || pa.vehicle.health <= 0) continue;
      if (!this.bigCrimeActive && !pa.alwaysPatrol) continue;
      const d = Math.hypot(pa.vehicle.position[0] - cx, pa.vehicle.position[2] - cz);
      if (d < bestDist) {
        bestDist = d;
        bestSpeed = pa.pursuitSpeed;
      }
    }

    // Greedily pick closest `targetDispatched` eligible patrol units with zero array allocations
    let assigned = 0;
    for (let pass = 0; pass < targetDispatched; pass++) {
      let pickIdx = -1;
      let pickDist = Infinity;
      for (let i = 0; i < this.policeCarAgents.length; i++) {
        const pa = this.policeCarAgents[i];
        if (pa.dispatched || pa.vehicleIndex === activeVeh || pa.vehicle.health <= 0) continue;
        if (!this.bigCrimeActive && !pa.alwaysPatrol) continue;
        const d = Math.hypot(pa.vehicle.position[0] - cx, pa.vehicle.position[2] - cz);
        if (d < pickDist) {
          pickDist = d;
          pickIdx = i;
        }
      }
      if (pickIdx >= 0) {
        const picked = this.policeCarAgents[pickIdx];
        picked.dispatched = true;
        picked.loopWindowTimer = 0;
        picked.loopCumYaw = 0;
        picked.loopEscapeTimer = 0;
        picked.forceDirectTarget = false;
        picked.loopSampleX = picked.vehicle.position[0];
        picked.loopSampleZ = picked.vehicle.position[2];
        picked.lastTrackYaw = picked.vehicle.rotationY;
        assigned++;
      } else {
        break;
      }
    }

    // Also include foot police officer distances in ETA check
    for (let i = 0; i < this.policeOfficers.length; i++) {
      const off = this.policeOfficers[i];
      const d = Math.hypot(off.x - cx, off.z - cz);
      if (d < bestDist) {
        bestDist = d;
        bestSpeed = this.playerController.walkSpeedForward;
      }
    }

    this.policeDispatchCount = assigned + this.policeOfficers.length;
    if (Number.isFinite(bestDist)) {
      this.policeNearestDistMeters = Math.round(bestDist);
      this.policeEtaSeconds = Math.round((bestDist / Math.max(8.5, bestSpeed)) * 10) * 0.1;
    }
  }

  private async resolveRemyCitizenRig(): Promise<{
    primitives: ParsedGLBPrimitive[];
    joints: import('./core/Types').SkeletonJoint[];
    clips: import('./core/Types').AnimationClip[];
    textures: GLBTextureImage[];
    hasSkinning: boolean;
  }> {
    let glbBuffer: ArrayBuffer | null = null;
    const globUrls = Object.values(
      import.meta.glob('/src/assets/**/*.glb', { query: '?url', eager: true, import: 'default' })
    ) as string[];
    const remyGlobs = globUrls.filter((u) => /remy/i.test(u));
    const candidatePaths = [
      ...remyGlobs,
      '/src/assets/animations/character-remy/remy.glb',
      '/assets/animations/character-remy/remy.glb',
      '/assets/remy.glb',
      '/remy.glb',
    ];
    for (const candidate of candidatePaths) {
      if (!candidate) continue;
      const buf = await this.tryFetchGLB(candidate, true);
      if (buf) {
        glbBuffer = buf;
        break;
      }
    }

    if (glbBuffer) {
      try {
        const parsed = GLBLoader.parse(glbBuffer, { normalizeToHeight: 1.75 });
        if (parsed.primitives.length > 0 && parsed.hasSkinning && parsed.joints.length > 0) {
          const generated = MixamoAnimations.isMixamoSkeleton(parsed.joints)
            ? MixamoAnimations.generateStandardClips(parsed.joints)
            : parsed.clips;
          return {
            primitives: parsed.primitives,
            joints: parsed.joints,
            clips: generated.length > 0 ? generated : parsed.clips,
            textures: parsed.textures,
            hasSkinning: true,
          };
        }
      } catch (err) {
        console.warn('[Remy Crowd GLB Parse Error] Using humanoid fallback:', err);
      }
    }

    const proc = ProceduralModels.createSimpleHumanoidPlayer();
    return {
      primitives: [proc.primitive],
      joints: proc.joints,
      clips: proc.allClips,
      textures: [],
      hasSkinning: true,
    };
  }

  async loadNpcGLB(arrayBuffer: ArrayBuffer, fileName = 'worker-woman-1.glb'): Promise<void> {
    if (this.isDeviceLost) return;
    const savedPos: [number, number, number] = [...this.playerController.position];
    const savedTheta = this.playerController.cameraTheta;
    const savedPhi = this.playerController.cameraPhi;
    const savedDist = this.playerController.cameraDistance;

    this.customNpcGLB = { buffer: arrayBuffer, name: fileName };
    await this.loadAnarchyWorld();

    if (this.playerController.entityId >= 0) {
      this.playerController.position = savedPos;
      this.playerController.cameraTheta = savedTheta;
      this.playerController.cameraPhi = savedPhi;
      this.playerController.rotationY = savedTheta + Math.PI;
      this.playerController.cameraDistance = savedDist;
    }
  }

  async loadPlayerGLB(arrayBuffer: ArrayBuffer, fileName = 'player.glb'): Promise<void> {
    if (this.isDeviceLost) return;
    const hasExistingPlayer = this.playerController.entityId >= 0;
    const savedPos: [number, number, number] = [...this.playerController.position];
    const savedTheta = this.playerController.cameraTheta;
    const savedPhi = this.playerController.cameraPhi;
    const savedDist = this.playerController.cameraDistance;
    const savedEnergy = this.playerController.energy;

    this.preferCubicPlayer = false;
    this.customPlayerGLB = { buffer: arrayBuffer, name: fileName };
    this.userLockedClip = false;
    await this.loadAnarchyWorld();

    if (hasExistingPlayer) {
      this.playerController.position = savedPos;
      this.playerController.cameraTheta = savedTheta;
      this.playerController.cameraPhi = savedPhi;
      this.playerController.rotationY = savedTheta + Math.PI;
      this.playerController.cameraDistance = savedDist;
      this.playerController.energy = savedEnergy;
    }
  }

  public async loadCubicCustomPlayer(): Promise<void> {
    if (this.isDeviceLost) return;
    const hasExistingPlayer = this.playerController.entityId >= 0;
    const savedPos: [number, number, number] = [...this.playerController.position];
    const savedTheta = this.playerController.cameraTheta;
    const savedPhi = this.playerController.cameraPhi;
    const savedDist = this.playerController.cameraDistance;
    const savedEnergy = this.playerController.energy;

    this.preferCubicPlayer = true;
    this.customPlayerGLB = null;
    this.userLockedClip = false;
    await this.loadAnarchyWorld();

    if (hasExistingPlayer) {
      this.playerController.position = savedPos;
      this.playerController.cameraTheta = savedTheta;
      this.playerController.cameraPhi = savedPhi;
      this.playerController.rotationY = savedTheta + Math.PI;
      this.playerController.cameraDistance = savedDist;
      this.playerController.energy = savedEnergy;
    }
  }

  async loadAnarchyWorld(): Promise<void> {
    if (this.isDeviceLost) return;

    this.entityManager.clear();
    this.animController.clear();
    this.npcAnimController.clear();
    this.citizenAnimController.clear();
    this.cubicAnimController.clear();
    this.renderer.clearDiffuseAtlas();
    this.renderer.waveFactor = 0.0;
    this.playerController.extraEntityIds = [];
    this.anarchyCrateMeshId = -1;
    this.anarchyCrateMatId = -1;
    this.anarchyBarrelMeshId = -1;
    this.anarchyBarrelMatId = -1;
    this.anarchyOctaCrateMeshId = -1;
    this.anarchyOctaCrateMatId = -1;
    this.anarchyConeMeshId = -1;
    this.anarchyConeMatId = -1;
    this.anarchyBinMeshId = -1;
    this.anarchyBinMatId = -1;
    this.loadedGeometryPrims = [];
    this.sharedAtlasImages = [];
    this.sharedAtlasMatRefs = [];
    this.userLockedClip = false;
    this.lastSmartCullModeKey = -99;
    this.lowFpsAccumSec = 0;
    this.highFpsAccumSec = 0;
    this.buildingFloorEntities = [];
    this.buildingBannerEntityIds = [-1, -1];
    this.groundSlabEntityId = -1;
    this.playerEntityIds = [];
    this.npcEntityIds = [];
    this.citizenAgents = [];
    this.policeOfficers = [];
    this.policeCarAgents = [];
    this.trafficCarAgents = [];
    this.semaphoreNodes = [];
    this.semaphoreGridLookup.fill(-1);
    this.semaphoreElapsed = 0;
    this.vehicleFireSlots = [];
    this.cctvNodes = [];
    this.citizenHasSkinning = false;
    this.citizenWalkClipName = null;
    this.citizenPhoneClipName = null;
    this.citizenPunchClipName = null;
    this.citizenRagdollAirClipName = null;
    this.citizenRagdollGroundClipName = null;
    this.citizenJointCount = 0;
    this.cubicHasSkinning = false;
    this.cubicJointCount = 0;
    this.cubicJointOffset = 0;
    this.citizenSimTime = 0;
    this.policeAlertActive = false;
    this.policeAlertTimer = 0;
    this.policeHideTotalSeconds = 0;
    this.policeSpotted = false;
    this.lastKnownPlayerX = 0;
    this.lastKnownPlayerY = 0;
    this.lastKnownPlayerZ = 25;
    this.policeWantedLevel = 0;
    this.policeDispatchCount = 0;
    this.policeCallerInfo = '';
    this.policeNearestDistMeters = 0;
    this.policeEtaSeconds = 0;
    this.policeLightbarTimer = 0;
    this.bigCrimeActive = false;
    this.policeSirenWarningActive = false;
    this.policeSirenCountdown = 0;
    this.isJailed = false;
    this.jailTimeLeft = 0;
    this.jailLocationName = '';
    this.jailReason = '';
    this.hasWeapon = false;
    this.weaponAmmo = 0;
    this.gunShopNearby = false;
    this.activePatrolCount = 2;
    this.pistolEntityId = -1;
    this.billboardScreenEntityIds = [];
    this.sirenAudioCooldown = 0;
    this.cityEntityIds = [];
    this.vehicles = [];
    this.playerController.activeVehicleIndex = -1;
    this.playerController.nearbyVehicleIndex = -1;
    this.npcHitTimer = 0;
    this.custodyStage = 'NONE';
    this.custodyCarIdx = -1;
    this.custodyOfficerIdx = -1;
    this.custodyEscortTimer = 0;
    this.custodyDriveTotalTimer = 0;
    this.custodyDistLeft = 0;
    this.offenseCount = 0;
    this.firstHooliganEligible = false;
    this.socialWorkActive = false;
    this.socialWorkCollected = 0;
    this.garbageNearby = false;
    this.nearestGarbageIdx = -1;
    this.garbageItems = [];
    this.policeJailGateEntityId = -1;
    this.policeJailGateOpenFactor = 1.0;
    this.cityLandmarks = [];
    this.animatedRideNodes = [];
    this.stadiumMatchSpec = null;
    this.stadiumPlayers = [];
    this.stadiumRagdollPoolOffsets = [];
    this.stadiumRagdollPoolOwner = [];
    this.minimapVehiclesBuf = [];
    this.stadiumSoccerBall = {
      entityId: -1,
      x: 350,
      y: 0.28,
      z: 68,
      vx: 0,
      vy: 0,
      vz: 0,
      rotX: 0,
      rotZ: 0,
      homeScore: 0,
      awayScore: 0,
      goalCooldown: 0,
    };

    const device = this.deviceManager.getDevice();

    // Pre-configure Day-Night cycle lighting BEFORE initial upload/render
    this.renderer.updateDayNightCycle(0);

    // Whole city around the 10-story business buildings: streets, parks, stadium, cemetery, luna park & suburbs
    {
      this.physics.setupDefaultBuildingPhysics();

      const buildingData = ProceduralModels.createSingleBuildingWithStairsAndElevator();
      const cityData = CityBuilder.buildWholeCity();
      this.cityLandmarks = cityData.landmarks;
      this.stadiumMatchSpec = cityData.stadiumMatch;
      this.minimapSnapshotBuf.landmarks = cityData.landmarks;
      this.gunShopCounterPos = [...cityData.gunShopCounterPos];
      this.policeJailCellPos = [...cityData.policeJailCellPos];
      this.physics.addCityColliders(cityData.colliders);
      this.physics.setColliderTrigger('City0_PoliceStation_JailGate', true);
      this.physics.setColliderTrigger('MaxPrison_JailGate', true);

      // Lightweight legal free online city vehicles (kept alongside all existing procedural sedans!)
      const autoOnlineCarDefs: {
        entryId: string;
        id: string;
        position: [number, number, number];
        rotationY: number;
      }[] = [
        { entryId: 'kenney-truck-red', id: 'online_kenney_red_pickup', position: [14.5, 0.06, 30.2], rotationY: -Math.PI * 0.5 },
        { entryId: 'babylon-vintage-coupe', id: 'online_babylon_coupe', position: [-24.0, 0.06, 37.8], rotationY: Math.PI * 0.5 },
        { entryId: 'kenney-truck-yellow', id: 'online_kenney_yellow_truck', position: [2.0, 0.06, 44.5], rotationY: -Math.PI * 0.5 },
        { entryId: 'khr-cesium-milk-truck', id: 'online_cesium_milk_truck', position: [36.0, 0.06, 30.2], rotationY: Math.PI * 0.5 },
        { entryId: 'kenney-truck-green', id: 'online_kenney_green_truck', position: [58.0, 0.06, -34.0], rotationY: -Math.PI * 0.5 },
        { entryId: 'kenney-truck-purple', id: 'online_kenney_purple_van', position: [-76.0, 0.06, 99.0], rotationY: Math.PI * 0.5 },
      ];

      interface LoadedOnlineCarSpec {
        id: string;
        name: string;
        position: [number, number, number];
        rotationY: number;
        primitives: ParsedGLBPrimitive[];
        localToGlobalTex: Map<number, number>;
      }

      const fetchAndParseOnlineCar = async (
        spec: (typeof autoOnlineCarDefs)[number]
      ): Promise<{ spec: (typeof autoOnlineCarDefs)[number]; entry: Free3DAssetEntry; parsed: GLBParseResult } | null> => {
        const entry = FREE_3D_ASSETS_CATALOG.find((a) => a.id === spec.entryId);
        if (!entry) return null;
        const buf = await this.tryFetchGLBWithTimeout(entry.glbUrl, 4000);
        if (!buf) return null;
        try {
          const parsed = GLBLoader.parse(buf, {
            normalizeToHeight: entry.targetHeightMeters,
            bakeRotateY: entry.bakeRotateY,
          });
          if (parsed.primitives.length === 0) return null;
          await GLBLoader.resolveExternalTextures(parsed, entry.glbUrl);
          let minX = Infinity, maxX = -Infinity, minY = Infinity, minZ = Infinity, maxZ = -Infinity;
          for (const prim of parsed.primitives) {
            for (let v = 0; v < prim.positions.length; v += 3) {
              const vx = prim.positions[v], vy = prim.positions[v + 1], vz = prim.positions[v + 2];
              if (vx < minX) minX = vx; if (vx > maxX) maxX = vx;
              if (vy < minY) minY = vy;
              if (vz < minZ) minZ = vz; if (vz > maxZ) maxZ = vz;
            }
          }
          const cx = Number.isFinite(minX) ? (minX + maxX) * 0.5 : 0;
          const offY = Number.isFinite(minY) ? minY : 0;
          const cz = Number.isFinite(minZ) ? (minZ + maxZ) * 0.5 : 0;
          const cleanPrims: ParsedGLBPrimitive[] = parsed.primitives.map((prim) => {
            const pArr = new Float32Array(prim.positions.length);
            for (let v = 0; v < prim.positions.length; v += 3) {
              pArr[v] = prim.positions[v] - cx;
              pArr[v + 1] = prim.positions[v + 1] - offY;
              pArr[v + 2] = prim.positions[v + 2] - cz;
            }
            return { ...prim, positions: pArr, joints: undefined, weights: undefined };
          });
          return { spec, entry, parsed: { ...parsed, primitives: cleanPrims } };
        } catch {
          return null;
        }
      };

      const [resolvedPlayer, resolvedNpc, fetchedOnlineCarsRaw, remyCitizenRig, bbNormalBytes, bbWantedBytes] = await Promise.all([
        this.resolveAnarchyPlayer(),
        this.resolveOfficeWorkerNPC(),
        Promise.all(autoOnlineCarDefs.map(fetchAndParseOnlineCar)),
        this.resolveRemyCitizenRig(),
        this.createBillboardCanvasTexture(false),
        this.createBillboardCanvasTexture(true),
      ]);
      const cubicCitizenRig = ProceduralModels.createCubicCustomCharacter();

      this.isCustomPlayerRig = resolvedPlayer.isCustomRig;
      this.activePlayerSourceLabel = resolvedPlayer.sourceLabel;
      this.activeNpcSourceLabel = resolvedNpc.sourceLabel;

      // Guarantee first 2 atlas tiles are reserved for Downtown Billboards (Normal + WANTED Poster)
      let bbNormalGlobalIdx = -1;
      let bbWantedGlobalIdx = -1;
      if (bbNormalBytes) {
        bbNormalGlobalIdx = this.sharedAtlasImages.length;
        this.sharedAtlasImages.push({ index: bbNormalGlobalIdx, bytes: bbNormalBytes, mimeType: 'image/png' });
      }
      if (bbWantedBytes) {
        bbWantedGlobalIdx = this.sharedAtlasImages.length;
        this.sharedAtlasImages.push({ index: bbWantedGlobalIdx, bytes: bbWantedBytes, mimeType: 'image/png' });
      }

      const playerLocalToGlobalTex = this.registerTexturesInSharedAtlas(
        resolvedPlayer.textures,
        resolvedPlayer.primitives
      );
      const npcLocalToGlobalTex = this.registerTexturesInSharedAtlas(
        resolvedNpc.textures,
        resolvedNpc.primitives
      );
      const citizenLocalToGlobalTex = this.registerTexturesInSharedAtlas(
        remyCitizenRig.textures,
        remyCitizenRig.primitives
      );

      const loadedOnlineCars: LoadedOnlineCarSpec[] = [];
      for (const item of fetchedOnlineCarsRaw) {
        if (!item) continue;
        const texMap = this.registerTexturesInSharedAtlas(item.parsed.textures, item.parsed.primitives);
        loadedOnlineCars.push({
          id: item.spec.id,
          name: item.entry.name,
          position: item.spec.position,
          rotationY: item.spec.rotationY,
          primitives: item.parsed.primitives,
          localToGlobalTex: texMap,
        });
      }

      if (this.isCustomPlayerRig) {
        const clips = resolvedPlayer.clips;
        this.playerWalkClipName =
          clips.find((c) => /walk|run|move/i.test(c.name))?.name ||
          clips.find((c) => /mixamo|armature/i.test(c.name))?.name ||
          clips[0]?.name ||
          '';
        this.playerIdleClipName =
          clips.find((c) => /idle|stand|breath/i.test(c.name))?.name || null;
        this.playerJumpClipName =
          clips.find((c) => /jump|air/i.test(c.name))?.name || null;
        this.playerPunchClipName =
          clips.find((c) => /punch|jab|hit|attack/i.test(c.name))?.name || null;
      } else {
        this.playerWalkClipName = 'Human_Walk_Cycle';
        this.playerIdleClipName = 'BVH_Idle_Mocap';
        this.playerJumpClipName = 'BVH_Jump_Mocap';
        this.playerPunchClipName = 'BVH_Punch_Mocap';
      }

      const groundGridMatId = this.entityManager.registerMaterial({
        baseColor: [0.16, 0.18, 0.17, 1.0], // Urban Ground District Terrain
        emissiveColor: [0, 0, 0, 0],
        roughness: 0.88,
        metallic: 0.05,
        ao: 1.0,
        alphaCutoff: 0.5,
        flags: 4,
      });

      const concreteMatId = this.entityManager.registerMaterial({
        baseColor: [0.24, 0.28, 0.35, 1.0], // Dark Slate Concrete
        emissiveColor: [0, 0, 0, 0],
        roughness: 0.70,
        metallic: 0.20,
        ao: 1.0,
        alphaCutoff: 0.5,
      });

      const glassMatId = this.entityManager.registerMaterial({
        baseColor: [0.12, 0.30, 0.42, 1.0], // Architectural Curtain Glass
        emissiveColor: [0.04, 0.14, 0.22, 0.45],
        roughness: 0.06,
        metallic: 0.92,
        ao: 1.0,
        alphaCutoff: 0.1,
      });

      const metalTrimMatId = this.entityManager.registerMaterial({
        baseColor: [0.13, 0.15, 0.20, 1.0], // Brushed Gunmetal Trim & Mullions
        emissiveColor: [0, 0, 0, 0],
        roughness: 0.36,
        metallic: 0.86,
        ao: 1.0,
        alphaCutoff: 0.5,
      });

      const interiorAccentMatId = this.entityManager.registerMaterial({
        baseColor: [0.64, 0.66, 0.70, 1.0], // Light Architectural Stone / Trim
        emissiveColor: [0, 0, 0, 0],
        roughness: 0.78,
        metallic: 0.06,
        ao: 1.0,
        alphaCutoff: 0.5,
      });

      const ceilingLightMatId = this.entityManager.registerMaterial({
        baseColor: [0.92, 0.96, 1.0, 1.0], // Linear LED Fixture
        emissiveColor: [0.65, 0.78, 0.92, 1.0],
        roughness: 0.20,
        metallic: 0.05,
        ao: 1.0,
        alphaCutoff: 0.5,
      });

      const furnitureMatId = this.entityManager.registerMaterial({
        baseColor: [0.45, 0.35, 0.25, 1.0], // Office Wood
        emissiveColor: [0, 0, 0, 0],
        roughness: 0.55,
        metallic: 0.05,
        ao: 1.0,
        alphaCutoff: 0.5,
      });

      const doorMatId = this.entityManager.registerMaterial({
        baseColor: [0.15, 0.70, 0.90, 0.9], // Tinted Glass Cyan
        emissiveColor: [0.05, 0.20, 0.30, 0.5],
        roughness: 0.25,
        metallic: 0.85,
        ao: 1.0,
        alphaCutoff: 0.5,
      });

      const elevatorMatId = this.entityManager.registerMaterial({
        baseColor: [0.90, 0.55, 0.15, 1.0], // Glowing Amber Platform
        emissiveColor: [0.35, 0.18, 0.05, 0.6],
        roughness: 0.35,
        metallic: 0.60,
        ao: 1.0,
        alphaCutoff: 0.5,
      });

      // Register per-primitive materials for the player character
      const defaultPlayerMatId = this.entityManager.registerMaterial({
        baseColor: [0.20, 0.38, 0.60, 1.0],
        emissiveColor: [0, 0, 0, 0],
        roughness: 0.52,
        metallic: 0.12,
        ao: 1.0,
        alphaCutoff: 0.5,
        flags: 0,
      });

      const playerPrimMatIds = this.registerTexturedPrimitivesMaterials(
        resolvedPlayer.primitives,
        playerLocalToGlobalTex,
        defaultPlayerMatId
      );

      const defaultNpcMatId = this.entityManager.registerMaterial({
        baseColor: [0.68, 0.24, 0.34, 1.0],
        emissiveColor: [0, 0, 0, 0],
        roughness: 0.52,
        metallic: 0.1,
        ao: 1.0,
        alphaCutoff: 0.5,
        flags: 0,
      });

      const npcPrimMatIds = this.registerTexturedPrimitivesMaterials(
        resolvedNpc.primitives,
        npcLocalToGlobalTex,
        defaultNpcMatId
      );

      // Register 10 scaled/tinted citizen outfit material variants + 1 Navy-Blue Police Uniform reusing Remy's diffuse atlas tile
      const registerTintedRemyMaterials = (tint: [number, number, number]): number[] =>
        remyCitizenRig.primitives.map((prim) => {
          const base = prim.material || {
            baseColor: [0.85, 0.85, 0.88, 1.0] as [number, number, number, number],
            emissiveColor: [0, 0, 0, 0] as [number, number, number, number],
            roughness: 0.56,
            metallic: 0.08,
            ao: 1.0,
            alphaCutoff: 0.5,
          };
          const globalTexIdx =
            prim.textureImageIndex !== undefined && prim.textureImageIndex !== null
              ? citizenLocalToGlobalTex.get(prim.textureImageIndex)
              : undefined;
          const matId = this.entityManager.registerMaterial({
            ...base,
            baseColor: [
              base.baseColor[0] * tint[0],
              base.baseColor[1] * tint[1],
              base.baseColor[2] * tint[2],
              base.baseColor[3],
            ],
            flags: globalTexIdx !== undefined ? 2 : 0,
          });
          if (globalTexIdx !== undefined) {
            this.sharedAtlasMatRefs.push({ matId, globalTexIdx });
          }
          return matId;
        });

      const citizenOutfitTints: [number, number, number][] = [
        [0.96, 0.38, 0.38], // Crimson Jacket
        [0.32, 0.86, 0.80], // Teal Casual
        [0.98, 0.76, 0.28], // Amber Sweater
        [0.68, 0.46, 0.96], // Violet Hoodie
        [0.36, 0.86, 0.50], // Emerald Coat
        [0.36, 0.58, 0.98], // Cobalt Denim
        [0.98, 0.54, 0.42], // Coral Shirt
        [0.96, 0.94, 0.88], // Ivory Cream
        [0.42, 0.46, 0.52], // Charcoal Street
        [0.90, 0.70, 0.26], // Mustard Gold
      ];
      const citizenOutfitMatLists: number[][] = citizenOutfitTints.map(registerTintedRemyMaterials);
      const policeOutfitMatList: number[] = registerTintedRemyMaterials([0.16, 0.30, 0.68]);

      const cubicJacketPalettes: [number, number, number][] = [
        [0.14, 0.78, 0.92], // Cyan Bomber
        [0.96, 0.44, 0.14], // Tangerine Street
        [0.18, 0.78, 0.46], // Emerald Hoodie
        [0.90, 0.18, 0.28], // Crimson Jacket
        [0.24, 0.48, 0.94], // Cobalt Track
        [0.96, 0.78, 0.16], // Varsity Gold
        [0.64, 0.34, 0.92], // Neon Violet
        [0.24, 0.28, 0.34], // Graphite Tech
        [0.52, 0.88, 0.22], // Lime Skate
        [0.92, 0.38, 0.68], // Magenta Retro
        [0.86, 0.60, 0.26], // Amber Workwear
        [0.90, 0.92, 0.96], // Frost White
      ];
      const cubicShoesMatId = this.entityManager.registerMaterial(cubicCitizenRig.primitives[0].material!);
      const cubicPantsMatId = this.entityManager.registerMaterial(cubicCitizenRig.primitives[1].material!);
      const cubicSkinMatId = this.entityManager.registerMaterial(cubicCitizenRig.primitives[3].material!);
      const cubicHairMatId = this.entityManager.registerMaterial(cubicCitizenRig.primitives[4].material!);
      const cubicOutfitMatLists: number[][] = cubicJacketPalettes.map((col) => {
        const jacketMatId = this.entityManager.registerMaterial({
          baseColor: [col[0], col[1], col[2], 1.0],
          emissiveColor: [0, 0, 0, 0],
          roughness: 0.54,
          metallic: 0.12,
          ao: 1.0,
          alphaCutoff: 0.5,
        });
        return [cubicShoesMatId, cubicPantsMatId, jacketMatId, cubicSkinMatId, cubicHairMatId];
      });

      const onlineCarMatLists = loadedOnlineCars.map((car) =>
        this.registerTexturedPrimitivesMaterials(
          car.primitives,
          car.localToGlobalTex,
          concreteMatId
        )
      );

      this.billboardNormalMatId = this.entityManager.registerMaterial({
        baseColor: bbNormalGlobalIdx >= 0 ? [1.0, 1.0, 1.0, 1.0] : [0.12, 0.24, 0.44, 1.0],
        emissiveColor: bbNormalGlobalIdx >= 0 ? [0.18, 0.24, 0.30, 0.45] : [0.05, 0.14, 0.25, 0.5],
        roughness: 0.45,
        metallic: 0.05,
        ao: 1.0,
        alphaCutoff: 0.0,
        flags: bbNormalGlobalIdx >= 0 ? 2 : 0,
      });
      if (bbNormalGlobalIdx >= 0) {
        this.sharedAtlasMatRefs.push({ matId: this.billboardNormalMatId, globalTexIdx: bbNormalGlobalIdx });
      }

      this.billboardWantedMatId = this.entityManager.registerMaterial({
        baseColor: bbWantedGlobalIdx >= 0 ? [1.0, 1.0, 1.0, 1.0] : [0.88, 0.14, 0.14, 1.0],
        emissiveColor: bbWantedGlobalIdx >= 0 ? [0.42, 0.14, 0.12, 0.65] : [0.65, 0.08, 0.08, 0.9],
        roughness: 0.38,
        metallic: 0.05,
        ao: 1.0,
        alphaCutoff: 0.0,
        flags: bbWantedGlobalIdx >= 0 ? 2 : 0,
      });
      if (bbWantedGlobalIdx >= 0) {
        this.sharedAtlasMatRefs.push({ matId: this.billboardWantedMatId, globalTexIdx: bbWantedGlobalIdx });
      }

      // Build shared GPU diffuse atlas combining Billboards + Player + NPC + Remy Crowd + Online Cars textures
      await this.rebuildSharedDiffuseAtlas();

      const textMatId = this.entityManager.registerMaterial({
        baseColor: [0.95, 0.75, 0.15, 1.0], // Glowing Gold 3D Text
        emissiveColor: [0.45, 0.30, 0.05, 0.8],
        roughness: 0.25,
        metallic: 0.85,
        ao: 1.0,
        alphaCutoff: 0.5,
      });

      const btnUpMatId = this.entityManager.registerMaterial({
        baseColor: [0.1, 0.9, 0.4, 1.0], // Emerald Green Up
        emissiveColor: [0.05, 0.4, 0.15, 0.8],
        roughness: 0.2,
        metallic: 0.8,
        ao: 1.0,
        alphaCutoff: 0.5,
      });

      const btnDownMatId = this.entityManager.registerMaterial({
        baseColor: [0.9, 0.1, 0.2, 1.0], // Ruby Red Down / Call
        emissiveColor: [0.4, 0.05, 0.1, 0.8],
        roughness: 0.2,
        metallic: 0.8,
        ao: 1.0,
        alphaCutoff: 0.5,
      });

      // Generate 3D Text Primitive for Floor Labels
      const floorLabelMeshes: ParsedGLBPrimitive[] = [];
      for (let k = 0; k <= 10; k++) {
        floorLabelMeshes.push(
          ProceduralModels.create3DTextMesh(`FLOOR ${k}`, 0.45, 0.08, `3D_Text_Floor_${k}`)
        );
      }

      // Generate Moveable Physics Primitives & Mid-Level Convex Props
      const cratePrim = ProceduralModels.createPhysicsCrate(0.9);
      const barrelPrim = ProceduralModels.createPhysicsBarrel(0.38, 1.05, 12);
      const octaCratePrim = ProceduralModels.createConvexOctaCrate(0.9);
      const conePrim = ProceduralModels.createConvexHazardCone(0.34, 0.88);
      const binPrim = ProceduralModels.createConvexOfficeBin(0.30, 0.72);

      const regPropMat = (prim: ParsedGLBPrimitive) =>
        this.entityManager.registerMaterial(
          prim.material ?? {
            baseColor: [0.76, 0.48, 0.20, 1.0],
            emissiveColor: [0.04, 0.02, 0.0, 0.15],
            roughness: 0.55,
            metallic: 0.2,
            ao: 1.0,
            alphaCutoff: 0.5,
          }
        );

      const crateMatId = regPropMat(cratePrim);
      const barrelMatId = regPropMat(barrelPrim);
      const octaCrateMatId = regPropMat(octaCratePrim);
      const coneMatId = regPropMat(conePrim);
      const binMatId = regPropMat(binPrim);
      this.anarchyCrateMatId = crateMatId;
      this.anarchyBarrelMatId = barrelMatId;
      this.anarchyOctaCrateMatId = octaCrateMatId;
      this.anarchyConeMatId = coneMatId;
      this.anarchyBinMatId = binMatId;

      // Register Player Skeleton & Clips (starts at joint index 0)
      const jointOffset = this.animController.registerSkeleton(resolvedPlayer.joints);
      for (const clip of resolvedPlayer.clips) {
        this.animController.addClip(clip);
      }
      if (this.animController.clips.length > 0) {
        if (this.playerWalkClipName) {
          this.animController.playClipByName(this.playerWalkClipName, true);
        } else {
          this.animController.playClip(0, true);
        }
      }

      // Register Isolated NPC Skeleton & Clips (starts at npcJointOffset)
      this.npcJointOffset = this.animController.joints.length;
      this.npcHasSkinning = resolvedNpc.hasSkinning && resolvedNpc.joints.length > 0;
      if (this.npcHasSkinning) {
        this.npcAnimController.registerSkeleton(resolvedNpc.joints);
        for (const clip of resolvedNpc.clips) {
          this.npcAnimController.addClip(clip);
        }
        this.entityManager.totalJointsCount = this.npcJointOffset + this.npcAnimController.joints.length;
        this.npcAnimController.writeBindPoseTo(this.entityManager.jointMatrices, this.npcJointOffset);

        const clips = resolvedNpc.clips;
        const explicitHit = clips.find((c) => /punch|hit|react|slap|impact|hurt/i.test(c.name))?.name || null;
        const explicitIdle = clips.find((c) => /sit|idle|desk|breath/i.test(c.name))?.name || null;

        if (explicitHit) {
          this.npcHitClipName = explicitHit;
          this.npcIdleClipName = explicitIdle;
        } else if (clips.length === 1) {
          // Single-clip Mixamo sitting-punched export (e.g. "mixamo.com"): frame 0 is calm sitting, full clip is recoil
          this.npcHitClipName = clips[0].name;
          this.npcIdleClipName = null;
        } else {
          this.npcIdleClipName = explicitIdle || clips[0]?.name || null;
          this.npcHitClipName = clips.find((c) => c.name !== this.npcIdleClipName)?.name || clips[0]?.name || null;
        }
        const hitClipObj = clips.find((c) => c.name === this.npcHitClipName);
        this.npcHitDuration = hitClipObj?.duration && hitClipObj.duration > 0.1 ? hitClipObj.duration : 0.9;
      } else {
        this.npcIdleClipName = null;
        this.npcHitClipName = null;
      }

      // Register 6 Shared Remy Tracks + 28 Remy Ragdoll Slots (18 citizens + 10 officers)
      this.citizenJointOffset = this.npcJointOffset + this.npcAnimController.joints.length;
      let nextJointFree = this.citizenJointOffset;
      if (remyCitizenRig.hasSkinning && remyCitizenRig.joints.length > 0) {
        this.citizenHasSkinning = true;
        this.citizenJointCount = remyCitizenRig.joints.length;
        this.citizenAnimController.registerSkeleton(remyCitizenRig.joints);
        for (const clip of remyCitizenRig.clips) {
          this.citizenAnimController.addClip(clip);
        }
        const ragdollReserveSlots = 34; // 18 Remy street citizens + 10 police officers + 6 pooled Stadium footballers
        nextJointFree = this.citizenJointOffset + (this.citizenTrackCount + ragdollReserveSlots) * this.citizenJointCount;
        this.entityManager.totalJointsCount = Math.min(this.entityManager.maxJoints, nextJointFree);
        for (let t = 0; t < this.citizenTrackCount; t++) {
          const trackOff = this.citizenJointOffset + t * this.citizenJointCount;
          if (trackOff + this.citizenJointCount <= this.entityManager.maxJoints) {
            this.citizenAnimController.writeBindPoseTo(this.entityManager.jointMatrices, trackOff);
          }
        }
        this.citizenWalkClipName =
          remyCitizenRig.clips.find((c) => /walk|run|move/i.test(c.name))?.name ||
          remyCitizenRig.clips[0]?.name ||
          null;
        this.citizenPhoneClipName =
          remyCitizenRig.clips.find((c) => /phone|call/i.test(c.name))?.name ||
          this.citizenWalkClipName;
        this.citizenPunchClipName =
          remyCitizenRig.clips.find((c) => /punch|jab|hit|attack/i.test(c.name))?.name ||
          this.citizenWalkClipName;
        this.citizenRagdollAirClipName =
          remyCitizenRig.clips.find((c) => /ragdoll_airborne/i.test(c.name))?.name ||
          remyCitizenRig.clips.find((c) => /jump/i.test(c.name))?.name ||
          this.citizenWalkClipName;
        this.citizenRagdollGroundClipName =
          remyCitizenRig.clips.find((c) => /ragdoll_ground/i.test(c.name))?.name ||
          this.citizenRagdollAirClipName;
      }

      // Register 6 Shared Cubic Character Tracks + 12 Cubic Ragdoll Slots (5 joints/slot = 90 joints total!)
      this.cubicJointOffset = nextJointFree;
      this.cubicJointCount = cubicCitizenRig.joints.length;
      if (this.cubicJointCount > 0) {
        this.cubicHasSkinning = true;
        this.cubicAnimController.registerSkeleton(cubicCitizenRig.joints);
        for (const clip of cubicCitizenRig.clips) {
          this.cubicAnimController.addClip(clip);
        }
        const cubicTotalNeeded = this.cubicJointOffset + (this.cubicTrackCount + 12) * this.cubicJointCount;
        this.entityManager.totalJointsCount = Math.min(this.entityManager.maxJoints, Math.max(this.entityManager.totalJointsCount, cubicTotalNeeded));
        for (let t = 0; t < this.cubicTrackCount; t++) {
          const trackOff = this.cubicJointOffset + t * this.cubicJointCount;
          if (trackOff + this.cubicJointCount <= this.entityManager.maxJoints) {
            this.cubicAnimController.writeBindPoseTo(this.entityManager.jointMatrices, trackOff);
          }
        }
      }

      // Queue ALL Geometries & Register Meshes in exact synchronized order
      const pendingMeshes: { prim: ParsedGLBPrimitive; name: string; boundingRadius: number; hasSkinning?: boolean }[] = [];
      const queueMesh = (prim: ParsedGLBPrimitive, name: string, boundingRadius: number, hasSkinning = false): number => {
        const idx = pendingMeshes.length;
        pendingMeshes.push({ prim, name, boundingRadius, hasSkinning });
        return idx;
      };

      const groundMeshId = queueMesh(buildingData.groundSlabMesh, 'Massive_Ground_Mesh', 5000.0);

      // Per-floor skyscraper meshes (0..9 stories + 10 rooftop)
      const floorMeshSpecs = buildingData.floors.map((fl) => ({
        floor: fl.floor,
        buildingMeshId: fl.buildingMesh ? queueMesh(fl.buildingMesh, `Skyscraper_S${fl.floor}_Building`, 32.0) : -1,
        metalTrimMeshId: fl.metalTrimMesh ? queueMesh(fl.metalTrimMesh, `Skyscraper_S${fl.floor}_MetalTrim`, 32.0) : -1,
        interiorAccentMeshId: fl.interiorAccentMesh
          ? queueMesh(fl.interiorAccentMesh, `Skyscraper_S${fl.floor}_InteriorAccent`, 32.0)
          : -1,
        ceilingLightMeshId: fl.ceilingLightMesh
          ? queueMesh(fl.ceilingLightMesh, `Skyscraper_S${fl.floor}_CeilingLights`, 32.0)
          : -1,
        officeMeshId: fl.officeMesh ? queueMesh(fl.officeMesh, `Skyscraper_S${fl.floor}_Office`, 32.0) : -1,
        windowMeshId: fl.windowMesh ? queueMesh(fl.windowMesh, `Skyscraper_S${fl.floor}_Windows`, 32.0) : -1,
      }));

      const floorButtonMeshId = queueMesh(buildingData.floorButtonMesh, 'Floor_Call_Button_Mesh', 0.5);
      const doorLeftMeshId = queueMesh(buildingData.doorLeftMesh, 'Door_Left_Mesh', 5.0);
      const doorRightMeshId = queueMesh(buildingData.doorRightMesh, 'Door_Right_Mesh', 5.0);
      const elevatorMeshId = queueMesh(buildingData.elevatorMesh, 'Elevator_Cab_Mesh', 5.0);
      const btnUpMeshId = queueMesh(buildingData.btnUpMesh, 'Elevator_Btn_UP_Mesh', 1.0);
      const btnDownMeshId = queueMesh(buildingData.btnDownMesh, 'Elevator_Btn_DOWN_Mesh', 1.0);
      const bannerMeshId = queueMesh(buildingData.bannerMesh, 'Banner_Text_Mesh', 10.0);

      const playerMeshIds: number[] = resolvedPlayer.primitives.map((p, pIdx) =>
        queueMesh(
          p,
          p.name || `Player_Part_${pIdx}`,
          p.boundingRadius || 2.0,
          resolvedPlayer.isCustomRig || !!(p.joints && p.joints.length > 0)
        )
      );

      const npcMeshIds: number[] = resolvedNpc.primitives.map((p, pIdx) =>
        queueMesh(
          p,
          p.name || `Worker_Woman_Part_${pIdx}`,
          p.boundingRadius || 1.8,
          this.npcHasSkinning || !!(p.joints && p.joints.length > 0)
        )
      );

      const floorLabelMeshIds: number[] = floorLabelMeshes.map((prim, k) =>
        queueMesh(prim, `3D_Text_Floor_${k}`, 5.0)
      );

      const crateMeshId = queueMesh(cratePrim, 'Moveable_Physics_Crate', cratePrim.boundingRadius || 0.9);
      this.anarchyCrateMeshId = crateMeshId;
      const barrelMeshId = queueMesh(barrelPrim, 'Moveable_Physics_Barrel', barrelPrim.boundingRadius || 0.7);
      this.anarchyBarrelMeshId = barrelMeshId;
      const octaCrateMeshId = queueMesh(octaCratePrim, 'Moveable_Convex_OctaCrate', octaCratePrim.boundingRadius || 0.9);
      this.anarchyOctaCrateMeshId = octaCrateMeshId;
      const coneMeshId = queueMesh(conePrim, 'Moveable_Convex_HazardCone', conePrim.boundingRadius || 0.7);
      this.anarchyConeMeshId = coneMeshId;
      const binMeshId = queueMesh(binPrim, 'Moveable_Convex_OfficeBin', binPrim.boundingRadius || 0.6);
      this.anarchyBinMeshId = binMeshId;

      const cityMatMap = new Map<string, number>();
      for (const mDef of cityData.materials) {
        cityMatMap.set(mDef.key, this.entityManager.registerMaterial(mDef.material));
      }
      const cityMeshMap = new Map<string, number>();
      for (const meshDef of cityData.meshes) {
        cityMeshMap.set(
          meshDef.key,
          queueMesh(meshDef.prim, `City_${meshDef.key}`, meshDef.boundingRadius)
        );
      }

      const citizenMeshIds: number[] = remyCitizenRig.primitives.map((p, pIdx) =>
        queueMesh(p, p.name || `Remy_Citizen_Part_${pIdx}`, 1.9, true)
      );

      const cubicMeshIds: number[] = cubicCitizenRig.primitives.map((p, pIdx) =>
        queueMesh(p, p.name || `Cubic_Citizen_Part_${pIdx}`, 1.9, true)
      );

      const onlineCarMeshIdLists: number[][] = loadedOnlineCars.map((car) =>
        car.primitives.map((p, pIdx) =>
          queueMesh(p, `${car.id}_Part_${pIdx}`, 3.5, false)
        )
      );

      this.loadedGeometryPrims = pendingMeshes.map((m) => m.prim);
      this.uploadGeometries(this.loadedGeometryPrims);

      let vOffset = 0;
      let iOffset = 0;
      for (const m of pendingMeshes) {
        const vCount = Math.floor(m.prim.positions.length / 3);
        this.entityManager.registerMesh({
          name: m.name,
          firstIndex: iOffset,
          indexCount: m.prim.indices.length,
          baseVertex: vOffset,
          vertexCount: vCount,
          boundingRadius: m.boundingRadius,
          hasSkinning: !!m.hasSkinning,
          hasMorphTargets: false,
          morphTargetCount: 0,
        });
        vOffset += vCount;
        iOffset += m.prim.indices.length;
      }

      // Add Entities
      const groundMat = Mat4.create();
      Mat4.fromTranslation([0, 0, 0], groundMat);
      this.groundSlabEntityId = this.entityManager.addEntity({
        meshId: groundMeshId,
        materialId: groundGridMatId,
        worldMatrix: groundMat,
        sphereCenter: [0, 0, 0, 5000.0],
        flags: 1,
        name: 'Massive_Ground_Slab',
      });

      // Spawn Whole City Entities (streets, sidewalks, streetlamps, mid-rises, small houses, living houses, gas stations)
      const cityRotMat = Mat4.create();
      for (const pl of cityData.placements) {
        const meshId = cityMeshMap.get(pl.meshKey);
        if (meshId === undefined) continue;
        const matId = pl.materialKey ? (cityMatMap.get(pl.materialKey) ?? concreteMatId) : concreteMatId;
        const halfAngle = pl.rotationY * 0.5;
        Mat4.fromTranslationRotationScale(
          pl.position,
          [0, Math.sin(halfAngle), 0, Math.cos(halfAngle)],
          pl.scale ?? [1, 1, 1],
          cityRotMat
        );
        const cEntId = this.entityManager.addEntity({
          meshId,
          materialId: matId,
          worldMatrix: cityRotMat,
          sphereCenter: [pl.position[0], pl.position[1], pl.position[2], pl.sphereRadius],
          flags: 1,
          name: pl.name,
        });
        if (cEntId >= 0) {
          this.cityEntityIds.push(cEntId);
          if (pl.animTag) {
            const piv = pl.animPivot ?? pl.position;
            this.animatedRideNodes.push({
              entityId: cEntId,
              tag: pl.animTag,
              pivotX: piv[0],
              pivotY: piv[1],
              pivotZ: piv[2],
              phase: pl.animPhase ?? 0,
              sphereRadius: pl.sphereRadius,
            });
          }
        }
      }

      // Spawn High-Altitude Drifting 3D Sky Clouds (flags: 5 = visible + bypass radial distance cull)
      for (let clIdx = 0; clIdx < cityData.clouds.length; clIdx++) {
        const cl = cityData.clouds[clIdx];
        const meshId = cityMeshMap.get(cl.meshKey);
        if (meshId === undefined) continue;
        const matId = cityMatMap.get('cloud_sky') ?? interiorAccentMatId;
        const halfA = cl.rotationY * 0.5;
        const sinH = Math.sin(halfA);
        const cosH = Math.cos(halfA);
        Mat4.fromTRSValues(cl.x, cl.y, cl.z, 0, sinH, 0, cosH, cl.scaleX, cl.scaleY, cl.scaleZ, this.tempCloudMat);
        const clEntId = this.entityManager.addEntity({
          meshId,
          materialId: matId,
          worldMatrix: this.tempCloudMat,
          sphereCenter: [cl.x, cl.y, cl.z, cl.radius],
          flags: 5,
          name: cl.name,
        });
        if (clEntId >= 0) {
          this.cityEntityIds.push(clEntId);
          this.cloudNodes.push({
            entityId: clEntId,
            x: cl.x,
            y: cl.y,
            z: cl.z,
            scaleX: cl.scaleX,
            scaleY: cl.scaleY,
            scaleZ: cl.scaleZ,
            sinH,
            cosH,
            speed: cl.speed,
            radius: cl.radius,
          });
        }
      }

      // Spawn Driveable Cars with multi-part meshes & live vehicle colliders
      const carPartDefs: { meshKey: string; matKey?: string; suffix: string }[] = [
        { meshKey: 'car_body', suffix: 'Body' },
        { meshKey: 'car_glass', matKey: 'car_glass_tint', suffix: 'Glass' },
        { meshKey: 'car_tires', matKey: 'car_rubber_tire', suffix: 'Tires' },
        { meshKey: 'car_rims', matKey: 'car_chrome_alloy', suffix: 'Rims' },
        { meshKey: 'car_headlights', matKey: 'car_headlight', suffix: 'Headlights' },
        { meshKey: 'car_taillights', matKey: 'car_taillight', suffix: 'Taillights' },
      ];
      for (const carSpec of cityData.cars) {
        const halfAngle = carSpec.rotationY * 0.5;
        Mat4.fromTranslationRotationScale(
          carSpec.position,
          [0, Math.sin(halfAngle), 0, Math.cos(halfAngle)],
          [1, 1, 1],
          cityRotMat
        );
        const entIds: number[] = [];
        for (const part of carPartDefs) {
          const meshId = cityMeshMap.get(part.meshKey);
          if (meshId === undefined) continue;
          const matId = cityMatMap.get(part.matKey ?? carSpec.paintMat) ?? concreteMatId;
          const entId = this.entityManager.addEntity({
            meshId,
            materialId: matId,
            worldMatrix: cityRotMat,
            sphereCenter: [carSpec.position[0], carSpec.position[1], carSpec.position[2], 3.2],
            flags: 1,
            name: `${carSpec.name}_${part.suffix}`,
          });
          if (entId >= 0) {
            entIds.push(entId);
            this.cityEntityIds.push(entId);
          }
        }
        const colliderId = `veh_col_${carSpec.id}`;
        this.physics.addBoxCollider({
          id: colliderId,
          name: carSpec.name,
          center: [carSpec.position[0], carSpec.position[1] + 0.65, carSpec.position[2]],
          size: [2.22, 0.65, 1.02],
          category: 'floor',
        });
        this.physics.updateVehicleCollider(
          colliderId,
          carSpec.position[0],
          carSpec.position[1],
          carSpec.position[2],
          carSpec.rotationY
        );
        const vehicleIdx = this.vehicles.length;
        const vehicle: DriveableVehicle = {
          id: carSpec.id,
          name: carSpec.name,
          position: [...carSpec.position],
          rotationY: carSpec.rotationY,
          speed: 0,
          velX: 0,
          velZ: 0,
          angularVelY: 0,
          tiltX: 0,
          tiltZ: 0,
          steerAngle: 0,
          health: 100,
          maxHealth: 100,
          impactCooldown: 0,
          entityIds: entIds,
          colliderId,
        };
        this.vehicles.push(vehicle);
        this.physics.registerVehicle(vehicle);

        if (carSpec.isTraffic) {
          const tAxis: 'x' | 'z' = carSpec.trafficAxis ?? (Math.abs(Math.sin(carSpec.rotationY)) > 0.7 ? 'x' : 'z');
          const tDir: 1 | -1 =
            carSpec.trafficDir ??
            ((tAxis === 'x' ? Math.sin(carSpec.rotationY) : Math.cos(carSpec.rotationY)) >= 0 ? 1 : -1);
          const lane = tAxis === 'x' ? carSpec.position[2] : carSpec.position[0];
          this.trafficCarAgents.push({
            vehicle,
            vehicleIndex: vehicleIdx,
            patrolAxis: tAxis,
            laneCoord: lane,
            patrolDir: tDir,
            speed: 9.8 + (this.trafficCarAgents.length % 4) * 0.85,
            lastIntersectionKey: -1,
            turnCooldown: 0,
            turnSeed: ((this.trafficCarAgents.length + 7) * 2654435761) >>> 0,
            stunTimer: 0,
            prevHealth: 100,
            stuckTimer: 0,
            lastSampleX: carSpec.position[0],
            lastSampleZ: carSpec.position[2],
          });
        }
      }

      // Pre-allocate 16 Pooled Burning Fire + Rising Smoke Plumes for Wrecked Cars (zero alloc)
      const fireCoreMeshId = cityMeshMap.get('wreck_fire_core');
      const fireSmokeMeshId = cityMeshMap.get('wreck_fire_smoke');
      const fireCoreMatId = cityMatMap.get('wreck_fire_mat') ?? btnDownMatId;
      const fireSmokeMatId = cityMatMap.get('wreck_smoke_mat') ?? concreteMatId;
      if (fireCoreMeshId !== undefined && fireSmokeMeshId !== undefined) {
        Mat4.fromTranslation([0, -60, 0], cityRotMat);
        for (let fs = 0; fs < 16; fs++) {
          const coreEntityId = this.entityManager.addEntity({
            meshId: fireCoreMeshId,
            materialId: fireCoreMatId,
            worldMatrix: cityRotMat,
            sphereCenter: [0, -60, 0, 2.2],
            flags: 0,
            name: `Wreck_Fire_Core_${fs}`,
          });
          const smokeEntityId = this.entityManager.addEntity({
            meshId: fireSmokeMeshId,
            materialId: fireSmokeMatId,
            worldMatrix: cityRotMat,
            sphereCenter: [0, -60, 0, 3.0],
            flags: 0,
            name: `Wreck_Fire_Smoke_${fs}`,
          });
          if (coreEntityId >= 0) this.cityEntityIds.push(coreEntityId);
          if (smokeEntityId >= 0) this.cityEntityIds.push(smokeEntityId);
          this.vehicleFireSlots.push({ coreEntityId, smokeEntityId, active: false });
        }
      }

      // Spawn 15 Police Interceptor Patrol Cars (driveable, collidable, patrol lanes & chase/block criminals!)
      const policePartDefs: { meshKey: string; matKey: string; suffix: string; isRed?: boolean; isBlue?: boolean }[] = [
        { meshKey: 'car_body', matKey: 'police_black', suffix: 'Body' },
        { meshKey: 'police_doors_roof', matKey: 'police_white', suffix: 'WhiteTrim' },
        { meshKey: 'car_glass', matKey: 'car_glass_tint', suffix: 'Glass' },
        { meshKey: 'car_tires', matKey: 'car_rubber_tire', suffix: 'Tires' },
        { meshKey: 'car_rims', matKey: 'car_chrome_alloy', suffix: 'Rims' },
        { meshKey: 'car_headlights', matKey: 'car_headlight', suffix: 'Headlights' },
        { meshKey: 'car_taillights', matKey: 'car_taillight', suffix: 'Taillights' },
        { meshKey: 'police_bar_red', matKey: 'police_light_red', suffix: 'LightbarRed', isRed: true },
        { meshKey: 'police_bar_blue', matKey: 'police_light_blue', suffix: 'LightbarBlue', isBlue: true },
      ];
      for (let pIdx = 0; pIdx < cityData.policeCars.length; pIdx++) {
        const carSpec = cityData.policeCars[pIdx];
        const halfAngle = carSpec.rotationY * 0.5;
        Mat4.fromTranslationRotationScale(
          carSpec.position,
          [0, Math.sin(halfAngle), 0, Math.cos(halfAngle)],
          [1, 1, 1],
          cityRotMat
        );
        const entIds: number[] = [];
        let barRedEntityId = -1;
        let barBlueEntityId = -1;
        for (const part of policePartDefs) {
          const meshId = cityMeshMap.get(part.meshKey);
          if (meshId === undefined) continue;
          const matId = cityMatMap.get(part.matKey) ?? concreteMatId;
          const entId = this.entityManager.addEntity({
            meshId,
            materialId: matId,
            worldMatrix: cityRotMat,
            sphereCenter: [carSpec.position[0], carSpec.position[1], carSpec.position[2], 3.2],
            flags: 1,
            name: `${carSpec.name}_${part.suffix}`,
          });
          if (entId >= 0) {
            entIds.push(entId);
            this.cityEntityIds.push(entId);
            if (part.isRed) barRedEntityId = entId;
            if (part.isBlue) barBlueEntityId = entId;
          }
        }
        const colliderId = `veh_col_${carSpec.id}`;
        this.physics.addBoxCollider({
          id: colliderId,
          name: carSpec.name,
          center: [carSpec.position[0], carSpec.position[1] + 0.65, carSpec.position[2]],
          size: [2.22, 0.65, 1.02],
          category: 'floor',
        });
        this.physics.updateVehicleCollider(
          colliderId,
          carSpec.position[0],
          carSpec.position[1],
          carSpec.position[2],
          carSpec.rotationY
        );
        const vehicleIndex = this.vehicles.length;
        const vehicle: DriveableVehicle = {
          id: carSpec.id,
          name: carSpec.name,
          position: [...carSpec.position],
          rotationY: carSpec.rotationY,
          speed: 0,
          velX: 0,
          velZ: 0,
          angularVelY: 0,
          tiltX: 0,
          tiltZ: 0,
          steerAngle: 0,
          health: 100,
          maxHealth: 100,
          impactCooldown: 0,
          entityIds: entIds,
          colliderId,
        };
        this.vehicles.push(vehicle);
        this.physics.registerVehicle(vehicle);

        const isXPatrol = Math.abs(Math.sin(carSpec.rotationY)) > 0.7;
        const laneCoord = isXPatrol ? carSpec.position[2] : carSpec.position[0];
        this.policeCarAgents.push({
          vehicle,
          vehicleIndex,
          barRedEntityId,
          barBlueEntityId,
          patrolAxis: isXPatrol ? 'x' : 'z',
          laneCoord,
          patrolDir: isXPatrol
            ? Math.sin(carSpec.rotationY) >= 0 ? 1 : -1
            : Math.cos(carSpec.rotationY) >= 0 ? 1 : -1,
          minCoord: isXPatrol ? -224 : -174,
          maxCoord: isXPatrol ? 288 : 244,
          patrolSpeed: 10.5 + (pIdx % 4) * 1.1,
          pursuitSpeed: 18.0 + (pIdx % 3) * 1.6,
          evadeTimer: 0,
          evadeSign: (pIdx % 2 === 0 ? 1 : -1),
          patrolTurnCooldown: 0,
          ramCooldown: 0,
          dispatched: false,
          deployedThisAlert: false,
          sector: carSpec.sector ?? 'SOUTH',
          alwaysPatrol: !!carSpec.alwaysPatrol,
          homeX: carSpec.position[0],
          homeY: carSpec.position[1],
          homeZ: carSpec.position[2],
          homeRotY: carSpec.rotationY,
          blockedTimer: 0,
          loopSampleX: carSpec.position[0],
          loopSampleZ: carSpec.position[2],
          loopWindowTimer: 0,
          loopCumYaw: 0,
          lastTrackYaw: carSpec.rotationY,
          loopEscapeTimer: 0,
          loopBreakTargetX: carSpec.position[0],
          loopBreakTargetZ: carSpec.position[2],
          forceDirectTarget: false,
          lastIntersectionKey: -1,
          patrolTurnSeed: ((pIdx + 1) * 2654435761) >>> 0,
        });
      }

      // Spawn Lockable Holding Cell Gate (Police Station — starts slid open until arrest/lockup)
      const policeGateMeshId = cityMeshMap.get('police_jail_gate');
      const prisonBarsMatId = cityMatMap.get('prison_bars') ?? metalTrimMatId;
      if (policeGateMeshId !== undefined) {
        const openGateX = -11 - 2.15 * this.policeJailGateOpenFactor;
        Mat4.fromTranslation([openGateX, 0, 82], cityRotMat);
        const pgEntId = this.entityManager.addEntity({
          meshId: policeGateMeshId,
          materialId: prisonBarsMatId,
          worldMatrix: cityRotMat,
          sphereCenter: [-18, 1.8, 79.8, 3.5],
          flags: 1,
          name: 'City0_PoliceStation_JailGate_Mesh',
        });
        if (pgEntId >= 0) {
          this.cityEntityIds.push(pgEntId);
          this.policeJailGateEntityId = pgEntId;
        }
      }

      // Spawn Periphery & Rear-Alley Collectable Garbage Piles
      const bagMeshId = cityMeshMap.get('garbage_bag_pile');
      const cratePileMeshId = cityMeshMap.get('garbage_crate_pile');
      const bagMatId = cityMatMap.get('garbage_bag') ?? concreteMatId;
      const cardboardMatId = cityMatMap.get('garbage_cardboard') ?? concreteMatId;
      for (let gIdx = 0; gIdx < cityData.garbageSpawns.length; gIdx++) {
        const g = cityData.garbageSpawns[gIdx];
        const mId = g.kind === 'bag' ? bagMeshId : cratePileMeshId;
        const gMat = g.kind === 'bag' ? bagMatId : cardboardMatId;
        if (mId === undefined) continue;
        Mat4.fromTranslation(g.position, cityRotMat);
        const gEntId = this.entityManager.addEntity({
          meshId: mId,
          materialId: gMat,
          worldMatrix: cityRotMat,
          sphereCenter: [g.position[0], g.position[1] + 0.3, g.position[2], 1.3],
          flags: 1,
          name: g.name,
        });
        if (gEntId >= 0) {
          this.cityEntityIds.push(gEntId);
          this.garbageItems.push({
            id: g.id,
            name: g.name,
            entityId: gEntId,
            x: g.position[0],
            y: g.position[1],
            z: g.position[2],
            collected: false,
          });
        }
      }

      // Spawn Downtown Billboards (dynamic material switches to WANTED poster on Big Crime!)
      const bbScreenMeshId = cityMeshMap.get('billboard_screen');
      if (bbScreenMeshId !== undefined) {
        for (let i = 0; i < cityData.billboards.length; i++) {
          const bb = cityData.billboards[i];
          const halfAngle = bb.rotationY * 0.5;
          Mat4.fromTranslationRotationScale(
            bb.position,
            [0, Math.sin(halfAngle), 0, Math.cos(halfAngle)],
            [1, 1, 1],
            cityRotMat
          );
          const scrEntId = this.entityManager.addEntity({
            meshId: bbScreenMeshId,
            materialId: this.billboardNormalMatId,
            worldMatrix: cityRotMat,
            sphereCenter: [bb.position[0], bb.position[1] + 6.2, bb.position[2], 6.5],
            flags: 1,
            name: `${bb.name}_Screen`,
          });
          if (scrEntId >= 0) {
            this.billboardScreenEntityIds.push(scrEntId);
            this.cityEntityIds.push(scrEntId);
          }
        }
      }

      // Spawn Equippable Player Pistol (initially hidden until picked up at Downtown Gun Shop)
      const pistolMeshId = cityMeshMap.get('weapon_pistol');
      const gunMetalMatId = cityMatMap.get('gun_metal') ?? metalTrimMatId;
      if (pistolMeshId !== undefined) {
        Mat4.fromTranslation([0, 1.1, 25.0], this.scratchPistolMat);
        this.pistolEntityId = this.entityManager.addEntity({
          meshId: pistolMeshId,
          materialId: gunMetalMatId,
          worldMatrix: this.scratchPistolMat,
          sphereCenter: [0, 1.1, 25.0, 0.8],
          flags: 0,
          name: 'Player_Equipped_Pistol',
        });
      }

      // Spawn City 0 CCTV Surveillance Rotating Camera Heads & Blinking LEDs
      const camHeadMeshId = cityMeshMap.get('cctv_cam_head');
      const camLedMeshId = cityMeshMap.get('cctv_cam_led');
      const camHeadMatId = cityMatMap.get('cctv_body') ?? concreteMatId;
      const camLedMatId = cityMatMap.get('cctv_led') ?? btnDownMatId;
      if (camHeadMeshId !== undefined && camLedMeshId !== undefined) {
        for (let i = 0; i < cityData.cctvCameras.length; i++) {
          const cam = cityData.cctvCameras[i];
          const halfAngle = cam.baseRotY * 0.5;
          Mat4.fromTranslationRotationScale(
            cam.pos,
            [0, Math.sin(halfAngle), 0, Math.cos(halfAngle)],
            [1, 1, 1],
            cityRotMat
          );
          const headEntityId = this.entityManager.addEntity({
            meshId: camHeadMeshId,
            materialId: camHeadMatId,
            worldMatrix: cityRotMat,
            sphereCenter: [cam.pos[0], cam.pos[1], cam.pos[2], 1.5],
            flags: 1,
            name: `${cam.name}_Head`,
          });
          const ledEntityId = this.entityManager.addEntity({
            meshId: camLedMeshId,
            materialId: camLedMatId,
            worldMatrix: cityRotMat,
            sphereCenter: [cam.pos[0], cam.pos[1], cam.pos[2], 1.5],
            flags: 1,
            name: `${cam.name}_LED`,
          });
          if (headEntityId >= 0) this.cityEntityIds.push(headEntityId);
          if (ledEntityId >= 0) this.cityEntityIds.push(ledEntityId);
          this.cctvNodes.push({
            id: cam.id,
            name: cam.name,
            x: cam.pos[0],
            y: cam.pos[1],
            z: cam.pos[2],
            baseRotY: cam.baseRotY,
            headEntityId,
            ledEntityId,
            phase: i * 0.65,
            alertCooldown: 0,
          });
        }
      }

      // Spawn 3D City Traffic Light Semaphores (EW & NS cantilevered gantries + Red/Yellow/Green lenses)
      const semGantryMesh = cityMeshMap.get('semaphore_gantry');
      const semRedMesh = cityMeshMap.get('semaphore_red');
      const semYellowMesh = cityMeshMap.get('semaphore_yellow');
      const semGreenMesh = cityMeshMap.get('semaphore_green');
      const semHousingMat = cityMatMap.get('sem_housing') ?? concreteMatId;
      const semRedMat = cityMatMap.get('sem_red_on') ?? concreteMatId;
      const semYellowMat = cityMatMap.get('sem_yellow_on') ?? concreteMatId;
      const semGreenMat = cityMatMap.get('sem_green_on') ?? concreteMatId;
      if (semGantryMesh !== undefined && semRedMesh !== undefined && semYellowMesh !== undefined && semGreenMesh !== undefined) {
        const spawnSemaphorePole = (posX: number, posZ: number, rotY: number, label: string) => {
          const halfY = rotY * 0.5;
          Mat4.fromTranslationRotationScale([posX, 0, posZ], [0, Math.sin(halfY), 0, Math.cos(halfY)], [1, 1, 1], cityRotMat);
          const gantryId = this.entityManager.addEntity({
            meshId: semGantryMesh,
            materialId: semHousingMat,
            worldMatrix: cityRotMat,
            sphereCenter: [posX, 2.7, posZ, 5.8],
            flags: 1,
            name: `${label}_Gantry`,
          });
          const redId = this.entityManager.addEntity({
            meshId: semRedMesh,
            materialId: semRedMat,
            worldMatrix: cityRotMat,
            sphereCenter: [posX, 3.8, posZ, 5.8],
            flags: 1,
            name: `${label}_Red`,
          });
          const yellowId = this.entityManager.addEntity({
            meshId: semYellowMesh,
            materialId: semYellowMat,
            worldMatrix: cityRotMat,
            sphereCenter: [posX, 3.8, posZ, 5.8],
            flags: 1,
            name: `${label}_Yellow`,
          });
          const greenId = this.entityManager.addEntity({
            meshId: semGreenMesh,
            materialId: semGreenMat,
            worldMatrix: cityRotMat,
            sphereCenter: [posX, 3.8, posZ, 5.8],
            flags: 1,
            name: `${label}_Green`,
          });
          if (gantryId >= 0) this.cityEntityIds.push(gantryId);
          if (redId >= 0) this.cityEntityIds.push(redId);
          if (yellowId >= 0) this.cityEntityIds.push(yellowId);
          if (greenId >= 0) this.cityEntityIds.push(greenId);
          return { redId, yellowId, greenId };
        };

        for (let sIdx = 0; sIdx < cityData.semaphores.length; sIdx++) {
          const sem = cityData.semaphores[sIdx];
          const ew = spawnSemaphorePole(sem.stX + 7.6, sem.avZ + 7.6, 0, `${sem.name}_EW`);
          const ns = spawnSemaphorePole(sem.stX + 7.6, sem.avZ - 7.6, Math.PI * 0.5, `${sem.name}_NS`);
          const nodeIdx = this.semaphoreNodes.length;
          const semNode = {
            avIdx: sem.avIdx,
            stIdx: sem.stIdx,
            phaseOffset: sem.phaseOffset,
            cycleSeconds: sem.cycleSeconds,
            ewRedId: ew.redId,
            ewYellowId: ew.yellowId,
            ewGreenId: ew.greenId,
            nsRedId: ns.redId,
            nsYellowId: ns.yellowId,
            nsGreenId: ns.greenId,
            ewState: 2,
            nsState: 0,
          };
          this.semaphoreNodes.push(semNode);
          const gridIdx = sem.avIdx * 9 + sem.stIdx;
          if (gridIdx >= 0 && gridIdx < this.semaphoreGridLookup.length) {
            this.semaphoreGridLookup[gridIdx] = nodeIdx;
          }
          this.applySemaphoreNodeVisibility(semNode);
        }
      }

      // Spawn Free Online Legal GLB Vehicles alongside old procedural sedans (both kept!)
      for (let cIdx = 0; cIdx < loadedOnlineCars.length; cIdx++) {
        const carSpec = loadedOnlineCars[cIdx];
        const meshIds = onlineCarMeshIdLists[cIdx];
        const matIds = onlineCarMatLists[cIdx];
        const halfAngle = carSpec.rotationY * 0.5;
        Mat4.fromTranslationRotationScale(
          carSpec.position,
          [0, Math.sin(halfAngle), 0, Math.cos(halfAngle)],
          [1, 1, 1],
          cityRotMat
        );
        const entIds: number[] = [];
        for (let pIdx = 0; pIdx < meshIds.length; pIdx++) {
          const entId = this.entityManager.addEntity({
            meshId: meshIds[pIdx],
            materialId: matIds[pIdx] ?? concreteMatId,
            worldMatrix: cityRotMat,
            sphereCenter: [carSpec.position[0], carSpec.position[1], carSpec.position[2], 3.5],
            flags: 1,
            name: `${carSpec.name}_Part_${pIdx}`,
          });
          if (entId >= 0) {
            entIds.push(entId);
            this.cityEntityIds.push(entId);
          }
        }
        const colliderId = `veh_col_${carSpec.id}`;
        this.physics.addBoxCollider({
          id: colliderId,
          name: carSpec.name,
          center: [carSpec.position[0], carSpec.position[1] + 0.65, carSpec.position[2]],
          size: [2.22, 0.65, 1.02],
          category: 'floor',
        });
        this.physics.updateVehicleCollider(
          colliderId,
          carSpec.position[0],
          carSpec.position[1],
          carSpec.position[2],
          carSpec.rotationY
        );
        const vehicle: DriveableVehicle = {
          id: carSpec.id,
          name: carSpec.name,
          position: [...carSpec.position],
          rotationY: carSpec.rotationY,
          speed: 0,
          velX: 0,
          velZ: 0,
          angularVelY: 0,
          tiltX: 0,
          tiltZ: 0,
          steerAngle: 0,
          health: 100,
          maxHealth: 100,
          impactCooldown: 0,
          entityIds: entIds,
          colliderId,
        };
        this.vehicles.push(vehicle);
        this.physics.registerVehicle(vehicle);
      }

      // Buildings (Main at [0,0,0], Secondary at [60,0,0]) partitioned per floor (0..10)
      const offsets: [number, number, number][] = [[0, 0, 0], [60, 0, 0]];
      offsets.forEach((off, idx) => {
        const buildingIndex = idx as 0 | 1;
        const nameSuffix = idx === 0 ? 'Main' : 'Secondary';
        const mat = Mat4.create();
        Mat4.fromTranslation(off, mat);

        const floorMap = new Map<number, number[]>();
        for (let k = 0; k <= 10; k++) floorMap.set(k, []);

        for (const fl of floorMeshSpecs) {
          const list = floorMap.get(fl.floor)!;
          const worldFloorCenter: [number, number, number, number] = [
            off[0],
            fl.floor * 4.0 + 2.0,
            off[2],
            30.0,
          ];

          if (fl.buildingMeshId >= 0) {
            list.push(
              this.entityManager.addEntity({
                meshId: fl.buildingMeshId,
                materialId: concreteMatId,
                worldMatrix: mat,
                sphereCenter: worldFloorCenter,
                flags: 1,
                name: `${nameSuffix}_F${fl.floor}_Building`,
              })
            );
          }
          if (fl.metalTrimMeshId >= 0) {
            list.push(
              this.entityManager.addEntity({
                meshId: fl.metalTrimMeshId,
                materialId: metalTrimMatId,
                worldMatrix: mat,
                sphereCenter: worldFloorCenter,
                flags: 1,
                name: `${nameSuffix}_F${fl.floor}_MetalTrim`,
              })
            );
          }
          if (fl.interiorAccentMeshId >= 0) {
            list.push(
              this.entityManager.addEntity({
                meshId: fl.interiorAccentMeshId,
                materialId: interiorAccentMatId,
                worldMatrix: mat,
                sphereCenter: worldFloorCenter,
                flags: 1,
                name: `${nameSuffix}_F${fl.floor}_InteriorAccent`,
              })
            );
          }
          if (fl.ceilingLightMeshId >= 0) {
            list.push(
              this.entityManager.addEntity({
                meshId: fl.ceilingLightMeshId,
                materialId: ceilingLightMatId,
                worldMatrix: mat,
                sphereCenter: worldFloorCenter,
                flags: 1,
                name: `${nameSuffix}_F${fl.floor}_CeilingLights`,
              })
            );
          }
          if (fl.windowMeshId >= 0) {
            list.push(
              this.entityManager.addEntity({
                meshId: fl.windowMeshId,
                materialId: glassMatId,
                worldMatrix: mat,
                sphereCenter: worldFloorCenter,
                flags: 1,
                name: `${nameSuffix}_F${fl.floor}_Windows`,
              })
            );
          }
          if (fl.officeMeshId >= 0) {
            list.push(
              this.entityManager.addEntity({
                meshId: fl.officeMeshId,
                materialId: furnitureMatId,
                worldMatrix: mat,
                sphereCenter: worldFloorCenter,
                flags: 1,
                name: `${nameSuffix}_F${fl.floor}_Office`,
              })
            );
          }
        }

        // Banner (above front entrance at Y=4.4)
        const bannerMat = Mat4.create();
        Mat4.fromTranslation([off[0], 4.4, off[2] + 20.25], bannerMat);
        this.buildingBannerEntityIds[buildingIndex] = this.entityManager.addEntity({
          meshId: bannerMeshId,
          materialId: textMatId,
          worldMatrix: bannerMat,
          sphereCenter: [off[0], 4.4, off[2] + 20.25, 10.0],
          flags: 1,
          name: `${nameSuffix}_Banner`,
        });

        // Main building floor call buttons (0..9) & 3D Text Floor Labels (0..10)
        if (buildingIndex === 0) {
          for (let k = 0; k < 10; k++) {
            const btnMat = Mat4.create();
            const btnY = k * 4.0 + 1.6;
            Mat4.fromTranslation([11.32, btnY, 9.0], btnMat);
            const btnId = this.entityManager.addEntity({
              meshId: floorButtonMeshId,
              materialId: btnDownMatId,
              worldMatrix: btnMat,
              sphereCenter: [11.32, btnY, 9.0, 0.5],
              flags: 1,
              name: `Floor_Call_Button_F${k}`,
            });
            floorMap.get(k)!.push(btnId);
          }

          for (let k = 0; k <= 10; k++) {
            const labelMat = Mat4.create();
            const labelPos: [number, number, number] = [0, k * 4.0 + 2.6, -19.6];
            Mat4.fromTranslation(labelPos, labelMat);
            const labelId = this.entityManager.addEntity({
              meshId: floorLabelMeshIds[k],
              materialId: textMatId,
              worldMatrix: labelMat,
              sphereCenter: [labelPos[0], labelPos[1], labelPos[2], 6.0],
              flags: 1,
              name: `3D_Label_Main_Floor_${k}`,
            });
            floorMap.get(k)!.push(labelId);
          }
        }

        for (let k = 0; k <= 10; k++) {
          this.buildingFloorEntities.push({
            buildingIndex,
            floor: k,
            entityIds: floorMap.get(k)!,
          });
        }
      });

      // Left Door Entity
      const doorLeftMat = Mat4.create();
      Mat4.fromTranslation([-2.0, 1.2, 20.0], doorLeftMat);
      this.doorLeftEntityId = this.entityManager.addEntity({
        meshId: doorLeftMeshId,
        materialId: doorMatId,
        worldMatrix: doorLeftMat,
        sphereCenter: [-2.0, 1.2, 20.0, 4.0],
        flags: 1,
        animOffset: 0,
        name: 'Sliding_Door_Left',
      });

      // Right Door Entity
      const doorRightMat = Mat4.create();
      Mat4.fromTranslation([2.0, 1.2, 20.0], doorRightMat);
      this.doorRightEntityId = this.entityManager.addEntity({
        meshId: doorRightMeshId,
        materialId: doorMatId,
        worldMatrix: doorRightMat,
        sphereCenter: [2.0, 1.2, 20.0, 4.0],
        flags: 1,
        animOffset: 0,
        name: 'Sliding_Door_Right',
      });

      // Elevator Entity
      const eleMat = Mat4.create();
      Mat4.fromTranslation([14.0, 0.15, 10.0], eleMat);
      this.elevatorEntityId = this.entityManager.addEntity({
        meshId: elevatorMeshId,
        materialId: elevatorMatId,
        worldMatrix: eleMat,
        sphereCenter: [14.0, 0.15, 10.0, 5.0],
        flags: 1,
        animOffset: 0,
        name: 'Elevator_Cab_Structure',
      });

      // Elevator Cab Buttons
      const btnUpMat = Mat4.create();
      Mat4.fromTranslation([14.0 - 1.98, 0.15 + 1.7, 10.0 + 0.8], btnUpMat);
      this.elevatorBtnUpEntityId = this.entityManager.addEntity({
        meshId: btnUpMeshId,
        materialId: btnUpMatId,
        worldMatrix: btnUpMat,
        sphereCenter: [12.0, 1.85, 10.8, 1.0],
        flags: 1,
        animOffset: 0,
        name: 'Elevator_Btn_UP',
      });

      const btnDownMat = Mat4.create();
      Mat4.fromTranslation([14.0 - 1.98, 0.15 + 1.3, 10.0 + 0.8], btnDownMat);
      this.elevatorBtnDownEntityId = this.entityManager.addEntity({
        meshId: btnDownMeshId,
        materialId: btnDownMatId,
        worldMatrix: btnDownMat,
        sphereCenter: [12.0, 1.45, 10.8, 1.0],
        flags: 1,
        animOffset: 0,
        name: 'Elevator_Btn_DOWN',
      });

      // Player Entities (1 per primitive, sharing the same skeleton & animOffset)
      const startPos: [number, number, number] = [0, 0, 25.0];
      const playerMat = Mat4.create();
      Mat4.fromTranslation(startPos, playerMat);

      const playerEntityIds: number[] = [];
      for (let pIdx = 0; pIdx < playerMeshIds.length; pIdx++) {
        const entId = this.entityManager.addEntity({
          meshId: playerMeshIds[pIdx],
          materialId: playerPrimMatIds[pIdx] ?? defaultPlayerMatId,
          worldMatrix: playerMat,
          sphereCenter: [0, 1.0, 25.0, 2.5],
          flags: 1,
          animOffset: jointOffset,
          name: pIdx === 0 ? 'Player_Character' : `Player_Part_${pIdx}`,
        });
        playerEntityIds.push(entId);
      }
      this.playerEntityIds = playerEntityIds;

      // Sitting Office Worker NPC (worker-woman-1.glb or fallback) sitting on Floor 0 Lobby Desk facing +Z entrance
      const npcMat = Mat4.create();
      Mat4.fromTranslation(this.npcBasePos, npcMat);
      const npcIds: number[] = [];
      for (let pIdx = 0; pIdx < npcMeshIds.length; pIdx++) {
        const entId = this.entityManager.addEntity({
          meshId: npcMeshIds[pIdx],
          materialId: npcPrimMatIds[pIdx] ?? defaultNpcMatId,
          worldMatrix: npcMat,
          sphereCenter: [this.npcBasePos[0], this.npcBasePos[1] + 0.7, this.npcBasePos[2], 1.8],
          flags: 1,
          animOffset: this.npcJointOffset,
          name: pIdx === 0 ? 'Worker_Woman_Desk_NPC' : `Worker_Woman_Part_${pIdx}`,
        });
        npcIds.push(entId);
      }
      this.npcEntityIds = npcIds;

      // Attach NPC entities to Floor 0 of Main Building (buildingIndex 0) so Smart Floor Culling hides them cleanly above Floor 1
      const mainFloor0Entry = this.buildingFloorEntities.find((e) => e.buildingIndex === 0 && e.floor === 0);
      if (mainFloor0Entry) {
        mainFloor0Entry.entityIds.push(...npcIds);
      }

      // Register Desk Woman collider + punch target in JoltPhysics (seated on Floor 0 Front Reception Desk)
      this.physics.addBoxCollider({
        id: 'worker_woman_desk_collider',
        name: 'Worker Woman (Desk NPC)',
        center: [this.npcBasePos[0], this.npcBasePos[1] + 0.55, this.npcBasePos[2]],
        size: [0.45, 0.55, 0.45],
        category: 'wall',
      });
      this.physics.registerNPCPunchTarget({
        id: 'office_worker_woman',
        name: 'Office Worker (Desk)',
        position: [...this.npcBasePos],
        radius: 0.90,
        height: 1.45,
      });

      // Spawn 30 Scaled Street Characters (18 Tinted Remy + 12 Cool Cubic Custom Characters) with Unique Props & Personalities + 10 Officers
      if (citizenMeshIds.length > 0 && this.citizenHasSkinning) {
        const phoneMeshId = cityMeshMap.get('citizen_mobile_phone') ?? -1;
        const phoneMatId = cityMatMap.get('phone_screen') ?? btnUpMatId;
        const propMeshMap: Record<
          'briefcase' | 'backpack' | 'cap' | 'sunglasses' | 'coffee' | 'hardhat' | 'wrench' | 'headphones',
          { meshId: number; matId: number }
        > = {
          briefcase: { meshId: cityMeshMap.get('prop_briefcase') ?? -1, matId: cityMatMap.get('prop_mat_leather') ?? furnitureMatId },
          backpack: { meshId: cityMeshMap.get('prop_backpack') ?? -1, matId: cityMatMap.get('prop_mat_backpack') ?? btnDownMatId },
          cap: { meshId: cityMeshMap.get('prop_cap') ?? -1, matId: cityMatMap.get('prop_mat_cap') ?? btnDownMatId },
          sunglasses: { meshId: cityMeshMap.get('prop_sunglasses') ?? -1, matId: cityMatMap.get('prop_mat_shades') ?? metalTrimMatId },
          coffee: { meshId: cityMeshMap.get('prop_coffee') ?? -1, matId: cityMatMap.get('prop_mat_coffee') ?? interiorAccentMatId },
          hardhat: { meshId: cityMeshMap.get('prop_hardhat') ?? -1, matId: cityMatMap.get('prop_mat_hardhat') ?? elevatorMatId },
          wrench: { meshId: cityMeshMap.get('prop_wrench') ?? -1, matId: cityMatMap.get('prop_mat_wrench') ?? metalTrimMatId },
          headphones: { meshId: cityMeshMap.get('prop_headphones') ?? -1, matId: cityMatMap.get('prop_mat_headphones') ?? doorMatId },
        };
        const propKindsCycle: ('briefcase' | 'backpack' | 'cap' | 'sunglasses' | 'coffee' | 'hardhat' | 'wrench' | 'headphones')[] = [
          'briefcase', 'backpack', 'cap', 'sunglasses', 'coffee', 'hardhat', 'wrench', 'headphones',
        ];
        const traitCycle: ('CALLER' | 'FLEE' | 'FIGHTER')[] = ['CALLER', 'FLEE', 'FIGHTER'];

        const phoneTrackOffset = this.citizenJointOffset + 3 * this.citizenJointCount;
        const policeTrackOffset = this.citizenJointOffset + 4 * this.citizenJointCount;
        const policePunchTrackOffset = this.citizenJointOffset + 5 * this.citizenJointCount;

        const citizenRoutes: {
          name: string;
          rigType: 'remy' | 'cubic';
          axis: 'x' | 'z';
          fixedCoord: number;
          min: number;
          max: number;
          start: number;
          dir: 1 | -1;
          scaleXZ: number;
          scaleY: number;
          speed: number;
        }[] = [
          // 18 Remy Citizens
          { name: 'Citizen_MainBlvd_N1', rigType: 'remy', axis: 'x', fixedCoord: 26.2, min: -22, max: 22, start: 8, dir: 1, scaleXZ: 1.00, scaleY: 1.02, speed: 1.45 },
          { name: 'Citizen_MainBlvd_N2', rigType: 'remy', axis: 'x', fixedCoord: 26.5, min: 38, max: 86, start: 54, dir: -1, scaleXZ: 0.94, scaleY: 0.92, speed: 1.35 },
          { name: 'Citizen_MainBlvd_S1', rigType: 'remy', axis: 'x', fixedCoord: 41.8, min: -24, max: 22, start: -8, dir: -1, scaleXZ: 1.06, scaleY: 1.08, speed: 1.50 },
          { name: 'Citizen_MainBlvd_S2', rigType: 'remy', axis: 'x', fixedCoord: 41.5, min: 38, max: 86, start: 64, dir: 1, scaleXZ: 0.90, scaleY: 0.95, speed: 1.38 },
          { name: 'Citizen_MainBlvd_W1', rigType: 'remy', axis: 'x', fixedCoord: 26.3, min: -88, max: -40, start: -62, dir: 1, scaleXZ: 1.08, scaleY: 1.12, speed: 1.55 },
          { name: 'Citizen_MainBlvd_W2', rigType: 'remy', axis: 'x', fixedCoord: 41.9, min: -88, max: -40, start: -52, dir: -1, scaleXZ: 0.92, scaleY: 0.90, speed: 1.32 },
          { name: 'Citizen_MainBlvd_E1', rigType: 'remy', axis: 'x', fixedCoord: 26.4, min: 104, max: 152, start: 122, dir: 1, scaleXZ: 1.02, scaleY: 1.05, speed: 1.42 },
          { name: 'Citizen_MainBlvd_E2', rigType: 'remy', axis: 'x', fixedCoord: 41.7, min: 104, max: 152, start: 138, dir: -1, scaleXZ: 0.89, scaleY: 0.91, speed: 1.28 },
          { name: 'Citizen_CivicSt_1', rigType: 'remy', axis: 'z', fixedCoord: -25.4, min: -24, max: 24, start: 4, dir: 1, scaleXZ: 1.04, scaleY: 1.10, speed: 1.48 },
          { name: 'Citizen_CivicSt_2', rigType: 'remy', axis: 'z', fixedCoord: -38.6, min: 44, max: 94, start: 70, dir: -1, scaleXZ: 0.95, scaleY: 0.94, speed: 1.36 },
          { name: 'Citizen_CommerceSt_1', rigType: 'remy', axis: 'z', fixedCoord: 23.4, min: -24, max: 24, start: -10, dir: 1, scaleXZ: 0.91, scaleY: 0.93, speed: 1.40 },
          { name: 'Citizen_CommerceSt_2', rigType: 'remy', axis: 'z', fixedCoord: 36.6, min: 44, max: 94, start: 58, dir: 1, scaleXZ: 1.10, scaleY: 1.14, speed: 1.58 },
          { name: 'Citizen_SouthBlvd_C1', rigType: 'remy', axis: 'x', fixedCoord: 96.2, min: -24, max: 22, start: -4, dir: 1, scaleXZ: 0.98, scaleY: 1.00, speed: 1.44 },
          { name: 'Citizen_SouthBlvd_E1', rigType: 'remy', axis: 'x', fixedCoord: 96.2, min: 38, max: 86, start: 56, dir: -1, scaleXZ: 0.88, scaleY: 0.89, speed: 1.30 },
          { name: 'Citizen_NorthAve_C1', rigType: 'remy', axis: 'x', fixedCoord: -26.2, min: -22, max: 22, start: -12, dir: 1, scaleXZ: 0.96, scaleY: 0.97, speed: 1.38 },
          { name: 'Citizen_NorthAve_E1', rigType: 'remy', axis: 'x', fixedCoord: -26.2, min: 38, max: 86, start: 68, dir: -1, scaleXZ: 1.03, scaleY: 1.04, speed: 1.42 },
          { name: 'Citizen_PlazaFront_1', rigType: 'remy', axis: 'x', fixedCoord: 22.8, min: -16, max: 16, start: -10, dir: 1, scaleXZ: 0.97, scaleY: 1.01, speed: 1.40 },
          { name: 'Citizen_HarborBlvd_1', rigType: 'remy', axis: 'x', fixedCoord: 41.8, min: 168, max: 214, start: 184, dir: 1, scaleXZ: 0.94, scaleY: 0.98, speed: 1.39 },
          // 12 Cool Stylized Cubic Custom Street Characters
          { name: 'CubicCitizen_Plaza_A', rigType: 'cubic', axis: 'x', fixedCoord: 23.8, min: -18, max: 18, start: 6, dir: -1, scaleXZ: 1.04, scaleY: 1.04, speed: 1.52 },
          { name: 'CubicCitizen_MainBlvd_W', rigType: 'cubic', axis: 'x', fixedCoord: 26.8, min: -84, max: -42, start: -48, dir: -1, scaleXZ: 0.98, scaleY: 1.00, speed: 1.46 },
          { name: 'CubicCitizen_MainBlvd_C', rigType: 'cubic', axis: 'x', fixedCoord: 41.2, min: -22, max: 20, start: 12, dir: -1, scaleXZ: 1.06, scaleY: 1.06, speed: 1.54 },
          { name: 'CubicCitizen_MainBlvd_E', rigType: 'cubic', axis: 'x', fixedCoord: 42.1, min: 38, max: 88, start: 46, dir: 1, scaleXZ: 0.94, scaleY: 0.96, speed: 1.40 },
          { name: 'CubicCitizen_GunShop_Sidewalk', rigType: 'cubic', axis: 'z', fixedCoord: 22.8, min: 42, max: 82, start: 50, dir: 1, scaleXZ: 1.08, scaleY: 1.08, speed: 1.50 },
          { name: 'CubicCitizen_Civic_Walk', rigType: 'cubic', axis: 'z', fixedCoord: -25.8, min: 42, max: 92, start: 78, dir: -1, scaleXZ: 1.00, scaleY: 1.02, speed: 1.44 },
          { name: 'CubicCitizen_SouthBlvd_W', rigType: 'cubic', axis: 'x', fixedCoord: 96.4, min: -88, max: -40, start: -68, dir: 1, scaleXZ: 1.05, scaleY: 1.06, speed: 1.46 },
          { name: 'CubicCitizen_NorthAve_W', rigType: 'cubic', axis: 'x', fixedCoord: -41.8, min: -88, max: -40, start: -58, dir: -1, scaleXZ: 0.96, scaleY: 0.98, speed: 1.38 },
          { name: 'CubicCitizen_MarketSt_1', rigType: 'cubic', axis: 'z', fixedCoord: 89.4, min: -24, max: 24, start: 12, dir: -1, scaleXZ: 1.02, scaleY: 1.04, speed: 1.45 },
          { name: 'CubicCitizen_MarketSt_2', rigType: 'cubic', axis: 'z', fixedCoord: 102.6, min: 44, max: 94, start: 78, dir: 1, scaleXZ: 0.95, scaleY: 0.95, speed: 1.36 },
          { name: 'CubicCitizen_FarWest', rigType: 'cubic', axis: 'x', fixedCoord: 26.2, min: -150, max: -104, start: -124, dir: -1, scaleXZ: 1.02, scaleY: 1.04, speed: 1.47 },
          { name: 'CubicCitizen_Midtown_Walk', rigType: 'cubic', axis: 'x', fixedCoord: 26.0, min: 104, max: 152, start: 140, dir: -1, scaleXZ: 1.01, scaleY: 1.02, speed: 1.43 },
        ];

        const spawnMat = Mat4.create();
        let remySlotCounter = 0;
        let cubicSlotCounter = 0;

        for (let i = 0; i < citizenRoutes.length; i++) {
          const r = citizenRoutes[i];
          const isCubic = r.rigType === 'cubic' && this.cubicHasSkinning && cubicMeshIds.length > 0;
          const cx = r.axis === 'x' ? r.start : r.fixedCoord;
          const cz = r.axis === 'z' ? r.start : r.fixedCoord;
          const rotY = r.axis === 'x' ? (r.dir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5) : (r.dir > 0 ? 0 : Math.PI);
          const halfY = rotY * 0.5;
          const walkTrackIdx = i % 3;

          const jointBase = isCubic ? this.cubicJointOffset : this.citizenJointOffset;
          const jointStride = isCubic ? this.cubicJointCount : this.citizenJointCount;
          const walkTrackOffset = jointBase + walkTrackIdx * jointStride;
          const fastWalkTrackOffset = jointBase + 2 * jointStride;
          const charPhoneTrackOffset = isCubic ? jointBase + 3 * jointStride : phoneTrackOffset;
          const charPunchTrackOffset = isCubic ? jointBase + 4 * jointStride : policePunchTrackOffset;
          const charIdleTrackOffset = isCubic ? jointBase + 5 * jointStride : jointBase + 0;

          const meshList = isCubic ? cubicMeshIds : citizenMeshIds;
          const matList = isCubic
            ? cubicOutfitMatLists[cubicSlotCounter % cubicOutfitMatLists.length]
            : citizenOutfitMatLists[remySlotCounter % citizenOutfitMatLists.length];

          Mat4.fromTRSValues(cx, 0, cz, 0, Math.sin(halfY), 0, Math.cos(halfY), r.scaleXZ, r.scaleY, r.scaleXZ, spawnMat);
          const entIds: number[] = [];
          for (let pIdx = 0; pIdx < meshList.length; pIdx++) {
            const entId = this.entityManager.addEntity({
              meshId: meshList[pIdx],
              materialId: matList[pIdx] ?? matList[0] ?? defaultNpcMatId,
              worldMatrix: spawnMat,
              sphereCenter: [cx, 0.9 * r.scaleY, cz, 1.9],
              flags: 1,
              animOffset: walkTrackOffset,
              name: pIdx === 0 ? r.name : `${r.name}_Part_${pIdx}`,
            });
            if (entId >= 0) {
              entIds.push(entId);
              this.cityEntityIds.push(entId);
            }
          }

          let phoneEntityId = -1;
          if (phoneMeshId >= 0) {
            Mat4.fromTranslation([cx + 0.25, 0.9 * r.scaleY, cz], this.scratchPhoneMat);
            phoneEntityId = this.entityManager.addEntity({
              meshId: phoneMeshId,
              materialId: phoneMatId,
              worldMatrix: this.scratchPhoneMat,
              sphereCenter: [cx, 1.0, cz, 0.8],
              flags: 1,
              name: `${r.name}_Phone`,
            });
            if (phoneEntityId >= 0) {
              this.cityEntityIds.push(phoneEntityId);
            }
          }

          const propKind = propKindsCycle[(i * 3 + (isCubic ? 1 : 0)) % propKindsCycle.length];
          const propAsset = propMeshMap[propKind];
          let propEntityId = -1;
          if (propAsset.meshId >= 0) {
            Mat4.fromTranslation([cx, 1.2 * r.scaleY, cz], this.scratchPropMat);
            propEntityId = this.entityManager.addEntity({
              meshId: propAsset.meshId,
              materialId: propAsset.matId,
              worldMatrix: this.scratchPropMat,
              sphereCenter: [cx, 1.2, cz, 0.9],
              flags: 1,
              name: `${r.name}_Prop_${propKind}`,
            });
            if (propEntityId >= 0) {
              this.cityEntityIds.push(propEntityId);
            }
          }

          let ragdollJointOffset = -1;
          if (isCubic) {
            const ragCandOff = this.cubicJointOffset + (this.cubicTrackCount + cubicSlotCounter) * this.cubicJointCount;
            if (ragCandOff + this.cubicJointCount <= this.entityManager.maxJoints) {
              ragdollJointOffset = ragCandOff;
            }
            cubicSlotCounter++;
          } else {
            const ragCandOff = this.citizenJointOffset + (this.citizenTrackCount + remySlotCounter) * this.citizenJointCount;
            if (ragCandOff + this.citizenJointCount <= this.entityManager.maxJoints) {
              ragdollJointOffset = ragCandOff;
            }
            remySlotCounter++;
          }

          const trait = traitCycle[i % traitCycle.length];
          const citId = `street_citizen_${i}`;
          const target: import('./physics/JoltPhysics').NPCPunchTarget = {
            id: citId,
            name: `${r.name} [${trait}]`,
            position: [cx, 0, cz],
            radius: 0.72 * r.scaleXZ,
            height: 1.75 * r.scaleY,
          };
          this.physics.registerNPCPunchTarget(target);
          this.citizenAgents.push({
            id: citId,
            name: r.name,
            rigType: isCubic ? 'cubic' : 'remy',
            trait,
            propKind,
            propEntityId,
            entityIds: entIds,
            phoneEntityId,
            x: cx,
            z: cz,
            rotY,
            scaleXZ: r.scaleXZ,
            scaleY: r.scaleY,
            walkSpeed: r.speed,
            axis: r.axis,
            minBound: r.min,
            maxBound: r.max,
            dir: r.dir,
            walkTrackOffset,
            fastWalkTrackOffset,
            phoneTrackOffset: charPhoneTrackOffset,
            punchTrackOffset: charPunchTrackOffset,
            idleTrackOffset: charIdleTrackOffset,
            ragdollJointOffset,
            stumbleTimer: 0,
            animPauseTimer: 0,
            pushVelX: 0,
            pushVelZ: 0,
            phoneCallTimer: 0,
            fleeTimer: 0,
            aggroTimer: 0,
            punchSwingTimer: 0,
            attackCooldown: 0,
            usingPhoneTrack: false,
            usingPunchTrack: false,
            usingIdleTrack: false,
            usingRagdollTrack: false,
            ragdollActive: false,
            ragdollTimer: 0,
            ragdollAge: 0,
            ragdollHitCooldown: 0,
            ragdollComX: cx,
            ragdollComY: 0.88 * r.scaleY,
            ragdollComZ: cz,
            ragdollVx: 0,
            ragdollVy: 0,
            ragdollVz: 0,
            ragdollPitch: 0,
            ragdollRoll: 0,
            ragdollAngVelX: 0,
            ragdollAngVelY: 0,
            ragdollAngVelZ: 0,
            punchTarget: target,
          });
        }

        // 7 Uniformed Police Officers + 3 Pooled Cruiser Officers (exit patrol cars during pursuit!)
        const officerBaseRagdollSlot = this.citizenTrackCount + remySlotCounter;
        const officerSpawns: { name: string; x: number; z: number; axis: 'x' | 'z'; range: number; isCruiserUnit: boolean }[] = [
          { name: 'Officer_Precinct_FrontL', x: -15.5, z: 92.0, axis: 'x', range: 6.0, isCruiserUnit: false },
          { name: 'Officer_Precinct_FrontR', x: -6.5, z: 92.0, axis: 'x', range: 6.0, isCruiserUnit: false },
          { name: 'Officer_MainBlvd_Civic', x: -25.0, z: 30.0, axis: 'z', range: 9.0, isCruiserUnit: false },
          { name: 'Officer_MainBlvd_Plaza', x: 18.0, z: 27.5, axis: 'x', range: 10.0, isCruiserUnit: false },
          { name: 'Officer_GasStation1_Beat', x: -20.5, z: 62.0, axis: 'z', range: 8.0, isCruiserUnit: false },
          { name: 'Officer_SouthBlvd_Beat', x: 12.0, z: 96.5, axis: 'x', range: 12.0, isCruiserUnit: false },
          { name: 'Officer_MaxPrison_Gate', x: -32.0, z: -203.0, axis: 'x', range: 7.5, isCruiserUnit: false },
          { name: 'Cruiser_Officer_A', x: 0, z: 0, axis: 'x', range: 1.0, isCruiserUnit: true },
          { name: 'Cruiser_Officer_B', x: 0, z: 0, axis: 'x', range: 1.0, isCruiserUnit: true },
          { name: 'Cruiser_Officer_C', x: 0, z: 0, axis: 'x', range: 1.0, isCruiserUnit: true },
        ];
        for (let i = 0; i < officerSpawns.length; i++) {
          const os = officerSpawns[i];
          const rotY = os.axis === 'x' ? Math.PI * 0.5 : 0;
          const halfY = rotY * 0.5;
          const sXZ = 1.03;
          const sY = 1.05;
          const sy = os.isCruiserUnit ? -50 : 0;
          Mat4.fromTRSValues(os.x, sy, os.z, 0, Math.sin(halfY), 0, Math.cos(halfY), sXZ, sY, sXZ, spawnMat);
          const entIds: number[] = [];
          for (let pIdx = 0; pIdx < citizenMeshIds.length; pIdx++) {
            const entId = this.entityManager.addEntity({
              meshId: citizenMeshIds[pIdx],
              materialId: policeOutfitMatList[pIdx] ?? policeOutfitMatList[0] ?? defaultNpcMatId,
              worldMatrix: spawnMat,
              sphereCenter: [os.x, sy + 0.95, os.z, 1.9],
              flags: os.isCruiserUnit ? 0 : 1,
              animOffset: policeTrackOffset,
              name: pIdx === 0 ? os.name : `${os.name}_Part_${pIdx}`,
            });
            if (entId >= 0) {
              entIds.push(entId);
              this.cityEntityIds.push(entId);
            }
          }
          const offRagCandOff = this.citizenJointOffset + (officerBaseRagdollSlot + i) * this.citizenJointCount;
          const offRagdollJointOffset =
            offRagCandOff + this.citizenJointCount <= this.entityManager.maxJoints ? offRagCandOff : -1;

          const offId = `police_officer_${i}`;
          const target: import('./physics/JoltPhysics').NPCPunchTarget = {
            id: offId,
            name: os.name,
            position: [os.x, sy, os.z],
            radius: 0.75,
            height: 1.82,
          };
          this.physics.registerNPCPunchTarget(target);
          this.policeOfficers.push({
            id: offId,
            name: os.name,
            entityIds: entIds,
            x: os.x,
            y: sy,
            z: os.z,
            rotY,
            homeX: os.x,
            homeZ: os.z,
            patrolDir: 1,
            patrolAxis: os.axis,
            patrolRange: os.range,
            scaleXZ: sXZ,
            scaleY: sY,
            trackOffset: policeTrackOffset,
            punchTrackOffset: policePunchTrackOffset,
            ragdollJointOffset: offRagdollJointOffset,
            usingPunchTrack: false,
            usingRagdollTrack: false,
            ragdollActive: false,
            ragdollTimer: 0,
            ragdollAge: 0,
            ragdollHitCooldown: 0,
            ragdollComX: os.x,
            ragdollComY: sy + 0.88 * sY,
            ragdollComZ: os.z,
            ragdollVx: 0,
            ragdollVy: 0,
            ragdollVz: 0,
            ragdollPitch: 0,
            ragdollRoll: 0,
            ragdollAngVelX: 0,
            ragdollAngVelY: 0,
            ragdollAngVelZ: 0,
            stumbleTimer: 0,
            kickCooldown: 0,
            firstPunchLanded: false,
            cuffWindupTimer: 0,
            punchAnimTimer: 0,
            isCruiserUnit: os.isCruiserUnit,
            activeInScene: !os.isCruiserUnit,
            assignedCarIdx: -1,
            punchTarget: target,
          });
        }

        // 22 Animated Football Players (11 Home Crimson vs 11 Away Cobalt) + Interactive 3D Soccer Ball inside Drive-In Stadium
        const stadSpec = this.stadiumMatchSpec;
        if (stadSpec && citizenMeshIds.length > 0) {
          const homeTeamMatList = registerTintedRemyMaterials([0.92, 0.14, 0.18]);
          const awayTeamMatList = registerTintedRemyMaterials([0.14, 0.42, 0.94]);
          const stadPoolBase = officerBaseRagdollSlot + officerSpawns.length;
          for (let poolIdx = 0; poolIdx < 6; poolIdx++) {
            const candOff = this.citizenJointOffset + (stadPoolBase + poolIdx) * this.citizenJointCount;
            if (candOff + this.citizenJointCount <= this.entityManager.maxJoints) {
              this.stadiumRagdollPoolOffsets.push(candOff);
              this.stadiumRagdollPoolOwner.push(-1);
            }
          }

          const ballMeshId = cityMeshMap.get('soccer_ball');
          const ballMatId = cityMatMap.get('ball_white') ?? concreteMatId;
          if (ballMeshId !== undefined) {
            this.stadiumSoccerBall.x = stadSpec.ballStart[0];
            this.stadiumSoccerBall.y = stadSpec.ballStart[1];
            this.stadiumSoccerBall.z = stadSpec.ballStart[2];
            Mat4.fromTranslation(stadSpec.ballStart, this.tempBallMat);
            const ballEntId = this.entityManager.addEntity({
              meshId: ballMeshId,
              materialId: ballMatId,
              worldMatrix: this.tempBallMat,
              sphereCenter: [stadSpec.ballStart[0], stadSpec.ballStart[1], stadSpec.ballStart[2], 0.8],
              flags: 1,
              name: 'MetroArena_Soccer_Ball',
            });
            if (ballEntId >= 0) {
              this.stadiumSoccerBall.entityId = ballEntId;
              this.cityEntityIds.push(ballEntId);
            }
          }

          for (let spIdx = 0; spIdx < stadSpec.players.length; spIdx++) {
            const pSpec = stadSpec.players[spIdx];
            const facingYaw = pSpec.team === 'HOME' ? 0 : Math.PI;
            const halfY = facingYaw * 0.5;
            const matList = pSpec.team === 'HOME' ? homeTeamMatList : awayTeamMatList;
            const walkTrackOffset = this.citizenJointOffset + (spIdx % 3) * this.citizenJointCount;
            const fastWalkTrackOffset = this.citizenJointOffset + 2 * this.citizenJointCount;
            const sXZ = 0.98;
            const sY = 1.0;

            Mat4.fromTRSValues(
              pSpec.homeX, 0, pSpec.homeZ,
              0, Math.sin(halfY), 0, Math.cos(halfY),
              sXZ, sY, sXZ,
              spawnMat
            );
            const entIds: number[] = [];
            for (let pIdx = 0; pIdx < citizenMeshIds.length; pIdx++) {
              const entId = this.entityManager.addEntity({
                meshId: citizenMeshIds[pIdx],
                materialId: matList[pIdx] ?? matList[0] ?? defaultNpcMatId,
                worldMatrix: spawnMat,
                sphereCenter: [pSpec.homeX, 0.9, pSpec.homeZ, 1.9],
                flags: 1,
                animOffset: walkTrackOffset,
                name: pIdx === 0 ? `Stad_${pSpec.team}_${spIdx + 1}` : `Stad_${pSpec.team}_${spIdx + 1}_P${pIdx}`,
              });
              if (entId >= 0) {
                entIds.push(entId);
                this.cityEntityIds.push(entId);
              }
            }
            const spId = `stad_player_${spIdx}`;
            const target: import('./physics/JoltPhysics').NPCPunchTarget = {
              id: spId,
              name: `Footballer ${pSpec.team} #${(spIdx % 11) + 1}`,
              position: [pSpec.homeX, 0, pSpec.homeZ],
              radius: 0.72,
              height: 1.75,
            };
            this.physics.registerNPCPunchTarget(target);
            this.stadiumPlayers.push({
              id: spId,
              team: pSpec.team,
              isKeeper: pSpec.isKeeper,
              entityIds: entIds,
              homeX: pSpec.homeX,
              homeZ: pSpec.homeZ,
              x: pSpec.homeX,
              z: pSpec.homeZ,
              rotY: facingYaw,
              walkTrackOffset,
              fastWalkTrackOffset,
              usingFastTrack: false,
              kickCooldown: 0,
              ragdollSlotIdx: -1,
              ragdollActive: false,
              ragdollTimer: 0,
              ragdollAge: 0,
              ragdollHitCooldown: 0,
              ragdollComX: pSpec.homeX,
              ragdollComY: 0.88,
              ragdollComZ: pSpec.homeZ,
              ragdollVx: 0,
              ragdollVy: 0,
              ragdollVz: 0,
              ragdollPitch: 0,
              ragdollRoll: 0,
              ragdollAngVelX: 0,
              ragdollAngVelY: 0,
              ragdollAngVelZ: 0,
              ragdollJointOffset: -1,
              usingRagdollTrack: false,
              scaleXZ: sXZ,
              scaleY: sY,
              punchTarget: target,
            });
          }
        }
      }

      // Moveable Punchable Primitives & Mid-Level Convex Props in courtyard & ground lobby
      const propSpawns: {
        kind: 'crate' | 'barrel' | 'octacrate' | 'cone' | 'bin';
        name: string;
        pos: [number, number, number];
        mass: number;
        restitution: number;
      }[] = [
        // Front courtyard flanking walkway (mix of pure box primitives + mid-level convex polyhedra)
        { kind: 'crate', name: 'Courtyard_Crate_01', pos: [-2.4, 0.53, 22.8], mass: 1.0, restitution: 0.35 },
        { kind: 'octacrate', name: 'Courtyard_Convex_OctaCrate_01', pos: [2.4, 0.53, 22.8], mass: 1.05, restitution: 0.38 },
        { kind: 'crate', name: 'Courtyard_Crate_03', pos: [-3.8, 0.53, 22.1], mass: 1.1, restitution: 0.35 },
        { kind: 'octacrate', name: 'Courtyard_Convex_OctaCrate_Stack', pos: [-3.8, 1.44, 22.1], mass: 0.9, restitution: 0.40 },
        { kind: 'cone', name: 'Courtyard_Convex_SafetyCone_01', pos: [-1.5, 0.44, 21.5], mass: 0.55, restitution: 0.45 },
        { kind: 'cone', name: 'Courtyard_Convex_SafetyCone_02', pos: [1.5, 0.44, 21.5], mass: 0.55, restitution: 0.45 },
        { kind: 'barrel', name: 'Courtyard_Barrel_01', pos: [-2.2, 0.525, 24.1], mass: 1.25, restitution: 0.42 },
        { kind: 'barrel', name: 'Courtyard_Barrel_02', pos: [2.3, 0.525, 24.2], mass: 1.25, restitution: 0.42 },
        // Inside ground lobby
        { kind: 'crate', name: 'Lobby_Crate_01', pos: [-6.5, 0.45, 11.2], mass: 1.0, restitution: 0.35 },
        { kind: 'octacrate', name: 'Lobby_Convex_Crate_02', pos: [-5.5, 0.45, 11.2], mass: 1.0, restitution: 0.38 },
        { kind: 'bin', name: 'Lobby_Convex_Bin_01', pos: [-2.3, 0.36, 6.2], mass: 0.65, restitution: 0.42 },
        { kind: 'bin', name: 'Lobby_Convex_Bin_02', pos: [2.3, 0.36, 6.2], mass: 0.65, restitution: 0.42 },
        { kind: 'barrel', name: 'Lobby_Barrel_01', pos: [-4.2, 0.525, 9.6], mass: 1.25, restitution: 0.42 },
        ...cityData.propSpawns,
      ];

      for (let i = 0; i < propSpawns.length; i++) {
        const sp = propSpawns[i];
        const meshId =
          sp.kind === 'crate'
            ? crateMeshId
            : sp.kind === 'barrel'
            ? barrelMeshId
            : sp.kind === 'octacrate'
            ? octaCrateMeshId
            : sp.kind === 'cone'
            ? coneMeshId
            : binMeshId;
        const matId =
          sp.kind === 'crate'
            ? crateMatId
            : sp.kind === 'barrel'
            ? barrelMatId
            : sp.kind === 'octacrate'
            ? octaCrateMatId
            : sp.kind === 'cone'
            ? coneMatId
            : binMatId;
        const halfExt: [number, number, number] =
          sp.kind === 'crate' || sp.kind === 'octacrate'
            ? [0.45, 0.45, 0.45]
            : sp.kind === 'barrel'
            ? [0.38, 0.525, 0.38]
            : sp.kind === 'cone'
            ? [0.34, 0.44, 0.34]
            : [0.30, 0.36, 0.30];
        const shape: 'box' | 'cylinder' | 'convex' =
          sp.kind === 'crate' ? 'box' : sp.kind === 'barrel' ? 'cylinder' : 'convex';

        const propMat = Mat4.create();
        Mat4.fromTranslation(sp.pos, propMat);
        const propEntityId = this.entityManager.addEntity({
          meshId,
          materialId: matId,
          worldMatrix: propMat,
          sphereCenter: [sp.pos[0], sp.pos[1], sp.pos[2], 1.2],
          flags: 1,
          animOffset: 0,
          name: sp.name,
        });
        this.physics.addMoveableObject({
          id: `prop_${i}_${sp.name}`,
          entityId: propEntityId,
          name: sp.name,
          position: sp.pos,
          halfExtents: halfExt,
          shape,
          mass: sp.mass,
          restitution: sp.restitution,
        });
      }

      // Configure Player Controller
      this.playerController.position = [0, 0, 25.0];
      this.playerController.cameraTheta = 0.0;
      this.playerController.cameraPhi = 1.25;
      this.playerController.rotationY = Math.PI;
      this.playerController.entityId = playerEntityIds[0] ?? -1;
      this.playerController.extraEntityIds = playerEntityIds.slice(1);

      // Position 3rd Person Camera cleanly behind player looking toward building
      this.camera.target = [0, 1.4, 25.0];
      this.camera.radius = 7.5;
      this.camera.theta = 0.0;
      this.camera.phi = 1.25;
      this.camera.updatePositionFromSpherical();
    }

    // Pre-allocate Minimap vehicle snapshot buffer (zero per-frame alloc)
    this.minimapVehiclesBuf = new Array(this.vehicles.length);
    for (let i = 0; i < this.vehicles.length; i++) {
      this.minimapVehiclesBuf[i] = { x: 0, z: 0, rotY: 0, kind: 'parked', activeAlert: false };
    }
    this.minimapSnapshotBuf.vehicles = this.minimapVehiclesBuf;

    this.updateSmartCulling();
    this.entityManager.uploadToGPU(device);
  }

  /**
   * Zero-allocation per-frame simulation for:
   * - 5 shared Remy skeletal animation tracks (3 walk gaits, 1 911 phone call pose, 1 police officer march)
   * - 24 scaled & outfit-colored street citizens + paired glowing mobile phones
   * - 6 police officers walking at exact Player walkSpeedForward (8.5 m/s) who kick/block criminals
   * - 15 patrolling & intercepting Police Interceptor cars with flashing lightbars & live dynamic ETA
   * - 18 scanning City 0 CCTV surveillance cameras
   */
  private updateCitizensPoliceAndCCTV(deltaSec: number, elapsedSec: number): void {
    const dt = Math.min(deltaSec, 0.05);
    if (this.sirenAudioCooldown > 0) {
      this.sirenAudioCooldown = Math.max(0, this.sirenAudioCooldown - dt);
    }

    if (this.isJailed) {
      this.jailTimeLeft = Math.max(0, this.jailTimeLeft - dt);
      if (this.jailTimeLeft <= 0) {
        this.isJailed = false;
        this.custodyStage = 'RELEASE_PAPER';
      }
    }

    const pPos = this.playerController.position;
    const playerX = pPos[0];
    const playerZ = pPos[2];
    const isDriving = this.playerController.activeVehicleIndex >= 0;
    const custodyLocked = this.isCustodyLocked();

    // Update Gun Shop & Periphery Garbage proximity (zero alloc)
    this.gunShopNearby =
      !custodyLocked &&
      !this.isJailed &&
      this.custodyStage !== 'RELEASE_PAPER' &&
      !isDriving &&
      Math.abs(pPos[1] - this.gunShopCounterPos[1]) < 3.0 &&
      Math.hypot(playerX - this.gunShopCounterPos[0], playerZ - this.gunShopCounterPos[2]) <= 4.2;

    let gBestIdx = -1;
    let gBestDist = 3.2;
    if (!custodyLocked && !this.isJailed && this.custodyStage !== 'RELEASE_PAPER' && !isDriving) {
      for (let i = 0; i < this.garbageItems.length; i++) {
        const g = this.garbageItems[i];
        if (g.collected) continue;
        const d = Math.hypot(g.x - playerX, g.z - playerZ);
        if (d < gBestDist && Math.abs(g.y - pPos[1]) < 2.2) {
          gBestDist = d;
          gBestIdx = i;
        }
      }
    }
    this.nearestGarbageIdx = gBestIdx;
    this.garbageNearby = gBestIdx >= 0;

    if (this.pistolEntityId >= 0) {
      const showPistol = this.hasWeapon && !this.isJailed && !custodyLocked && this.custodyStage !== 'RELEASE_PAPER' && !isDriving;
      this.entityManager.setEntityVisible(this.pistolEntityId, showPistol);
      if (showPistol) {
        const yaw = this.playerController.cameraTheta + Math.PI;
        const sinY = Math.sin(yaw);
        const cosY = Math.cos(yaw);
        const halfY = yaw * 0.5;
        const px = playerX - cosY * 0.24 + sinY * 0.34;
        const py = pPos[1] + 1.05;
        const pz = pPos[2] + sinY * 0.24 + cosY * 0.34;
        Mat4.fromTRSValues(px, py, pz, 0, Math.sin(halfY), 0, Math.cos(halfY), 1.4, 1.4, 1.4, this.scratchPistolMat);
        this.entityManager.updateEntityMatrixXYZ(this.pistolEntityId, this.scratchPistolMat, px, py, pz, 0.8);
      }
    }

    // 1. Evaluate 6 Remy + 6 Cubic shared skeleton tracks into jointMatrices (ZERO heap alloc)
    let activePunchTime = 0;
    for (let i = 0; i < this.policeOfficers.length; i++) {
      const off = this.policeOfficers[i];
      if (off.punchAnimTimer > 0) {
        activePunchTime = Math.max(activePunchTime, 0.45 - off.punchAnimTimer);
      }
    }
    let activeFighterPunchTime = 0;
    for (let i = 0; i < this.citizenAgents.length; i++) {
      const ca = this.citizenAgents[i];
      if (ca.punchSwingTimer > 0) {
        activeFighterPunchTime = Math.max(activeFighterPunchTime, 0.45 - ca.punchSwingTimer);
      }
    }
    const jm = this.entityManager.jointMatrices;
    const simT = this.citizenSimTime;
    if (this.citizenHasSkinning && this.citizenJointCount > 0 && this.citizenAnimController.joints.length > 0) {
      const walkName = this.citizenWalkClipName;
      const phoneName = this.citizenPhoneClipName;
      const punchName = this.citizenPunchClipName;
      const jc = this.citizenJointCount;
      const base = this.citizenJointOffset;

      if (walkName) {
        this.citizenAnimController.evaluateClipAtTime(walkName, simT, jm, base, true);
        this.citizenAnimController.evaluateClipAtTime(walkName, simT + 0.45, jm, base + jc, true);
        this.citizenAnimController.evaluateClipAtTime(walkName, simT * 1.45 + 0.2, jm, base + 2 * jc, true);
        this.citizenAnimController.evaluateClipAtTime(walkName, simT * 1.45 + 0.1, jm, base + 4 * jc, true);
      }
      if (phoneName) {
        this.citizenAnimController.evaluateClipAtTime(phoneName, simT, jm, base + 3 * jc, true);
      }
      if (punchName) {
        const maxPunchT = Math.max(activePunchTime, activeFighterPunchTime);
        this.citizenAnimController.evaluateClipAtTime(punchName, maxPunchT, jm, base + 5 * jc, false);
      }
    }
    if (this.cubicHasSkinning && this.cubicJointCount > 0 && this.cubicAnimController.joints.length > 0) {
      const cBase = this.cubicJointOffset;
      const cJc = this.cubicJointCount;
      this.cubicAnimController.evaluateClipAtTime('Human_Walk_Cycle', simT, jm, cBase, true);
      this.cubicAnimController.evaluateClipAtTime('Human_Walk_Cycle', simT + 0.4, jm, cBase + cJc, true);
      this.cubicAnimController.evaluateClipAtTime('Human_Walk_Cycle', simT * 1.65, jm, cBase + 2 * cJc, true);
      this.cubicAnimController.evaluateClipAtTime('Cubic_Phone_Call', simT, jm, cBase + 3 * cJc, true);
      this.cubicAnimController.evaluateClipAtTime('BVH_Punch_Mocap', activeFighterPunchTime, jm, cBase + 4 * cJc, false);
      this.cubicAnimController.evaluateClipAtTime('BVH_Idle_Mocap', simT, jm, cBase + 5 * cJc, true);
    }

    // 1b. Gently drift high-altitude 3D sky clouds eastward across expanded mega city (zero alloc, mobile throttled)
    const simStep = this.simFrameCounter;
    if (!this.isMobile || simStep % 3 === 0) {
      const cloudDt = this.isMobile ? dt * 3.0 : dt;
      for (let clIdx = 0; clIdx < this.cloudNodes.length; clIdx++) {
        const cl = this.cloudNodes[clIdx];
        cl.x += cl.speed * cloudDt;
        if (cl.x > 410) cl.x = -265;
        Mat4.fromTRSValues(cl.x, cl.y, cl.z, 0, cl.sinH, 0, cl.cosH, cl.scaleX, cl.scaleY, cl.scaleZ, this.tempCloudMat);
        this.entityManager.updateEntityMatrixXYZ(cl.entityId, this.tempCloudMat, cl.x, cl.y, cl.z, cl.radius);
      }
    }

    // 1c. Animate Blazing Fire & Rising Smoke Plumes on Every Wrecked Vehicle (health <= 0, zero alloc)
    let fireSlotIdx = 0;
    for (let vIdx = 0; vIdx < this.vehicles.length && fireSlotIdx < this.vehicleFireSlots.length; vIdx++) {
      const car = this.vehicles[vIdx];
      if (car.health > 0) continue;
      const slot = this.vehicleFireSlots[fireSlotIdx++];
      slot.active = true;
      const sinR = Math.sin(car.rotationY);
      const cosR = Math.cos(car.rotationY);
      const hoodX = car.position[0] + sinR * 0.92;
      const hoodZ = car.position[2] + cosR * 0.92;
      const baseY = car.position[1] + 0.88;

      const flickerXZ = 0.85 + Math.sin(elapsedSec * 16.0 + fireSlotIdx * 1.9) * 0.22;
      const flickerY = 0.92 + Math.cos(elapsedSec * 21.0 + fireSlotIdx * 2.7) * 0.36;
      const flameYaw = (elapsedSec * 2.4 + fireSlotIdx) * 0.5;
      Mat4.fromTRSValues(
        hoodX,
        baseY,
        hoodZ,
        0,
        Math.sin(flameYaw),
        0,
        Math.cos(flameYaw),
        flickerXZ * 1.35,
        flickerY * 1.35,
        flickerXZ * 1.35,
        this.scratchFireMat
      );
      this.entityManager.setEntityVisible(slot.coreEntityId, true);
      this.entityManager.updateEntityMatrixXYZ(slot.coreEntityId, this.scratchFireMat, hoodX, baseY + 0.4, hoodZ, 2.2);

      const smokePhase = (elapsedSec * 0.52 + fireSlotIdx * 0.29) % 1.0;
      const smokeY = baseY + 0.65 + smokePhase * 3.8;
      const smokeScale = 0.85 + smokePhase * 1.75;
      const driftX = hoodX + Math.sin(elapsedSec * 1.4 + fireSlotIdx) * 0.28 + smokePhase * 0.45;
      const driftZ = hoodZ + Math.cos(elapsedSec * 1.2 + fireSlotIdx) * 0.22;
      Mat4.fromTRSValues(driftX, smokeY, driftZ, 0, 0, 0, 1, smokeScale, smokeScale * 0.85, smokeScale, this.scratchFireMat);
      this.entityManager.setEntityVisible(slot.smokeEntityId, true);
      this.entityManager.updateEntityMatrixXYZ(slot.smokeEntityId, this.scratchFireMat, driftX, smokeY, driftZ, 3.0);
    }
    for (let fs = fireSlotIdx; fs < this.vehicleFireSlots.length; fs++) {
      const slot = this.vehicleFireSlots[fs];
      slot.active = false;
      this.entityManager.setEntityVisible(slot.coreEntityId, false);
      this.entityManager.setEntityVisible(slot.smokeEntityId, false);
    }

    // Synchronize AI-control flag & tick 3D Semaphore Traffic Signals (zero alloc)
    const activeVehIdxSync = this.playerController.activeVehicleIndex;
    for (let v = 0; v < this.vehicles.length; v++) {
      this.vehicles[v].isAiControlled = v !== activeVehIdxSync;
    }
    this.semaphoreElapsed += dt;
    for (let sIdx = 0; sIdx < this.semaphoreNodes.length; sIdx++) {
      const sem = this.semaphoreNodes[sIdx];
      const cyc = sem.cycleSeconds;
      const t = ((this.semaphoreElapsed + sem.phaseOffset) % cyc + cyc) % cyc;
      let ew = 0;
      let ns = 0;
      if (t < 6.5) {
        ew = 2; ns = 0; // EW GREEN
      } else if (t < 8.5) {
        ew = 1; ns = 0; // EW YELLOW
      } else if (t < 9.0) {
        ew = 0; ns = 0; // ALL RED clearance
      } else if (t < 15.5) {
        ew = 0; ns = 2; // NS GREEN
      } else if (t < 17.5) {
        ew = 0; ns = 1; // NS YELLOW
      } else {
        ew = 0; ns = 0; // ALL RED clearance
      }
      if (ew !== sem.ewState || ns !== sem.nsState) {
        sem.ewState = ew;
        sem.nsState = ns;
        this.applySemaphoreNodeVisibility(sem);
      }
    }

    // 1d. Cruise AI Ordinary Traffic Cars Across City Streets (Right-Hand Lanes, Semaphores & Smooth Flow)
    const activeVehIdxTraffic = this.playerController.activeVehicleIndex;
    const avesT = DestroyerEngine.PATROL_AVENUES_Z;
    const streetsT = DestroyerEngine.PATROL_STREETS_X;
    const candAxesT = DestroyerEngine.PATROL_TURN_AXES;
    const candDirsT = DestroyerEngine.PATROL_TURN_DIRS;
    const candLanesT = DestroyerEngine.PATROL_TURN_LANES;
    for (let tIdx = 0; tIdx < this.trafficCarAgents.length; tIdx++) {
      const ta = this.trafficCarAgents[tIdx];
      const car = ta.vehicle;
      if (ta.turnCooldown > 0) ta.turnCooldown = Math.max(0, ta.turnCooldown - dt);
      if (ta.stunTimer > 0) ta.stunTimer = Math.max(0, ta.stunTimer - dt);

      // Pause briefly if punched by player or damaged
      if (car.health < ta.prevHealth) {
        ta.prevHealth = car.health;
        ta.stunTimer = Math.max(ta.stunTimer, 1.35);
      } else if (Math.hypot(car.velX, car.velZ) > 1.8) {
        ta.stunTimer = Math.max(ta.stunTimer, 0.65);
      }

      if (ta.vehicleIndex === activeVehIdxTraffic || car.health <= 0 || ta.stunTimer > 0) {
        if (car.health <= 0) car.speed = 0;
        continue;
      }

      car.angularVelY *= Math.max(0, 1.0 - dt * 12.0);
      if (Math.abs(car.angularVelY) < 0.08) car.angularVelY = 0;
      car.velX *= Math.max(0, 1.0 - dt * 9.0);
      car.velZ *= Math.max(0, 1.0 - dt * 9.0);

      let minAvIdx = 0;
      let minAvDist = Infinity;
      for (let a = 0; a < avesT.length; a++) {
        const d = Math.abs(car.position[2] - avesT[a]);
        if (d < minAvDist) { minAvDist = d; minAvIdx = a; }
      }
      let minStIdx = 0;
      let minStDist = Infinity;
      for (let s = 0; s < streetsT.length; s++) {
        const d = Math.abs(car.position[0] - streetsT[s]);
        if (d < minStDist) { minStDist = d; minStIdx = s; }
      }

      // Snap laneCoord cleanly onto nearest right-hand lane if drifting off road
      if (ta.patrolAxis === 'x' && Math.abs(car.position[2] - ta.laneCoord) > 5.2) {
        if (minAvDist <= minStDist) {
          ta.laneCoord = this.getRightHandLane(avesT[minAvIdx], 'x', ta.patrolDir);
        } else {
          ta.patrolAxis = 'z';
          ta.laneCoord = this.getRightHandLane(streetsT[minStIdx], 'z', ta.patrolDir);
        }
      } else if (ta.patrolAxis === 'z' && Math.abs(car.position[0] - ta.laneCoord) > 5.2) {
        if (minStDist <= minAvDist) {
          ta.laneCoord = this.getRightHandLane(streetsT[minStIdx], 'z', ta.patrolDir);
        } else {
          ta.patrolAxis = 'x';
          ta.laneCoord = this.getRightHandLane(avesT[minAvIdx], 'x', ta.patrolDir);
        }
      }

      // Decision at intersection entry -> right-hand lane turn (left/right/straight)
      if (ta.turnCooldown <= 0) {
        if (ta.patrolAxis === 'x' && minStDist < 3.2 && minAvDist < 5.0) {
          const ik = minAvIdx * 9 + minStIdx;
          if (ik !== ta.lastIntersectionKey) {
            ta.lastIntersectionKey = ik;
            ta.turnCooldown = 1.6;
            const stX = streetsT[minStIdx];
            const avZ = avesT[minAvIdx];
            let nC = 0;
            if (ta.patrolDir > 0 ? stX < 284 : stX > -220) {
              candAxesT[nC] = 'x';
              candDirsT[nC] = ta.patrolDir;
              candLanesT[nC] = this.getRightHandLane(avZ, 'x', ta.patrolDir);
              nC++;
            }
            if (avZ > -170) {
              candAxesT[nC] = 'z';
              candDirsT[nC] = -1;
              candLanesT[nC] = this.getRightHandLane(stX, 'z', -1);
              nC++;
            }
            if (avZ < 240) {
              candAxesT[nC] = 'z';
              candDirsT[nC] = 1;
              candLanesT[nC] = this.getRightHandLane(stX, 'z', 1);
              nC++;
            }
            if (nC > 0) {
              ta.turnSeed = (Math.imul(ta.turnSeed, 1664525) + 1013904223) >>> 0;
              const pick = (ta.turnSeed >>> 16) % nC;
              ta.patrolAxis = candAxesT[pick];
              ta.patrolDir = candDirsT[pick];
              ta.laneCoord = candLanesT[pick];
            }
          }
        } else if (ta.patrolAxis === 'z' && minAvDist < 3.2 && minStDist < 5.0) {
          const ik = minAvIdx * 9 + minStIdx;
          if (ik !== ta.lastIntersectionKey) {
            ta.lastIntersectionKey = ik;
            ta.turnCooldown = 1.6;
            const stX = streetsT[minStIdx];
            const avZ = avesT[minAvIdx];
            let nC = 0;
            if (ta.patrolDir > 0 ? avZ < 240 : avZ > -170) {
              candAxesT[nC] = 'z';
              candDirsT[nC] = ta.patrolDir;
              candLanesT[nC] = this.getRightHandLane(stX, 'z', ta.patrolDir);
              nC++;
            }
            if (stX > -220) {
              candAxesT[nC] = 'x';
              candDirsT[nC] = -1;
              candLanesT[nC] = this.getRightHandLane(avZ, 'x', -1);
              nC++;
            }
            if (stX < 284) {
              candAxesT[nC] = 'x';
              candDirsT[nC] = 1;
              candLanesT[nC] = this.getRightHandLane(avZ, 'x', 1);
              nC++;
            }
            if (nC > 0) {
              ta.turnSeed = (Math.imul(ta.turnSeed, 1664525) + 1013904223) >>> 0;
              const pick = (ta.turnSeed >>> 16) % nC;
              ta.patrolAxis = candAxesT[pick];
              ta.patrolDir = candDirsT[pick];
              ta.laneCoord = candLanesT[pick];
            }
          }
        }
      }

      // Compute desired heading, smooth yaw alignment, semaphore stop-line & platoon hazard speed cap
      if (ta.patrolAxis === 'x') {
        if (car.position[0] > 288 && ta.patrolDir > 0) {
          ta.patrolDir = -1;
          ta.laneCoord = this.getRightHandLane(avesT[minAvIdx], 'x', -1);
        } else if (car.position[0] < -224 && ta.patrolDir < 0) {
          ta.patrolDir = 1;
          ta.laneCoord = this.getRightHandLane(avesT[minAvIdx], 'x', 1);
        }
      } else {
        if (car.position[2] > 244 && ta.patrolDir > 0) {
          ta.patrolDir = -1;
          ta.laneCoord = this.getRightHandLane(streetsT[minStIdx], 'z', -1);
        } else if (car.position[2] < -174 && ta.patrolDir < 0) {
          ta.patrolDir = 1;
          ta.laneCoord = this.getRightHandLane(streetsT[minStIdx], 'z', 1);
        }
      }

      const desYaw =
        ta.patrolAxis === 'x'
          ? (ta.patrolDir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5)
          : (ta.patrolDir > 0 ? 0 : Math.PI);
      let yd = desYaw - car.rotationY;
      while (yd > Math.PI) yd -= Math.PI * 2;
      while (yd < -Math.PI) yd += Math.PI * 2;
      const absYd = Math.abs(yd);
      const turnRate = car.speed > 1.0 ? 4.8 : 2.6;
      const mt = turnRate * dt;
      car.rotationY += absYd <= mt ? yd : Math.sign(yd) * mt;

      // Semaphore & forward platoon/pedestrian/wall speed limit
      let targetSpeed = ta.speed * (absYd > 0.35 ? 0.58 : 1.0);
      targetSpeed = Math.min(targetSpeed, this.getSemaphoreSpeedLimit(car.position[0], car.position[2], ta.patrolAxis, ta.patrolDir, ta.speed));
      const carDxP = car.position[0] - playerX;
      const carDzP = car.position[2] - playerZ;
      const avoidWalls = !this.isMobile || carDxP * carDxP + carDzP * carDzP < 5625;
      const hazardScale = this.getForwardHazardScale(
        ta.vehicleIndex,
        car.position[0],
        car.position[2],
        car.rotationY,
        isDriving,
        playerX,
        pPos[1],
        playerZ,
        car.position[1],
        avoidWalls
      );
      targetSpeed *= hazardScale;

      // Smooth acceleration / braking inertia
      const accelStep = targetSpeed < car.speed ? 22.0 * dt : 9.5 * dt;
      if (Math.abs(targetSpeed - car.speed) <= accelStep) {
        car.speed = targetSpeed;
      } else {
        car.speed += Math.sign(targetSpeed - car.speed) * accelStep;
      }

      // Track stuck only when trying to drive (not patiently waiting at red light/traffic)
      if (targetSpeed > 2.5) {
        ta.stuckTimer += dt;
        if (ta.stuckTimer >= 1.65) {
          const disp = Math.hypot(car.position[0] - ta.lastSampleX, car.position[2] - ta.lastSampleZ);
          ta.lastSampleX = car.position[0];
          ta.lastSampleZ = car.position[2];
          ta.stuckTimer = 0;
          if (disp < 1.1 && ta.turnCooldown <= 0) {
            ta.turnCooldown = 1.5;
            ta.patrolDir = (ta.patrolDir === 1 ? -1 : 1) as 1 | -1;
            const rc = ta.patrolAxis === 'x' ? avesT[minAvIdx] : streetsT[minStIdx];
            ta.laneCoord = this.getRightHandLane(rc, ta.patrolAxis, ta.patrolDir);
          }
        }
      } else {
        ta.stuckTimer = 0;
        ta.lastSampleX = car.position[0];
        ta.lastSampleZ = car.position[2];
      }

      if (car.speed <= 0.05) {
        car.speed = 0;
        continue;
      }

      if (ta.patrolAxis === 'x') {
        car.position[2] += (ta.laneCoord - car.position[2]) * Math.min(1.0, dt * 3.2);
      } else {
        car.position[0] += (ta.laneCoord - car.position[0]) * Math.min(1.0, dt * 3.2);
      }
      const moveVx = Math.sin(car.rotationY) * car.speed;
      const moveVz = Math.cos(car.rotationY) * car.speed;
      const res = this.physics.resolveVehicleMovement(
        car.position[0],
        car.position[1],
        car.position[2],
        moveVx * dt,
        moveVz * dt,
        car.rotationY,
        car.colliderId,
        car.speed,
        car
      );
      car.position[0] = Math.max(-260, Math.min(420, res.x));
      car.position[1] = car.position[1] + (res.y - car.position[1]) * Math.min(1.0, dt * 16.0);
      car.position[2] = Math.max(-268, Math.min(275, res.z));
      if (res.collided && ta.turnCooldown <= 0) {
        ta.turnCooldown = 1.5;
        ta.patrolDir = (ta.patrolDir === 1 ? -1 : 1) as 1 | -1;
        const rc = ta.patrolAxis === 'x' ? avesT[minAvIdx] : streetsT[minStIdx];
        ta.laneCoord = this.getRightHandLane(rc, ta.patrolAxis, ta.patrolDir);
      }
      this.physics.updateVehicleCollider(car.colliderId, car.position[0], car.position[1], car.position[2], car.rotationY);
      const qcx = Math.cos(car.tiltX * 0.5), qsx = Math.sin(car.tiltX * 0.5);
      const qcy = Math.cos(car.rotationY * 0.5), qsy = Math.sin(car.rotationY * 0.5);
      const qcz = Math.cos(car.tiltZ * 0.5), qsz = Math.sin(car.tiltZ * 0.5);
      Mat4.fromTRSValues(
        car.position[0], car.position[1], car.position[2],
        qcy * qsx * qcz + qsy * qcx * qsz,
        qsy * qcx * qcz - qcy * qsx * qsz,
        qcy * qcx * qsz - qsy * qsx * qcz,
        qcy * qcx * qcz + qsy * qsx * qsz,
        1, 1, 1,
        this.tempPropMat
      );
      for (let eIdx = 0; eIdx < car.entityIds.length; eIdx++) {
        this.entityManager.updateEntityMatrixXYZ(car.entityIds[eIdx], this.tempPropMat, car.position[0], car.position[1], car.position[2], 3.2);
      }
    }

    // 2. Check Vehicle-to-Human Collisions (ANY moving car hits street citizens & beat cops -> full Ragdoll Launch!)
    const activeVehIdxNow = this.playerController.activeVehicleIndex;
    for (let vIdx = 0; vIdx < this.vehicles.length; vIdx++) {
      const car = this.vehicles[vIdx];
      const sinC = Math.sin(car.rotationY);
      const cosC = Math.cos(car.rotationY);
      const carVx = sinC * car.speed + car.velX;
      const carVz = cosC * car.speed + car.velZ;
      const carSpeed = Math.hypot(carVx, carVz);
      if (carSpeed < 1.8) continue;

      const cx = car.position[0];
      const cy = car.position[1];
      const cz = car.position[2];
      const dirX = carVx / carSpeed;
      const dirZ = carVz / carSpeed;
      const isPlayerCar = vIdx === activeVehIdxNow;

      // Test against all street citizens
      for (let i = 0; i < this.citizenAgents.length; i++) {
        const c = this.citizenAgents[i];
        if (c.ragdollHitCooldown > 0) continue;
        const hx = c.ragdollActive ? c.ragdollComX : c.x;
        const hz = c.ragdollActive ? c.ragdollComZ : c.z;
        const hy = c.ragdollActive ? c.ragdollComY : 0.85;
        const dx = hx - cx;
        const dz = hz - cz;
        if (dx * dx + dz * dz > 12.25) continue;
        if (Math.abs(hy - cy) > 2.0) continue;

        const localX = dx * cosC - dz * sinC;
        const localZ = dx * sinC + dz * cosC;
        if (Math.abs(localX) < 1.38 && Math.abs(localZ) < 2.55) {
          const latSign = localX >= 0 ? 1 : -1;
          const sideImpulse = 1.8 + carSpeed * 0.24;
          const fwdImpulse = Math.max(6.8, carSpeed * 1.18);
          const upImpulse = Math.min(11.8, 3.8 + carSpeed * 0.38);
          const impX = dirX * fwdImpulse + cosC * latSign * sideImpulse;
          const impZ = dirZ * fwdImpulse - sinC * latSign * sideImpulse;
          const spinRoll = latSign * (2.5 + carSpeed * 0.25);

          car.tiltX = -dirZ * Math.min(0.08, carSpeed * 0.004);
          car.tiltZ = dirX * Math.min(0.08, carSpeed * 0.004);
          this.launchCitizenRagdoll(
            i,
            impX,
            upImpulse,
            impZ,
            spinRoll,
            5.8,
            isPlayerCar || carSpeed > 7.5 ? `${c.name} (Hit & Run 911!)` : undefined,
            true
          );
        }
      }

      // Test against active police officers (exclude escort officer during arrest transport!)
      if (carSpeed >= (isPlayerCar ? 3.2 : 7.5)) {
        for (let i = 0; i < this.policeOfficers.length; i++) {
          const off = this.policeOfficers[i];
          if (!off.activeInScene || off.ragdollHitCooldown > 0) continue;
          if (custodyLocked && i === this.custodyOfficerIdx) continue;
          const hx = off.ragdollActive ? off.ragdollComX : off.x;
          const hz = off.ragdollActive ? off.ragdollComZ : off.z;
          const hy = off.ragdollActive ? off.ragdollComY : off.y + 0.85;
          const dx = hx - cx;
          const dz = hz - cz;
          if (dx * dx + dz * dz > 12.25) continue;
          if (Math.abs(hy - cy) > 2.0) continue;

          const localX = dx * cosC - dz * sinC;
          const localZ = dx * sinC + dz * cosC;
          if (Math.abs(localX) < 1.38 && Math.abs(localZ) < 2.55) {
            const latSign = localX >= 0 ? 1 : -1;
            const impX = dirX * Math.max(7.2, carSpeed * 1.12) + cosC * latSign * 2.2;
            const impZ = dirZ * Math.max(7.2, carSpeed * 1.12) - sinC * latSign * 2.2;
            const upImpulse = Math.min(11.0, 3.6 + carSpeed * 0.34);
            this.launchOfficerRagdoll(i, impX, upImpulse, impZ, latSign * 3.8, 4.6);
            if (isPlayerCar) {
              this.onBigCrimeCommitted(hx, 0, hz, `${off.name} (Vehicle Assault!)`);
            }
          }
        }
      }

      // Test against Stadium Footballers if vehicle enters Metro Arena Pitch (fast recovery so they keep playing football!)
      if (cx > 296 && cx < 406 && cz > 8 && cz < 130 && this.stadiumPlayers.length > 0) {
        for (let i = 0; i < this.stadiumPlayers.length; i++) {
          const sp = this.stadiumPlayers[i];
          if (sp.ragdollHitCooldown > 0) continue;
          const hx = sp.ragdollActive ? sp.ragdollComX : sp.x;
          const hz = sp.ragdollActive ? sp.ragdollComZ : sp.z;
          const hy = sp.ragdollActive ? sp.ragdollComY : 0.85;
          const dx = hx - cx;
          const dz = hz - cz;
          if (dx * dx + dz * dz > 12.25 || Math.abs(hy - cy) > 2.2) continue;
          const localX = dx * cosC - dz * sinC;
          const localZ = dx * sinC + dz * cosC;
          if (Math.abs(localX) < 1.38 && Math.abs(localZ) < 2.55) {
            const latSign = localX >= 0 ? 1 : -1;
            if (carSpeed < 3.2 && !sp.ragdollActive) {
              // Gentle nudge: step aside and keep playing immediately
              sp.x += (cosC * latSign * 0.45 + dirX * 0.3);
              sp.z += (-sinC * latSign * 0.45 + dirZ * 0.3);
            } else {
              const sideImpulse = 1.8 + carSpeed * 0.22;
              const fwdImpulse = Math.max(6.2, carSpeed * 0.95);
              const upImpulse = Math.min(8.2, 2.8 + carSpeed * 0.28);
              const impX = dirX * fwdImpulse + cosC * latSign * sideImpulse;
              const impZ = dirZ * fwdImpulse - sinC * latSign * sideImpulse;
              car.tiltX = -dirZ * Math.min(0.08, carSpeed * 0.004);
              car.tiltZ = dirX * Math.min(0.08, carSpeed * 0.004);
              this.launchStadiumPlayerRagdoll(i, impX, upImpulse, impZ, latSign * (2.4 + carSpeed * 0.20), 1.15);
            }
          }
        }
      }
    }

    // 2a. Pedestrians scatter & run away when a player vehicle speeds close by or rams vehicles/props nearby
    if (isDriving && activeVehIdxNow >= 0 && this.vehicles[activeVehIdxNow]) {
      const pCar = this.vehicles[activeVehIdxNow];
      const pCarSpd = Math.hypot(
        Math.sin(pCar.rotationY) * pCar.speed + pCar.velX,
        Math.cos(pCar.rotationY) * pCar.speed + pCar.velZ
      );
      if (pCarSpd >= 5.5 || pCar.impactCooldown > 0.15) {
        const panicRadius = pCar.impactCooldown > 0.15 ? 30.0 : pCarSpd >= 11.0 ? 22.0 : 14.0;
        const panicSq = panicRadius * panicRadius;
        const pCarX = pCar.position[0];
        const pCarZ = pCar.position[2];
        for (let i = 0; i < this.citizenAgents.length; i++) {
          const c = this.citizenAgents[i];
          if (c.ragdollActive) continue;
          const dx = c.x - pCarX;
          const dz = c.z - pCarZ;
          if (dx * dx + dz * dz <= panicSq) {
            c.aggroTimer = 0;
            c.phoneCallTimer = 0;
            c.fleeTimer = Math.max(c.fleeTimer, 6.5);
          }
        }
      }
    }

    // 2b. Update 30 Street Citizens (Remy + Cubic Custom, Unique Props, Contact Walk-Interrupt Push, & FLEE / FIGHTER / CALLER AI)
    for (let i = 0; i < this.citizenAgents.length; i++) {
      const c = this.citizenAgents[i];
      const cDxP = c.x - playerX;
      const cDzP = c.z - playerZ;
      const isStaggeredMobile =
        this.isMobile &&
        !c.ragdollActive &&
        c.aggroTimer <= 0 &&
        c.phoneCallTimer <= 0 &&
        c.stumbleTimer <= 0 &&
        c.ragdollHitCooldown <= 0 &&
        Math.abs(c.pushVelX) <= 0.05 &&
        Math.abs(c.pushVelZ) <= 0.05 &&
        cDxP * cDxP + cDzP * cDzP > 3025;
      if (isStaggeredMobile && ((i + simStep) & 1) !== 0) {
        continue;
      }
      const cDt = isStaggeredMobile ? Math.min(dt * 2.0, 0.08) : dt;

      if (c.ragdollHitCooldown > 0) c.ragdollHitCooldown = Math.max(0, c.ragdollHitCooldown - cDt);
      if (c.stumbleTimer > 0) c.stumbleTimer = Math.max(0, c.stumbleTimer - cDt);
      if (c.animPauseTimer > 0) c.animPauseTimer = Math.max(0, c.animPauseTimer - cDt);
      if (c.phoneCallTimer > 0) c.phoneCallTimer = Math.max(0, c.phoneCallTimer - cDt);
      if (c.fleeTimer > 0) c.fleeTimer = Math.max(0, c.fleeTimer - cDt);
      if (c.aggroTimer > 0) c.aggroTimer = Math.max(0, c.aggroTimer - cDt);
      if (c.punchSwingTimer > 0) c.punchSwingTimer = Math.max(0, c.punchSwingTimer - cDt);
      if (c.attackCooldown > 0) c.attackCooldown = Math.max(0, c.attackCooldown - cDt);

      if (c.ragdollActive) {
        this.stepAndRenderRagdoll(cDt, c, i * 0.37);
        c.punchTarget.position[0] = c.ragdollComX;
        c.punchTarget.position[1] = Math.max(0, c.ragdollComY - 0.85);
        c.punchTarget.position[2] = c.ragdollComZ;
        if (c.ragdollTimer <= 0 && Math.hypot(c.ragdollVx, c.ragdollVz) < 0.35 && c.ragdollVy === 0) {
          c.ragdollActive = false;
          c.usingRagdollTrack = false;
          c.x = c.ragdollComX;
          c.z = c.ragdollComZ;
          c.ragdollPitch = 0;
          c.ragdollRoll = 0;
          c.punchTarget.position[1] = 0;
          const recoverOffset =
            c.fleeTimer > 0 ? c.fastWalkTrackOffset : c.phoneCallTimer > 0 ? c.phoneTrackOffset : c.walkTrackOffset;
          c.usingPhoneTrack = c.fleeTimer <= 0 && c.phoneCallTimer > 0;
          c.usingPunchTrack = false;
          c.usingIdleTrack = false;
          for (let p = 0; p < c.entityIds.length; p++) {
            this.entityManager.setEntityAnimOffset(c.entityIds[p], recoverOffset);
          }
          if (c.phoneEntityId >= 0) this.entityManager.setEntityVisible(c.phoneEntityId, true);
          if (c.propEntityId >= 0) this.entityManager.setEntityVisible(c.propEntityId, true);
        }
        continue;
      }

      // Momentary contact collision: gentle position push + damped slide + walk animation interrupt (NO airborne ragdoll!)
      if (
        !isDriving &&
        !custodyLocked &&
        !this.isJailed &&
        this.custodyStage !== 'RELEASE_PAPER' &&
        Math.abs(pPos[1]) < 1.65
      ) {
        const bdx = c.x - playerX;
        const bdz = c.z - playerZ;
        const contactR = 0.88 * c.scaleXZ;
        const distSq = bdx * bdx + bdz * bdz;
        if (distSq < contactR * contactR) {
          const dist = Math.sqrt(distSq);
          const nx = dist > 0.001 ? bdx / dist : Math.sin(this.playerController.rotationY);
          const nz = dist > 0.001 ? bdz / dist : Math.cos(this.playerController.rotationY);
          const overlap = contactR - dist + 0.08;
          c.x += nx * overlap * 0.72;
          c.z += nz * overlap * 0.72;
          pPos[0] -= nx * overlap * 0.28;
          pPos[2] -= nz * overlap * 0.28;
          const pSpeed = Math.abs(this.playerController.currentSpeed);
          const bumpPush = Math.max(1.8, Math.min(4.6, 1.8 + pSpeed * 0.34));
          c.pushVelX = nx * bumpPush;
          c.pushVelZ = nz * bumpPush;
          if (c.stumbleTimer <= 0.1) {
            c.stumbleTimer = 0.55;
            c.animPauseTimer = 0.42;
          }
        }
      }

      // Apply damped positional slide when bumped by player
      if (Math.abs(c.pushVelX) > 0.05 || Math.abs(c.pushVelZ) > 0.05) {
        this.scratchAgentPos[0] = c.x;
        this.scratchAgentPos[1] = 0;
        this.scratchAgentPos[2] = c.z;
        this.scratchAgentDisp[0] = c.pushVelX * cDt;
        this.scratchAgentDisp[1] = 0;
        this.scratchAgentDisp[2] = c.pushVelZ * cDt;
        const bumpRes = this.physics.updateCharacterPhysics(this.scratchAgentPos, this.scratchAgentDisp, 0.38, 1.75);
        c.x = Math.max(-260, Math.min(420, bumpRes.newPos[0]));
        c.z = Math.max(-268, Math.min(275, bumpRes.newPos[2]));
        const damp = Math.max(0, 1.0 - cDt * 6.5);
        c.pushVelX *= damp;
        c.pushVelZ *= damp;
      }

      const isFighting = c.aggroTimer > 0 && !this.isJailed && !custodyLocked;
      const isFleeing = !isFighting && c.fleeTimer > 0;
      const isCalling = !isFighting && !isFleeing && c.phoneCallTimer > 0;

      if (c.stumbleTimer <= 0) {
        if (isFighting) {
          const fdx = playerX - c.x;
          const fdz = playerZ - c.z;
          const distP = Math.hypot(fdx, fdz);
          c.rotY = Math.atan2(fdx, fdz);
          if (distP > 1.55 && distP < 42.0) {
            const step = 5.4 * cDt;
            this.scratchAgentPos[0] = c.x;
            this.scratchAgentPos[1] = 0;
            this.scratchAgentPos[2] = c.z;
            this.scratchAgentDisp[0] = (fdx / distP) * step;
            this.scratchAgentDisp[1] = 0;
            this.scratchAgentDisp[2] = (fdz / distP) * step;
            const res = this.physics.updateCharacterPhysics(this.scratchAgentPos, this.scratchAgentDisp, 0.38, 1.75);
            c.x = Math.max(-260, Math.min(420, res.newPos[0]));
            c.z = Math.max(-268, Math.min(275, res.newPos[2]));
          } else if (distP <= 1.85 && !isDriving && c.attackCooldown <= 0 && Math.abs(pPos[1]) < 1.8) {
            c.attackCooldown = 1.15;
            c.punchSwingTimer = 0.42;
            this.playerController.applyPoliceKnockback(fdx, fdz, 3.6);
            this.playerController.energy = Math.max(0.05, this.playerController.energy - 0.08);
          } else if (distP >= 42.0) {
            c.aggroTimer = 0;
          }
        } else if (isFleeing) {
          const adx = c.x - playerX;
          const adz = c.z - playerZ;
          const distA = Math.hypot(adx, adz) || 1;
          const dirFx = adx / distA;
          const dirFz = adz / distA;
          const step = 6.8 * cDt;
          this.scratchAgentPos[0] = c.x;
          this.scratchAgentPos[1] = 0;
          this.scratchAgentPos[2] = c.z;
          this.scratchAgentDisp[0] = dirFx * step;
          this.scratchAgentDisp[1] = 0;
          this.scratchAgentDisp[2] = dirFz * step;
          const res = this.physics.updateCharacterPhysics(this.scratchAgentPos, this.scratchAgentDisp, 0.38, 1.75);
          const moved = Math.hypot(res.newPos[0] - c.x, res.newPos[2] - c.z);
          if (moved < step * 0.28) {
            // Slide along building corner instead of running against a facade
            const side = i % 2 === 0 ? 1 : -1;
            const tanX = -dirFz * side;
            const tanZ = dirFx * side;
            this.scratchAgentPos[0] = c.x;
            this.scratchAgentPos[1] = 0;
            this.scratchAgentPos[2] = c.z;
            this.scratchAgentDisp[0] = tanX * step;
            this.scratchAgentDisp[1] = 0;
            this.scratchAgentDisp[2] = tanZ * step;
            const resTan = this.physics.updateCharacterPhysics(this.scratchAgentPos, this.scratchAgentDisp, 0.38, 1.75);
            c.x = Math.max(-260, Math.min(420, resTan.newPos[0]));
            c.z = Math.max(-268, Math.min(275, resTan.newPos[2]));
            c.rotY = Math.atan2(tanX, tanZ);
          } else {
            c.x = Math.max(-260, Math.min(420, res.newPos[0]));
            c.z = Math.max(-268, Math.min(275, res.newPos[2]));
            c.rotY = Math.atan2(dirFx, dirFz);
          }
          if (distA > 54.0) {
            c.fleeTimer = Math.min(c.fleeTimer, 0.35);
          }
        } else if (isCalling) {
          c.rotY = Math.atan2(playerX - c.x, playerZ - c.z);
        } else {
          if (c.axis === 'x') {
            c.x += c.dir * c.walkSpeed * cDt;
            if (c.x > c.maxBound) { c.x = c.maxBound; c.dir = -1; }
            else if (c.x < c.minBound) { c.x = c.minBound; c.dir = 1; }
            c.rotY = c.dir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
          } else {
            c.z += c.dir * c.walkSpeed * cDt;
            if (c.z > c.maxBound) { c.z = c.maxBound; c.dir = -1; }
            else if (c.z < c.minBound) { c.z = c.minBound; c.dir = 1; }
            c.rotY = c.dir > 0 ? 0 : Math.PI;
          }
        }
      }

      const wantPauseIdle = c.animPauseTimer > 0;
      const wantPunch = !wantPauseIdle && c.punchSwingTimer > 0;
      const wantPhone = !wantPauseIdle && !wantPunch && isCalling;
      if (
        wantPauseIdle !== c.usingIdleTrack ||
        wantPunch !== c.usingPunchTrack ||
        wantPhone !== c.usingPhoneTrack ||
        c.usingRagdollTrack ||
        isFleeing ||
        isFighting
      ) {
        c.usingRagdollTrack = false;
        c.usingIdleTrack = wantPauseIdle;
        c.usingPunchTrack = wantPunch;
        c.usingPhoneTrack = wantPhone;
        const targetOffset = wantPauseIdle
          ? c.idleTrackOffset
          : wantPunch
          ? c.punchTrackOffset
          : wantPhone
          ? c.phoneTrackOffset
          : isFleeing || isFighting
          ? c.fastWalkTrackOffset
          : c.walkTrackOffset;
        for (let p = 0; p < c.entityIds.length; p++) {
          this.entityManager.setEntityAnimOffset(c.entityIds[p], targetOffset);
        }
      }

      c.punchTarget.position[0] = c.x;
      c.punchTarget.position[1] = 0;
      c.punchTarget.position[2] = c.z;

      const wobbleZ = c.stumbleTimer > 0 ? Math.sin(c.stumbleTimer * 18.0) * 0.14 : 0;
      const yawH = c.rotY * 0.5;
      const wobH = wobbleZ * 0.5;
      const yc = Math.cos(yawH), ys = Math.sin(yawH);
      const wc = Math.cos(wobH), ws = Math.sin(wobH);
      Mat4.fromTRSValues(
        c.x, 0, c.z,
        ws * yc, ys * wc, ws * ys, yc * wc,
        c.scaleXZ, c.scaleY, c.scaleXZ,
        this.tempCitizenMat
      );
      for (let p = 0; p < c.entityIds.length; p++) {
        this.entityManager.updateEntityMatrixXYZ(c.entityIds[p], this.tempCitizenMat, c.x, 0.9 * c.scaleY, c.z, 1.9);
      }

      const sinR = Math.sin(c.rotY);
      const cosR = Math.cos(c.rotY);
      if (c.phoneEntityId >= 0) {
        this.entityManager.setEntityVisible(c.phoneEntityId, true);
        const localX = (wantPhone ? -0.22 : -0.27) * c.scaleXZ;
        const localY = (wantPhone ? 1.46 : 0.88) * c.scaleY;
        const localZ = (wantPhone ? 0.14 : 0.08) * c.scaleXZ;
        const px = c.x + localX * cosR + localZ * sinR;
        const pz = c.z - localX * sinR + localZ * cosR;
        Mat4.fromTRSValues(px, localY, pz, 0, ys, 0, yc, 1, 1, 1, this.scratchPhoneMat);
        this.entityManager.updateEntityMatrixXYZ(c.phoneEntityId, this.scratchPhoneMat, px, localY, pz, 0.6);
      }

      if (c.propEntityId >= 0) {
        this.entityManager.setEntityVisible(c.propEntityId, true);
        let lx = 0;
        let ly = 1.66;
        let lz = 0;
        if (c.propKind === 'backpack') {
          lx = 0;
          ly = 1.15;
          lz = -0.20;
        } else if (c.propKind === 'briefcase' || c.propKind === 'coffee' || c.propKind === 'wrench') {
          lx = 0.34;
          ly = c.propKind === 'briefcase' ? 0.62 : 0.86;
          lz = c.propKind === 'wrench' ? 0.12 : 0.06;
        } else if (c.propKind === 'sunglasses') {
          lx = 0;
          ly = 1.60;
          lz = 0.02;
        } else {
          // cap, hardhat, headphones sit atop head
          lx = 0;
          ly = 1.72;
          lz = 0.01;
        }
        const prx = c.x + (lx * cosR + lz * sinR) * c.scaleXZ;
        const pry = ly * c.scaleY;
        const prz = c.z + (-lx * sinR + lz * cosR) * c.scaleXZ;
        Mat4.fromTRSValues(prx, pry, prz, 0, ys, 0, yc, c.scaleXZ, c.scaleY, c.scaleXZ, this.scratchPropMat);
        this.entityManager.updateEntityMatrixXYZ(c.propEntityId, this.scratchPropMat, prx, pry, prz, 0.9);
      }
    }

    // 3. Line-of-Sight & Sight-Radius Detection + Crime-Scaled Hiding Timer
    const activeVeh = this.playerController.activeVehicleIndex;
    const playerVehColId =
      activeVeh >= 0 && activeVeh < this.vehicles.length ? this.vehicles[activeVeh].colliderId : '';
    const targetEyeY = pPos[1] + 1.40;

    if (this.policeAlertActive && !this.isJailed && !custodyLocked) {
      let spottedNow = false;

      // Active Foot Officers (30m sight radius + unobstructed wall Line-of-Sight)
      for (let i = 0; i < this.policeOfficers.length; i++) {
        const off = this.policeOfficers[i];
        if (!off.activeInScene || off.ragdollActive || off.stumbleTimer > 0) continue;
        const d = Math.hypot(playerX - off.x, playerZ - off.z);
        if (
          d <= DestroyerEngine.POLICE_OFFICER_SIGHT_RADIUS &&
          Math.abs(pPos[1] - off.y) < 6.0 &&
          this.physics.hasLineOfSight(off.x, off.y + 1.48, off.z, playerX, targetEyeY, playerZ, playerVehColId)
        ) {
          spottedNow = true;
          break;
        }
      }

      // Active Patrol / Dispatched Cruisers (48m sight radius + unobstructed wall Line-of-Sight)
      for (let i = 0; i < this.policeCarAgents.length; i++) {
        const pa = this.policeCarAgents[i];
        const car = pa.vehicle;
        if (pa.vehicleIndex === activeVeh || car.health <= 0) continue;
        if (!pa.alwaysPatrol && !pa.dispatched) continue;
        const d = Math.hypot(playerX - car.position[0], playerZ - car.position[2]);
        if (
          d <= DestroyerEngine.POLICE_CAR_SIGHT_RADIUS &&
          Math.abs(pPos[1] - car.position[1]) < 8.0 &&
          this.physics.hasLineOfSight(
            car.position[0],
            car.position[1] + 1.42,
            car.position[2],
            playerX,
            targetEyeY,
            playerZ,
            car.colliderId,
            playerVehColId
          )
        ) {
          spottedNow = true;
          if (!pa.dispatched) pa.dispatched = true;
        }
      }

      // CCTV Surveillance Cameras (22m sight radius + unobstructed wall/roof Line-of-Sight)
      if (!spottedNow) {
        for (let i = 0; i < this.cctvNodes.length; i++) {
          const cam = this.cctvNodes[i];
          const d = Math.hypot(playerX - cam.x, playerZ - cam.z);
          if (
            d <= DestroyerEngine.CCTV_SIGHT_RADIUS &&
            pPos[1] < 8.0 &&
            this.physics.hasLineOfSight(cam.x, cam.y - 0.15, cam.z, playerX, targetEyeY, playerZ, playerVehColId)
          ) {
            spottedNow = true;
            break;
          }
        }
      }

      this.policeSpotted = spottedNow;
      if (spottedNow) {
        this.lastKnownPlayerX = playerX;
        this.lastKnownPlayerY = pPos[1];
        this.lastKnownPlayerZ = playerZ;
      } else {
        // Countdown only ticks while player stays undetected out of sight / hidden inside a house!
        this.policeAlertTimer = Math.max(0, this.policeAlertTimer - dt);
      }

      if (this.policeAlertTimer <= 0) {
        this.policeAlertActive = false;
        this.policeSpotted = false;
        this.policeHideTotalSeconds = 0;
        this.bigCrimeActive = false;
        this.policeWantedLevel = 0;
        this.policeDispatchCount = 0;
        this.policeNearestDistMeters = 0;
        this.policeEtaSeconds = 0;
        this.policeCallerInfo = '';
        if (this.custodyStage === 'SLOWED') this.custodyStage = 'NONE';
        this.setBillboardWantedMode(false);
        for (let i = 0; i < this.policeOfficers.length; i++) {
          const off = this.policeOfficers[i];
          off.firstPunchLanded = false;
          off.cuffWindupTimer = 0;
          if (off.isCruiserUnit && i !== this.custodyOfficerIdx) {
            off.activeInScene = false;
            off.ragdollActive = false;
            off.usingRagdollTrack = false;
            off.y = -50;
            off.punchTarget.position[1] = -50;
            for (let p = 0; p < off.entityIds.length; p++) {
              this.entityManager.setEntityVisible(off.entityIds[p], false);
            }
          }
        }
        for (let i = 0; i < this.policeCarAgents.length; i++) {
          const pa = this.policeCarAgents[i];
          pa.dispatched = false;
          pa.deployedThisAlert = false;
          pa.blockedTimer = 0;
          pa.evadeTimer = 0;
          pa.patrolTurnCooldown = 0;
          pa.loopWindowTimer = 0;
          pa.loopCumYaw = 0;
          pa.loopEscapeTimer = 0;
          pa.forceDirectTarget = false;
          pa.loopSampleX = pa.vehicle.position[0];
          pa.loopSampleZ = pa.vehicle.position[2];
          pa.lastTrackYaw = pa.vehicle.rotationY;
          if (!pa.alwaysPatrol && pa.vehicle.health > 0 && pa.vehicleIndex !== this.playerController.activeVehicleIndex) {
            pa.vehicle.position[0] = pa.homeX;
            pa.vehicle.position[1] = pa.homeY;
            pa.vehicle.position[2] = pa.homeZ;
            pa.vehicle.rotationY = pa.homeRotY;
            pa.vehicle.speed = 0;
            pa.vehicle.velX = 0;
            pa.vehicle.velZ = 0;
            pa.vehicle.angularVelY = 0;
            pa.vehicle.tiltX = 0;
            pa.vehicle.tiltZ = 0;
            this.physics.updateVehicleCollider(pa.vehicle.colliderId, pa.homeX, pa.homeY, pa.homeZ, pa.homeRotY);
            const hy = pa.homeRotY * 0.5;
            Mat4.fromTRSValues(pa.homeX, pa.homeY, pa.homeZ, 0, Math.sin(hy), 0, Math.cos(hy), 1, 1, 1, this.tempPropMat);
            for (let eIdx = 0; eIdx < pa.vehicle.entityIds.length; eIdx++) {
              this.entityManager.updateEntityMatrixXYZ(pa.vehicle.entityIds[eIdx], this.tempPropMat, pa.homeX, pa.homeY, pa.homeZ, 3.2);
            }
          }
        }
      }
    } else {
      this.policeSpotted = false;
      if (this.custodyStage === 'SLOWED' && this.playerController.arrestSlowdownTimer <= 0) {
        this.custodyStage = 'NONE';
      }
    }

    // 4. Update Police Officers On Foot: Fair chase speed + sight radius/LoS + crisp instant cuff catch!
    const baseOfficerSpeed = 7.4;
    const pursueX = this.policeSpotted ? playerX : this.lastKnownPlayerX;
    const pursueZ = this.policeSpotted ? playerZ : this.lastKnownPlayerZ;
    for (let i = 0; i < this.policeOfficers.length; i++) {
      const off = this.policeOfficers[i];
      if (!off.activeInScene) continue;
      if (off.ragdollHitCooldown > 0) off.ragdollHitCooldown = Math.max(0, off.ragdollHitCooldown - dt);
      if (off.stumbleTimer > 0) off.stumbleTimer = Math.max(0, off.stumbleTimer - dt);
      if (off.kickCooldown > 0) off.kickCooldown = Math.max(0, off.kickCooldown - dt);
      if (off.cuffWindupTimer > 0) off.cuffWindupTimer = Math.max(0, off.cuffWindupTimer - dt);
      if (off.punchAnimTimer > 0) off.punchAnimTimer = Math.max(0, off.punchAnimTimer - dt);

      const isCustodyEscortOfficer = custodyLocked && i === this.custodyOfficerIdx;
      if (!isCustodyEscortOfficer && off.ragdollActive) {
        this.stepAndRenderRagdoll(dt, off, i * 0.43);
        off.punchTarget.position[0] = off.ragdollComX;
        off.punchTarget.position[1] = Math.max(0, off.ragdollComY - 0.85);
        off.punchTarget.position[2] = off.ragdollComZ;
        if (off.ragdollTimer <= 0 && Math.hypot(off.ragdollVx, off.ragdollVz) < 0.35 && off.ragdollVy === 0) {
          off.ragdollActive = false;
          off.usingRagdollTrack = false;
          off.x = off.ragdollComX;
          off.y = Math.max(0, off.ragdollComY - 0.88 * off.scaleY);
          off.z = off.ragdollComZ;
          off.ragdollPitch = 0;
          off.ragdollRoll = 0;
          for (let p = 0; p < off.entityIds.length; p++) {
            this.entityManager.setEntityAnimOffset(off.entityIds[p], off.trackOffset);
          }
        }
        continue;
      }

      if (!isCustodyEscortOfficer && off.stumbleTimer <= 0) {
        if ((this.policeAlertActive || off.isCruiserUnit) && !this.isJailed && !custodyLocked && this.custodyStage !== 'RELEASE_PAPER') {
          const dxP = playerX - off.x;
          const dzP = playerZ - off.z;
          const distPlayer = Math.hypot(dxP, dzP);
          const offCanSeePlayer =
            distPlayer <= DestroyerEngine.POLICE_OFFICER_SIGHT_RADIUS &&
            Math.abs(pPos[1] - off.y) < 6.0 &&
            this.physics.hasLineOfSight(off.x, off.y + 1.48, off.z, playerX, targetEyeY, playerZ, playerVehColId);

          if (offCanSeePlayer) {
            this.policeSpotted = true;
            this.lastKnownPlayerX = playerX;
            this.lastKnownPlayerY = pPos[1];
            this.lastKnownPlayerZ = playerZ;
          }

          const targetX = offCanSeePlayer ? playerX : pursueX;
          const targetZ = offCanSeePlayer ? playerZ : pursueZ;
          const dxT = targetX - off.x;
          const dzT = targetZ - off.z;
          const distT = Math.hypot(dxT, dzT);

          if (distT > (offCanSeePlayer ? 1.15 : 2.4) && distT < 140.0) {
            off.rotY = Math.atan2(dxT, dzT);
            const speedNow = offCanSeePlayer && distPlayer < 3.6 ? 8.8 : baseOfficerSpeed;
            const step = speedNow * dt;
            this.scratchAgentPos[0] = off.x;
            this.scratchAgentPos[1] = off.y;
            this.scratchAgentPos[2] = off.z;
            this.scratchAgentDisp[0] = (dxT / distT) * step;
            this.scratchAgentDisp[1] = 0;
            this.scratchAgentDisp[2] = (dzT / distT) * step;
            const res = this.physics.updateCharacterPhysics(this.scratchAgentPos, this.scratchAgentDisp, 0.4, 1.8);
            off.x = res.newPos[0];
            off.y = Math.max(0, res.newPos[1]);
            off.z = res.newPos[2];
          } else if (!offCanSeePlayer && distT <= 2.4) {
            // Reached last-known 911 spot while criminal is hidden: scan street without x-ray tracking!
            off.rotY += 1.4 * dt;
          }

          // Instant tactical catch: crisp 140ms grab punch with zero far knockback -> immediate custody escort!
          if (!isDriving && distPlayer <= 2.25 && (offCanSeePlayer || distPlayer <= 1.85)) {
            off.rotY = Math.atan2(dxP, dzP);
            if (this.custodyStage === 'SLOWED' && off.cuffWindupTimer <= 0) {
              off.punchAnimTimer = 0.35;
              this.startVisualArrestSequence(`${off.name} Street Takedown`, i);
            } else if (!off.firstPunchLanded) {
              off.firstPunchLanded = true;
              off.punchAnimTimer = 0.24;
              off.cuffWindupTimer = 0.14;
              off.kickCooldown = 0.24;
              this.playerController.applyPoliceSlowdown(3.5);
              this.playerController.currentSpeed = 0;
              this.playerController.applyPoliceKnockback(dxP, dzP, 0.75);
              this.custodyStage = 'SLOWED';
            } else if (off.cuffWindupTimer <= 0 && distPlayer <= 2.75) {
              off.punchAnimTimer = 0.35;
              this.startVisualArrestSequence(`${off.name} Street Takedown`, i);
            }
          }
        } else if (!off.isCruiserUnit) {
          // Physical body contact separation with calm station/street officers
          if (!isDriving && !custodyLocked && !this.isJailed && Math.abs(pPos[1] - off.y) < 1.65) {
            const bdx = off.x - playerX;
            const bdz = off.z - playerZ;
            const distSq = bdx * bdx + bdz * bdz;
            const contactR = 0.84;
            if (distSq < contactR * contactR) {
              const d = Math.sqrt(distSq);
              const nx = d > 0.001 ? bdx / d : 1;
              const nz = d > 0.001 ? bdz / d : 0;
              const push = contactR - d + 0.08;
              off.x += nx * push * 0.5;
              off.z += nz * push * 0.5;
              pPos[0] -= nx * push * 0.5;
              pPos[2] -= nz * push * 0.5;
            }
          }
          const calmSpeed = 1.45;
          if (off.patrolAxis === 'x') {
            off.x += off.patrolDir * calmSpeed * dt;
            if (off.x > off.homeX + off.patrolRange) { off.x = off.homeX + off.patrolRange; off.patrolDir = -1; }
            else if (off.x < off.homeX - off.patrolRange) { off.x = off.homeX - off.patrolRange; off.patrolDir = 1; }
            off.rotY = off.patrolDir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
          } else {
            off.z += off.patrolDir * calmSpeed * dt;
            if (off.z > off.homeZ + off.patrolRange) { off.z = off.homeZ + off.patrolRange; off.patrolDir = -1; }
            else if (off.z < off.homeZ - off.patrolRange) { off.z = off.homeZ - off.patrolRange; off.patrolDir = 1; }
            off.rotY = off.patrolDir > 0 ? 0 : Math.PI;
          }
        }
      }

      const wantPunchTrack = off.punchAnimTimer > 0;
      if (wantPunchTrack !== off.usingPunchTrack || off.usingRagdollTrack) {
        off.usingRagdollTrack = false;
        off.usingPunchTrack = wantPunchTrack;
        const targetOff = wantPunchTrack ? off.punchTrackOffset : off.trackOffset;
        for (let p = 0; p < off.entityIds.length; p++) {
          this.entityManager.setEntityAnimOffset(off.entityIds[p], targetOff);
        }
      }

      off.punchTarget.position[0] = off.x;
      off.punchTarget.position[1] = off.y;
      off.punchTarget.position[2] = off.z;
      const halfY = off.rotY * 0.5;
      Mat4.fromTRSValues(
        off.x, off.y, off.z,
        0, Math.sin(halfY), 0, Math.cos(halfY),
        off.scaleXZ, off.scaleY, off.scaleXZ,
        this.tempCitizenMat
      );
      for (let p = 0; p < off.entityIds.length; p++) {
        this.entityManager.updateEntityMatrixXYZ(off.entityIds[p], this.tempCitizenMat, off.x, off.y + 0.95, off.z, 1.9);
      }
    }

    // 5. Update 15 Police Cruisers (Only 2 Patrol N+S Normally; pursue spotted criminal OR investigate last-known 911 spot!)
    this.policeLightbarTimer += dt;
    const redOn = Math.floor(this.policeLightbarTimer * 8.0) % 2 === 0;
    let liveNearestDist = Infinity;
    let liveBestSpeed = 19.0;
    let anyBlocked = false;
    let minBlockedRemaining = 2.2;
    let activePatrolCounter = 0;

    for (let i = 0; i < this.policeCarAgents.length; i++) {
      const pa = this.policeCarAgents[i];
      const car = pa.vehicle;
      if (pa.ramCooldown > 0) pa.ramCooldown = Math.max(0, pa.ramCooldown - dt);
      if (pa.patrolTurnCooldown > 0) pa.patrolTurnCooldown = Math.max(0, pa.patrolTurnCooldown - dt);

      const isCustodyTransportCar = custodyLocked && i === this.custodyCarIdx;
      if (isCustodyTransportCar) {
        const transportStrobe = this.custodyStage === 'DRIVING_TO_STATION';
        if (pa.barRedEntityId >= 0) this.entityManager.setEntityVisible(pa.barRedEntityId, transportStrobe ? redOn : true);
        if (pa.barBlueEntityId >= 0) this.entityManager.setEntityVisible(pa.barBlueEntityId, transportStrobe ? !redOn : true);
        activePatrolCounter++;
        continue;
      }

      const isActiveDuty = pa.alwaysPatrol || (this.policeAlertActive && pa.dispatched);
      const isBlockingPlayer = pa.blockedTimer > 0.01;
      const strobeActive = (isBlockingPlayer || (this.policeAlertActive && pa.dispatched)) && car.health > 0;
      if (pa.barRedEntityId >= 0) {
        this.entityManager.setEntityVisible(pa.barRedEntityId, strobeActive ? redOn : true);
      }
      if (pa.barBlueEntityId >= 0) {
        this.entityManager.setEntityVisible(pa.barBlueEntityId, strobeActive ? !redOn : true);
      }

      if (pa.vehicleIndex === activeVeh || car.health <= 0) {
        pa.blockedTimer = 0;
        continue;
      }

      // Suppress leftover collision spin on active police cruisers so bumps never trigger endless spinning
      if (isActiveDuty) {
        activePatrolCounter++;
        car.angularVelY *= Math.max(0, 1.0 - dt * 12.0);
        if (Math.abs(car.angularVelY) < 0.08) car.angularVelY = 0;
        car.velX *= Math.max(0, 1.0 - dt * 9.0);
        car.velZ *= Math.max(0, 1.0 - dt * 9.0);
      }

      if (pa.dispatched && this.policeAlertActive) {
        const dToCriminal = Math.hypot(car.position[0] - pursueX, car.position[2] - pursueZ);
        if (dToCriminal < liveNearestDist) {
          liveNearestDist = dToCriminal;
          liveBestSpeed = pa.pursuitSpeed;
        }
      }

      let blockedNow = false;
      if (isActiveDuty && !isDriving && !this.isJailed && !custodyLocked && this.custodyStage !== 'RELEASE_PAPER') {
        const dxP = playerX - car.position[0];
        const dzP = playerZ - car.position[2];
        const sinR = Math.sin(car.rotationY);
        const cosR = Math.cos(car.rotationY);
        const ahead = dxP * sinR + dzP * cosR;
        const side = dxP * cosR - dzP * sinR;
        if (ahead > 1.0 && ahead < 6.8 && Math.abs(side) < 2.15 && Math.abs(car.position[1] - pPos[1]) < 2.2) {
          blockedNow = true;
        }
      }

      let moveVx = 0;
      let moveVz = 0;
      let targetSpeed = 0;

      if (blockedNow) {
        pa.blockedTimer += dt;
        anyBlocked = true;
        const rem = Math.max(0, 2.2 - pa.blockedTimer);
        if (rem < minBlockedRemaining) minBlockedRemaining = rem;
        this.playPoliceSirenBeep();
        targetSpeed = 0;
        if (pa.blockedTimer >= 2.2 && !pa.deployedThisAlert) {
          pa.blockedTimer = 0;
          pa.deployedThisAlert = true;
          this.onCrimeReported(playerX, pPos[1], playerZ, 'Blocked Police Cruiser');
          this.policeSpotted = true;
          this.deployOfficersFromCruiser(i, 1);
        }
      } else {
        pa.blockedTimer = Math.max(0, pa.blockedTimer - dt * 1.5);

        if (!isActiveDuty) {
          targetSpeed = 0;
        } else if (pa.evadeTimer > 0) {
          pa.evadeTimer = Math.max(0, pa.evadeTimer - dt);
          car.rotationY += pa.evadeSign * 1.35 * dt;
          targetSpeed = -6.0;
          moveVx = Math.sin(car.rotationY) * targetSpeed;
          moveVz = Math.cos(car.rotationY) * targetSpeed;
        } else if (this.policeAlertActive && pa.dispatched && !custodyLocked && !this.isJailed && !pa.deployedThisAlert) {
          const dxTrack = pursueX - car.position[0];
          const dzTrack = pursueZ - car.position[2];
          const distTrack = Math.hypot(dxTrack, dzTrack);

          // Path-finding loop detector: sample cumulative rotation & net displacement over 1.6s windows
          let yawDelta = car.rotationY - pa.lastTrackYaw;
          while (yawDelta > Math.PI) yawDelta -= Math.PI * 2;
          while (yawDelta < -Math.PI) yawDelta += Math.PI * 2;
          pa.loopCumYaw += Math.abs(yawDelta);
          pa.lastTrackYaw = car.rotationY;
          pa.loopWindowTimer += dt;

          if (pa.loopEscapeTimer > 0) {
            pa.loopEscapeTimer = Math.max(0, pa.loopEscapeTimer - dt);
          } else if (pa.loopWindowTimer >= 1.6 && distTrack > 7.5) {
            const netDisp = Math.hypot(car.position[0] - pa.loopSampleX, car.position[2] - pa.loopSampleZ);
            const cumYaw = pa.loopCumYaw;
            pa.loopSampleX = car.position[0];
            pa.loopSampleZ = car.position[2];
            pa.loopWindowTimer = 0;
            pa.loopCumYaw = 0;
            // Detected circular driving or wall stall -> route along clean BFS road-grid hop!
            if ((cumYaw > 2.4 && netDisp < 7.5) || netDisp < 1.8) {
              car.angularVelY = 0;
              car.velX = 0;
              car.velZ = 0;
              this.computeRoadNextHop(car.position[0], car.position[2], pursueX, pursueZ);
              pa.forceDirectTarget = false;
              pa.loopBreakTargetX = this.scratchHopX;
              pa.loopBreakTargetZ = this.scratchHopZ;
              pa.loopEscapeTimer = 1.45;
              pa.evadeTimer = 0.25;
            }
          }

          if (distTrack > 7.2) {
            // Check direct unobstructed line of sight when reasonably close; otherwise follow 5x7 city road BFS graph
            let navX = pursueX;
            let navZ = pursueZ;
            const losBlocked =
              distTrack > 22.0 ||
              this.physics.isPathBlockedByStaticWall(
                car.position[0],
                car.position[2],
                dxTrack / Math.max(0.01, distTrack),
                dzTrack / Math.max(0.01, distTrack),
                Math.min(22.0, distTrack - 2.0),
                1.05,
                car.position[1]
              );
            if (pa.loopEscapeTimer > 0) {
              navX = pa.loopBreakTargetX;
              navZ = pa.loopBreakTargetZ;
            } else if (losBlocked) {
              this.computeRoadNextHop(car.position[0], car.position[2], pursueX, pursueZ);
              navX = this.scratchHopX;
              navZ = this.scratchHopZ;
            }

            const dx = navX - car.position[0];
            const dz = navZ - car.position[2];
            const dist = Math.hypot(dx, dz);
            const desiredYaw = Math.atan2(dx, dz);
            let yawDiff = desiredYaw - car.rotationY;
            while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
            while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
            const absYaw = Math.abs(yawDiff);
            const maxTurn = 5.4 * dt;
            car.rotationY += absYaw <= maxTurn ? yawDiff : Math.sign(yawDiff) * maxTurn;
            // Slow smoothly on corners and yield to vehicles ahead so Code-3 interceptors don't pile up
            const alignScale = absYaw > 1.0 ? 0.22 : Math.max(0.32, 1.0 - absYaw / 1.35);
            const rawSpeed = dist > 18.0 ? pa.pursuitSpeed : Math.min(pa.pursuitSpeed, 9.5 + dist * 0.42);
            const hazardScale = this.getForwardHazardScale(
              pa.vehicleIndex,
              car.position[0],
              car.position[2],
              car.rotationY,
              isDriving,
              playerX,
              pPos[1],
              playerZ,
              car.position[1],
              false
            );
            targetSpeed = rawSpeed * alignScale * hazardScale;
            moveVx = Math.sin(car.rotationY) * targetSpeed;
            moveVz = Math.cos(car.rotationY) * targetSpeed;
          } else {
            // Pull up beside target spot & deploy foot officer cleanly
            targetSpeed = 0;
            pa.loopEscapeTimer = 0;
            pa.loopWindowTimer = 0;
            pa.loopCumYaw = 0;
            if (isDriving && activeVeh >= 0 && Math.abs(this.vehicles[activeVeh].speed) < 6.0 && this.policeSpotted) {
              this.playerController.toggleVehicleEntry();
            }
            if (!this.policeSpotted || !isDriving || (activeVeh >= 0 && Math.abs(this.vehicles[activeVeh].speed) < 6.0)) {
              pa.deployedThisAlert = true;
              this.deployOfficersFromCruiser(i, 1);
            }
          }
        } else if (pa.alwaysPatrol) {
          // Big-Radius Full-City Right-Hand Lane Patrol + Semaphore Compliance + Vehicle Yielding
          const aves = DestroyerEngine.PATROL_AVENUES_Z;
          const streets = DestroyerEngine.PATROL_STREETS_X;
          const candAxes = DestroyerEngine.PATROL_TURN_AXES;
          const candDirs = DestroyerEngine.PATROL_TURN_DIRS;
          const candLanes = DestroyerEngine.PATROL_TURN_LANES;

          let minAvIdx = 0;
          let minAvDist = Infinity;
          for (let a = 0; a < aves.length; a++) {
            const d = Math.abs(car.position[2] - aves[a]);
            if (d < minAvDist) { minAvDist = d; minAvIdx = a; }
          }
          let minStIdx = 0;
          let minStDist = Infinity;
          for (let s = 0; s < streets.length; s++) {
            const d = Math.abs(car.position[0] - streets[s]);
            if (d < minStDist) { minStDist = d; minStIdx = s; }
          }

          if (pa.patrolAxis === 'x' && Math.abs(car.position[2] - pa.laneCoord) > 5.2) {
            if (minAvDist <= minStDist) {
              pa.laneCoord = this.getRightHandLane(aves[minAvIdx], 'x', pa.patrolDir);
            } else {
              pa.patrolAxis = 'z';
              pa.laneCoord = this.getRightHandLane(streets[minStIdx], 'z', pa.patrolDir);
            }
          } else if (pa.patrolAxis === 'z' && Math.abs(car.position[0] - pa.laneCoord) > 5.2) {
            if (minStDist <= minAvDist) {
              pa.laneCoord = this.getRightHandLane(streets[minStIdx], 'z', pa.patrolDir);
            } else {
              pa.patrolAxis = 'x';
              pa.laneCoord = this.getRightHandLane(aves[minAvIdx], 'x', pa.patrolDir);
            }
          }

          // Check intersection entry -> randomly pick Left, Right, or Straight onto exact right-hand lane
          if (pa.patrolTurnCooldown <= 0) {
            if (pa.patrolAxis === 'x' && minStDist < 3.2 && minAvDist < 5.0) {
              const interKey = minAvIdx * 9 + minStIdx;
              if (interKey !== pa.lastIntersectionKey) {
                pa.lastIntersectionKey = interKey;
                pa.patrolTurnCooldown = 1.65;
                const stX = streets[minStIdx];
                const avZ = aves[minAvIdx];
                let nCand = 0;
                const canStraight = pa.patrolDir > 0 ? stX < 284 : stX > -220;
                if (canStraight) {
                  candAxes[nCand] = 'x';
                  candDirs[nCand] = pa.patrolDir;
                  candLanes[nCand] = this.getRightHandLane(avZ, 'x', pa.patrolDir);
                  nCand++;
                }
                if (avZ > -170) {
                  candAxes[nCand] = 'z';
                  candDirs[nCand] = -1;
                  candLanes[nCand] = this.getRightHandLane(stX, 'z', -1);
                  nCand++;
                }
                if (avZ < 240) {
                  candAxes[nCand] = 'z';
                  candDirs[nCand] = 1;
                  candLanes[nCand] = this.getRightHandLane(stX, 'z', 1);
                  nCand++;
                }
                if (nCand > 0) {
                  pa.patrolTurnSeed = (Math.imul(pa.patrolTurnSeed, 1664525) + 1013904223) >>> 0;
                  const r = (pa.patrolTurnSeed >>> 16) % 100;
                  let pick = nCand - 1;
                  if (canStraight && nCand >= 2) {
                    if (r < 28) pick = 0;
                    else pick = 1 + (r % (nCand - 1));
                  } else {
                    pick = r % nCand;
                  }
                  pa.patrolAxis = candAxes[pick];
                  pa.patrolDir = candDirs[pick];
                  pa.laneCoord = candLanes[pick];
                }
              }
            } else if (pa.patrolAxis === 'z' && minAvDist < 3.2 && minStDist < 5.0) {
              const interKey = minAvIdx * 9 + minStIdx;
              if (interKey !== pa.lastIntersectionKey) {
                pa.lastIntersectionKey = interKey;
                pa.patrolTurnCooldown = 1.65;
                const stX = streets[minStIdx];
                const avZ = aves[minAvIdx];
                let nCand = 0;
                const canStraight = pa.patrolDir > 0 ? avZ < 240 : avZ > -170;
                if (canStraight) {
                  candAxes[nCand] = 'z';
                  candDirs[nCand] = pa.patrolDir;
                  candLanes[nCand] = this.getRightHandLane(stX, 'z', pa.patrolDir);
                  nCand++;
                }
                if (stX > -220) {
                  candAxes[nCand] = 'x';
                  candDirs[nCand] = -1;
                  candLanes[nCand] = this.getRightHandLane(avZ, 'x', -1);
                  nCand++;
                }
                if (stX < 284) {
                  candAxes[nCand] = 'x';
                  candDirs[nCand] = 1;
                  candLanes[nCand] = this.getRightHandLane(avZ, 'x', 1);
                  nCand++;
                }
                if (nCand > 0) {
                  pa.patrolTurnSeed = (Math.imul(pa.patrolTurnSeed, 1664525) + 1013904223) >>> 0;
                  const r = (pa.patrolTurnSeed >>> 16) % 100;
                  let pick = nCand - 1;
                  if (canStraight && nCand >= 2) {
                    if (r < 28) pick = 0;
                    else pick = 1 + (r % (nCand - 1));
                  } else {
                    pick = r % nCand;
                  }
                  pa.patrolAxis = candAxes[pick];
                  pa.patrolDir = candDirs[pick];
                  pa.laneCoord = candLanes[pick];
                }
              }
            }
          }

          if (pa.patrolAxis === 'x') {
            if (car.position[0] > 288 && pa.patrolDir > 0) {
              pa.patrolDir = -1;
              pa.laneCoord = this.getRightHandLane(aves[minAvIdx], 'x', -1);
            } else if (car.position[0] < -224 && pa.patrolDir < 0) {
              pa.patrolDir = 1;
              pa.laneCoord = this.getRightHandLane(aves[minAvIdx], 'x', 1);
            }
            car.position[2] += (pa.laneCoord - car.position[2]) * Math.min(1.0, dt * 3.0);
          } else {
            if (car.position[2] > 244 && pa.patrolDir > 0) {
              pa.patrolDir = -1;
              pa.laneCoord = this.getRightHandLane(streets[minStIdx], 'z', -1);
            } else if (car.position[2] < -174 && pa.patrolDir < 0) {
              pa.patrolDir = 1;
              pa.laneCoord = this.getRightHandLane(streets[minStIdx], 'z', 1);
            }
            car.position[0] += (pa.laneCoord - car.position[0]) * Math.min(1.0, dt * 3.0);
          }

          const desiredYaw =
            pa.patrolAxis === 'x'
              ? (pa.patrolDir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5)
              : (pa.patrolDir > 0 ? 0 : Math.PI);
          let yawDiff = desiredYaw - car.rotationY;
          while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
          while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
          const absYawP = Math.abs(yawDiff);
          const maxTurn = 4.8 * dt;
          car.rotationY += absYawP <= maxTurn ? yawDiff : Math.sign(yawDiff) * maxTurn;

          let patrolDesired = pa.patrolSpeed * (absYawP > 0.35 ? 0.58 : 1.0);
          patrolDesired = Math.min(
            patrolDesired,
            this.getSemaphoreSpeedLimit(car.position[0], car.position[2], pa.patrolAxis, pa.patrolDir, pa.patrolSpeed)
          );
          patrolDesired *= this.getForwardHazardScale(
            pa.vehicleIndex,
            car.position[0],
            car.position[2],
            car.rotationY,
            isDriving,
            playerX,
            pPos[1],
            playerZ,
            car.position[1],
            true
          );
          targetSpeed = patrolDesired;
          moveVx = Math.sin(car.rotationY) * targetSpeed;
          moveVz = Math.cos(car.rotationY) * targetSpeed;
        }
      }

      car.speed = targetSpeed;
      const dispX = moveVx * dt;
      const dispZ = moveVz * dt;
      if (Math.abs(dispX) > 1e-5 || Math.abs(dispZ) > 1e-5) {
        const res = this.physics.resolveVehicleMovement(
          car.position[0], car.position[1], car.position[2],
          dispX, dispZ,
          car.rotationY,
          car.colliderId,
          targetSpeed,
          car
        );
        car.position[0] = Math.max(-260, Math.min(420, res.x));
        car.position[1] = car.position[1] + (res.y - car.position[1]) * Math.min(1.0, dt * 16.0);
        car.position[2] = Math.max(-268, Math.min(275, res.z));
        if (res.collided) {
          if (this.policeAlertActive && pa.dispatched && !pa.deployedThisAlert) {
            const dTrack = Math.hypot(car.position[0] - pursueX, car.position[2] - pursueZ);
            if (dTrack > 5.5 && pa.loopEscapeTimer <= 0) {
              this.computeRoadNextHop(car.position[0], car.position[2], pursueX, pursueZ);
              pa.forceDirectTarget = false;
              pa.loopBreakTargetX = this.scratchHopX;
              pa.loopBreakTargetZ = this.scratchHopZ;
              pa.loopEscapeTimer = 1.25;
              pa.evadeTimer = 0.28;
            } else if (dTrack > 5.5) {
              pa.evadeTimer = 0.30;
            }
          } else if (pa.patrolTurnCooldown <= 0) {
            pa.patrolTurnCooldown = 1.4;
            pa.patrolDir = (pa.patrolDir === 1 ? -1 : 1) as 1 | -1;
            if (pa.patrolAxis === 'x') {
              let bestA = 0;
              let bestD = Infinity;
              for (let a = 0; a < DestroyerEngine.PATROL_AVENUES_Z.length; a++) {
                const d = Math.abs(car.position[2] - DestroyerEngine.PATROL_AVENUES_Z[a]);
                if (d < bestD) { bestD = d; bestA = a; }
              }
              pa.laneCoord = this.getRightHandLane(DestroyerEngine.PATROL_AVENUES_Z[bestA], 'x', pa.patrolDir);
            } else {
              let bestS = 0;
              let bestD = Infinity;
              for (let s = 0; s < DestroyerEngine.PATROL_STREETS_X.length; s++) {
                const d = Math.abs(car.position[0] - DestroyerEngine.PATROL_STREETS_X[s]);
                if (d < bestD) { bestD = d; bestS = s; }
              }
              pa.laneCoord = this.getRightHandLane(DestroyerEngine.PATROL_STREETS_X[bestS], 'z', pa.patrolDir);
            }
          }
        }
        this.physics.updateVehicleCollider(car.colliderId, car.position[0], car.position[1], car.position[2], car.rotationY);

        const cx = Math.cos(car.tiltX * 0.5), sx = Math.sin(car.tiltX * 0.5);
        const cy = Math.cos(car.rotationY * 0.5), sy = Math.sin(car.rotationY * 0.5);
        const cz = Math.cos(car.tiltZ * 0.5), sz = Math.sin(car.tiltZ * 0.5);
        const qw = cy * cx * cz + sy * sx * sz;
        const qx = cy * sx * cz + sy * cx * sz;
        const qy = sy * cx * cz - cy * sx * sz;
        const qz = cy * cx * sz - sy * sx * cz;
        Mat4.fromTRSValues(car.position[0], car.position[1], car.position[2], qx, qy, qz, qw, 1, 1, 1, this.tempPropMat);
        const cEnts = car.entityIds;
        for (let eIdx = 0; eIdx < cEnts.length; eIdx++) {
          this.entityManager.updateEntityMatrixXYZ(cEnts[eIdx], this.tempPropMat, car.position[0], car.position[1], car.position[2], 3.2);
        }
      }
    }

    this.activePatrolCount = activePatrolCounter;
    this.policeSirenWarningActive = anyBlocked && !this.isJailed && !custodyLocked;
    this.policeSirenCountdown = anyBlocked ? Math.round(minBlockedRemaining * 10) * 0.1 : 0;

    if (this.policeAlertActive && Number.isFinite(liveNearestDist)) {
      this.policeNearestDistMeters = Math.round(liveNearestDist);
      this.policeEtaSeconds = Math.round((liveNearestDist / Math.max(8.5, liveBestSpeed)) * 10) * 0.1;
    }

    // 6. Update 18 City 0 CCTV Video Cameras (Smooth sweep + recording LED pulse, zero alloc, mobile staggered when distant)
    const ledBlinkOn = Math.floor(elapsedSec * 2.2) % 2 === 0;
    for (let i = 0; i < this.cctvNodes.length; i++) {
      const cam = this.cctvNodes[i];
      const camDxP = cam.x - playerX;
      const camDzP = cam.z - playerZ;
      const distantMobileCam = this.isMobile && camDxP * camDxP + camDzP * camDzP > 3025;
      if (distantMobileCam && ((i + simStep) & 1) !== 0) {
        if (cam.alertCooldown > 0) cam.alertCooldown = Math.max(0, cam.alertCooldown - dt);
        continue;
      }
      if (cam.alertCooldown > 0) cam.alertCooldown = Math.max(0, cam.alertCooldown - dt);
      const yaw = cam.baseRotY + Math.sin(elapsedSec * 0.75 + cam.phase) * 0.52;
      const halfY = yaw * 0.5;
      Mat4.fromTRSValues(cam.x, cam.y, cam.z, 0, Math.sin(halfY), 0, Math.cos(halfY), 1, 1, 1, this.scratchCctvMat);
      if (cam.headEntityId >= 0) {
        this.entityManager.updateEntityMatrixXYZ(cam.headEntityId, this.scratchCctvMat, cam.x, cam.y, cam.z, 1.5);
      }
      if (cam.ledEntityId >= 0) {
        this.entityManager.updateEntityMatrixXYZ(cam.ledEntityId, this.scratchCctvMat, cam.x, cam.y, cam.z, 1.5);
        this.entityManager.setEntityVisible(cam.ledEntityId, this.policeAlertActive ? redOn : ledBlinkOn);
      }
    }
  }

  private getRightHandLane(roadCenter: number, axis: 'x' | 'z', dir: 1 | -1): number {
    const off = DestroyerEngine.RIGHT_LANE_OFFSET;
    return axis === 'x' ? roadCenter + dir * off : roadCenter - dir * off;
  }

  private applySemaphoreNodeVisibility(sem: {
    ewRedId: number;
    ewYellowId: number;
    ewGreenId: number;
    nsRedId: number;
    nsYellowId: number;
    nsGreenId: number;
    ewState: number;
    nsState: number;
  }): void {
    if (sem.ewRedId >= 0) this.entityManager.setEntityVisible(sem.ewRedId, sem.ewState === 0);
    if (sem.ewYellowId >= 0) this.entityManager.setEntityVisible(sem.ewYellowId, sem.ewState === 1);
    if (sem.ewGreenId >= 0) this.entityManager.setEntityVisible(sem.ewGreenId, sem.ewState === 2);
    if (sem.nsRedId >= 0) this.entityManager.setEntityVisible(sem.nsRedId, sem.nsState === 0);
    if (sem.nsYellowId >= 0) this.entityManager.setEntityVisible(sem.nsYellowId, sem.nsState === 1);
    if (sem.nsGreenId >= 0) this.entityManager.setEntityVisible(sem.nsGreenId, sem.nsState === 2);
  }

  private getSemaphoreSpeedLimit(
    x: number,
    z: number,
    axis: 'x' | 'z',
    dir: 1 | -1,
    baseSpeed: number
  ): number {
    if (this.semaphoreNodes.length === 0) return baseSpeed;
    const aves = DestroyerEngine.PATROL_AVENUES_Z;
    const streets = DestroyerEngine.PATROL_STREETS_X;
    let avIdx = -1;
    let stIdx = -1;
    let distAhead = Infinity;

    if (axis === 'x') {
      let bestAvD = 6.6;
      for (let a = 0; a < aves.length; a++) {
        const d = Math.abs(z - aves[a]);
        if (d < bestAvD) { bestAvD = d; avIdx = a; }
      }
      if (avIdx < 0) return baseSpeed;
      for (let s = 0; s < streets.length; s++) {
        const ahead = (streets[s] - x) * dir;
        if (ahead >= 7.2 && ahead <= 16.5 && ahead < distAhead) {
          distAhead = ahead;
          stIdx = s;
        }
      }
    } else {
      let bestStD = 6.6;
      for (let s = 0; s < streets.length; s++) {
        const d = Math.abs(x - streets[s]);
        if (d < bestStD) { bestStD = d; stIdx = s; }
      }
      if (stIdx < 0) return baseSpeed;
      for (let a = 0; a < aves.length; a++) {
        const ahead = (aves[a] - z) * dir;
        if (ahead >= 7.2 && ahead <= 16.5 && ahead < distAhead) {
          distAhead = ahead;
          avIdx = a;
        }
      }
    }

    if (avIdx < 0 || stIdx < 0) return baseSpeed;
    const semNodeIdx = this.semaphoreGridLookup[avIdx * 9 + stIdx];
    if (semNodeIdx < 0) return baseSpeed;
    const sem = this.semaphoreNodes[semNodeIdx];
    const sigState = axis === 'x' ? sem.ewState : sem.nsState;
    if (sigState === 2) return baseSpeed; // GREEN
    const stopGap = distAhead - 8.5;
    if (stopGap <= 0) return 0;
    return Math.min(baseSpeed, stopGap * 1.9);
  }

  private getForwardHazardScale(
    selfVehIdx: number,
    x: number,
    z: number,
    rotY: number,
    isDrivingPlayer: boolean,
    px: number,
    py: number,
    pz: number,
    groundY: number,
    avoidWalls: boolean
  ): number {
    const sYaw = Math.sin(rotY);
    const cYaw = Math.cos(rotY);
    let scale = 1.0;

    if (!isDrivingPlayer && Math.abs(py - groundY) < 2.0) {
      const pdx = px - x;
      const pdz = pz - z;
      const pAhead = pdx * sYaw + pdz * cYaw;
      const pSide = pdx * cYaw - pdz * sYaw;
      if (pAhead > 1.2 && pAhead < 8.4 && Math.abs(pSide) < 2.05) {
        const f = Math.max(0, Math.min(1, (pAhead - 4.0) / 4.4));
        if (f < scale) scale = f;
      }
    }

    for (let ov = 0; ov < this.vehicles.length; ov++) {
      if (ov === selfVehIdx) continue;
      const otherV = this.vehicles[ov];
      const vdx = otherV.position[0] - x;
      const vdz = otherV.position[2] - z;
      const dSq = vdx * vdx + vdz * vdz;
      if (dSq > 196.0) continue;
      const vAhead = vdx * sYaw + vdz * cYaw;
      const vSide = vdx * cYaw - vdz * sYaw;
      if (vAhead > 1.8 && vAhead < 13.0 && Math.abs(vSide) < 2.25) {
        const f = Math.max(0, Math.min(1, (vAhead - 5.4) / 6.5));
        if (f < scale) scale = f;
      } else if (vAhead > 3.2 && vAhead < 11.2 && Math.abs(vSide) < 4.6 && Math.abs(otherV.speed) > 2.2) {
        // Cross-traffic already clearing the intersection ahead
        const f = Math.max(0.05, Math.min(1, (vAhead - 5.6) / 5.4));
        if (f < scale) scale = f;
      }
    }

    if (avoidWalls && scale > 0.15) {
      if (this.physics.isPathBlockedByStaticWall(x, z, sYaw, cYaw, 5.2, 1.02, groundY)) {
        scale = Math.min(scale, 0.15);
      }
    }
    return scale;
  }

  /**
   * Zero-alloc shortest-path BFS across the 7x9 City 0 street grid ([-224..288] x [-174..244]).
   * Computes next right-hand lane waypoint (scratchHopX, scratchHopZ) around buildings & blocks.
   */
  private computeRoadNextHop(fromX: number, fromZ: number, toX: number, toZ: number): void {
    const aves = DestroyerEngine.PATROL_AVENUES_Z;
    const streets = DestroyerEngine.PATROL_STREETS_X;
    const numAvs = aves.length;
    const numSts = streets.length;
    let startAv = 0;
    let startSt = 0;
    let goalAv = 0;
    let goalSt = 0;
    let bestStartScore = Infinity;
    let bestGoalScore = Infinity;

    for (let a = 0; a < numAvs; a++) {
      for (let s = 0; s < numSts; s++) {
        const dStart = Math.hypot(streets[s] - fromX, aves[a] - fromZ);
        if (dStart < bestStartScore) {
          bestStartScore = dStart;
          startAv = a;
          startSt = s;
        }
        const dGoal = Math.hypot(streets[s] - toX, aves[a] - toZ);
        if (dGoal < bestGoalScore) {
          bestGoalScore = dGoal;
          goalAv = a;
          goalSt = s;
        }
      }
    }

    const startNode = startAv * numSts + startSt;
    const goalNode = goalAv * numSts + goalSt;
    if (startNode === goalNode) {
      this.scratchHopX = toX;
      this.scratchHopZ = toZ;
      return;
    }

    const queue = DestroyerEngine.ROAD_BFS_QUEUE;
    const parent = DestroyerEngine.ROAD_BFS_PARENT;
    const visited = DestroyerEngine.ROAD_BFS_VISITED;
    visited.fill(0);
    parent.fill(-1);

    let head = 0;
    let tail = 0;
    queue[tail++] = startNode;
    visited[startNode] = 1;

    while (head < tail) {
      const cur = queue[head++];
      if (cur === goalNode) break;
      const ca = (cur / numSts) | 0;
      const cs = cur % numSts;

      if (ca > 0) {
        const nxt = (ca - 1) * numSts + cs;
        if (!visited[nxt]) { visited[nxt] = 1; parent[nxt] = cur; queue[tail++] = nxt; }
      }
      if (ca < numAvs - 1) {
        const nxt = (ca + 1) * numSts + cs;
        if (!visited[nxt]) { visited[nxt] = 1; parent[nxt] = cur; queue[tail++] = nxt; }
      }
      if (cs > 0) {
        const nxt = ca * numSts + (cs - 1);
        if (!visited[nxt]) { visited[nxt] = 1; parent[nxt] = cur; queue[tail++] = nxt; }
      }
      if (cs < numSts - 1) {
        const nxt = ca * numSts + (cs + 1);
        if (!visited[nxt]) { visited[nxt] = 1; parent[nxt] = cur; queue[tail++] = nxt; }
      }
    }

    let firstHop = goalNode;
    while (parent[firstHop] !== -1 && parent[firstHop] !== startNode) {
      firstHop = parent[firstHop];
    }

    const ha = (firstHop / numSts) | 0;
    const hs = firstHop % numSts;
    if (hs !== startSt) {
      const dir: 1 | -1 = hs > startSt ? 1 : -1;
      const laneZ = this.getRightHandLane(aves[startAv], 'x', dir);
      if (Math.abs(fromZ - laneZ) > 6.5) {
        this.scratchHopX = Math.abs(fromX - streets[startSt]) < 5.0 ? fromX : streets[startSt];
        this.scratchHopZ = laneZ;
      } else {
        this.scratchHopX = streets[hs];
        this.scratchHopZ = laneZ;
      }
      this.scratchHopAxis = 'x';
      this.scratchHopDir = dir;
      this.scratchHopLane = laneZ;
    } else {
      const dir: 1 | -1 = ha > startAv ? 1 : -1;
      const laneX = this.getRightHandLane(streets[startSt], 'z', dir);
      if (Math.abs(fromX - laneX) > 6.5) {
        this.scratchHopX = laneX;
        this.scratchHopZ = Math.abs(fromZ - aves[startAv]) < 5.0 ? fromZ : aves[startAv];
      } else {
        this.scratchHopX = laneX;
        this.scratchHopZ = aves[ha];
      }
      this.scratchHopAxis = 'z';
      this.scratchHopDir = dir;
      this.scratchHopLane = laneX;
    }
  }

  private enforcePoolAndItemVisibility(): void {
    const hidePlayer = this.playerController.activeVehicleIndex >= 0 || this.custodyStage === 'DRIVING_TO_STATION';
    if (hidePlayer) {
      this.setPlayerEntitiesVisible(false);
    }
    if (this.pistolEntityId >= 0) {
      this.entityManager.setEntityVisible(
        this.pistolEntityId,
        this.hasWeapon &&
          !this.isJailed &&
          !this.isCustodyLocked() &&
          this.custodyStage !== 'RELEASE_PAPER' &&
          this.playerController.activeVehicleIndex < 0
      );
    }
    for (let i = 0; i < this.garbageItems.length; i++) {
      const g = this.garbageItems[i];
      if (g.collected && g.entityId >= 0) {
        this.entityManager.setEntityVisible(g.entityId, false);
      }
    }
    for (let i = 0; i < this.policeOfficers.length; i++) {
      const off = this.policeOfficers[i];
      if (!off.activeInScene) {
        for (let p = 0; p < off.entityIds.length; p++) {
          this.entityManager.setEntityVisible(off.entityIds[p], false);
        }
      }
    }
    for (let i = 0; i < this.vehicleFireSlots.length; i++) {
      const fs = this.vehicleFireSlots[i];
      if (!fs.active) {
        if (fs.coreEntityId >= 0) this.entityManager.setEntityVisible(fs.coreEntityId, false);
        if (fs.smokeEntityId >= 0) this.entityManager.setEntityVisible(fs.smokeEntityId, false);
      }
    }
    for (let i = 0; i < this.semaphoreNodes.length; i++) {
      this.applySemaphoreNodeVisibility(this.semaphoreNodes[i]);
    }
  }

  /**
   * Smart Floor / Interior Culling System:
   * - Exterior: renders all buildings (floors 0..10), banners, doors, elevator, and props.
   * - Interior (inside Main or Secondary building): renders ONLY currentFloor - 1 .. currentFloor + 1
   *   (clamped to [0, 10]) of the occupied building, culls the unentered building completely,
   *   and culls out-of-range doors, elevator cab, banners, and moveable props.
   */
  public updateSmartCulling(): void {
    const totalCount = this.entityManager.activeEntityCount;
    if (!this.smartCullingEnabled) {
      if (this.lastSmartCullModeKey !== -2) {
        for (let i = 0; i < totalCount; i++) {
          this.entityManager.setEntityVisible(i, true);
        }
        this.lastSmartCullModeKey = -2;
      }
      this.enforcePoolAndItemVisibility();
      this.stats.smartCullingEnabled = false;
      this.stats.smartCullMode = 'EXTERIOR';
      this.stats.smartCullBuilding = -1;
      this.stats.smartCullFloor = -1;
      this.stats.smartCullMinFloor = 0;
      this.stats.smartCullMaxFloor = 10;
      this.stats.smartCulledCount = 0;
      return;
    }

    const pPos = this.playerController.position;
    const px = pPos[0], py = pPos[1], pz = pPos[2];
    let activeBuilding: -1 | 0 | 1 = -1;

    if (this.playerController.activeVehicleIndex < 0 && this.custodyStage !== 'DRIVING_TO_STATION' && py >= -0.5 && py < 43.8 && Math.abs(pz) <= 19.6) {
      if (Math.abs(px) <= 19.6) {
        activeBuilding = 0;
      } else if (Math.abs(px - 60.0) <= 19.6) {
        activeBuilding = 1;
      }
    }

    if (activeBuilding === -1) {
      if (this.lastSmartCullModeKey !== -1) {
        for (let i = 0; i < totalCount; i++) {
          this.entityManager.setEntityVisible(i, true);
        }
        this.lastSmartCullModeKey = -1;
      }
      this.enforcePoolAndItemVisibility();
      this.stats.smartCullingEnabled = true;
      this.stats.smartCullMode = 'EXTERIOR';
      this.stats.smartCullBuilding = -1;
      this.stats.smartCullFloor = -1;
      this.stats.smartCullMinFloor = 0;
      this.stats.smartCullMaxFloor = 10;
      this.stats.smartCulledCount = 0;
      return;
    }

    const currentFloor = Math.max(0, Math.min(10, Math.floor((py + 0.35) / 4.0)));
    const minFloor = Math.max(0, currentFloor - 1);
    const maxFloor = Math.min(10, currentFloor + 1);
    const modeKey = activeBuilding * 100 + currentFloor;

    if (this.lastSmartCullModeKey !== modeKey) {
      if (this.groundSlabEntityId >= 0) {
        this.entityManager.setEntityVisible(this.groundSlabEntityId, true);
      }

      for (let i = 0; i < this.playerEntityIds.length; i++) {
        this.entityManager.setEntityVisible(this.playerEntityIds[i], true);
      }

      // Cull exterior city blocks while player is inside a multi-story skyscraper
      for (let i = 0; i < this.cityEntityIds.length; i++) {
        this.entityManager.setEntityVisible(this.cityEntityIds[i], false);
      }

      for (let i = 0; i < this.buildingFloorEntities.length; i++) {
        const entry = this.buildingFloorEntities[i];
        const show =
          entry.buildingIndex === activeBuilding &&
          entry.floor >= minFloor &&
          entry.floor <= maxFloor;
        for (let j = 0; j < entry.entityIds.length; j++) {
          this.entityManager.setEntityVisible(entry.entityIds[j], show);
        }
      }

      for (let bIdx = 0; bIdx < 2; bIdx++) {
        const bId = this.buildingBannerEntityIds[bIdx];
        if (bId >= 0) {
          this.entityManager.setEntityVisible(bId, bIdx === activeBuilding && minFloor <= 1);
        }
      }

      const showDoors = activeBuilding === 0 && minFloor <= 1;
      if (this.doorLeftEntityId >= 0) this.entityManager.setEntityVisible(this.doorLeftEntityId, showDoors);
      if (this.doorRightEntityId >= 0) this.entityManager.setEntityVisible(this.doorRightEntityId, showDoors);
    }

    this.enforcePoolAndItemVisibility();

    const bandMinY = minFloor * 4.0 - 1.0;
    const bandMaxY = (maxFloor + 1) * 4.0 + 1.0;
    const eleY = this.physics.elevatorY;
    const elevatorInBand =
      activeBuilding === 0 &&
      eleY + 2.8 >= bandMinY &&
      eleY <= bandMaxY;
    if (this.elevatorEntityId >= 0) this.entityManager.setEntityVisible(this.elevatorEntityId, elevatorInBand);
    if (this.elevatorBtnUpEntityId >= 0) this.entityManager.setEntityVisible(this.elevatorBtnUpEntityId, elevatorInBand);
    if (this.elevatorBtnDownEntityId >= 0) this.entityManager.setEntityVisible(this.elevatorBtnDownEntityId, elevatorInBand);

    const moveObjs = this.physics.moveableObjects;
    for (let i = 0; i < moveObjs.length; i++) {
      const obj = moveObjs[i];
      if (obj.entityId < 0) continue;
      if (this.lastSmartCullModeKey === modeKey && obj.sleeping && !obj.needsMatrixSync) continue;
      const op = obj.position;
      const ox = op[0], oy = op[1], oz = op[2];
      const inMainFootprint = Math.abs(ox) <= 20.6 && Math.abs(oz) <= 20.6;
      const inSecFootprint = Math.abs(ox - 60.0) <= 20.6 && Math.abs(oz) <= 20.6;
      let propVisible = false;
      if (activeBuilding === 0 && !inSecFootprint) {
        propVisible = inMainFootprint
          ? oy >= bandMinY && oy <= bandMaxY
          : minFloor <= 1 && oy >= bandMinY && oy <= bandMaxY;
      } else if (activeBuilding === 1 && inSecFootprint) {
        propVisible = oy >= bandMinY && oy <= bandMaxY;
      }
      this.entityManager.setEntityVisible(obj.entityId, propVisible);
      if (obj.extraEntityIds) {
        const extras = obj.extraEntityIds;
        for (let ex = 0; ex < extras.length; ex++) {
          this.entityManager.setEntityVisible(extras[ex], propVisible);
        }
      }
    }

    if (this.lastSmartCullModeKey !== modeKey) {
      this.lastSmartCullModeKey = modeKey;
      const visibleNow = this.entityManager.getVisibleFlagEntityCount();
      this.stats.smartCulledCount = Math.max(0, totalCount - visibleNow);
    }
    this.stats.smartCullingEnabled = true;
    this.stats.smartCullMode = 'INTERIOR';
    this.stats.smartCullBuilding = activeBuilding;
    this.stats.smartCullFloor = currentFloor;
    this.stats.smartCullMinFloor = minFloor;
    this.stats.smartCullMaxFloor = maxFloor;
  }

  async loadCustomGLB(arrayBuffer: ArrayBuffer, fileName = 'custom_model.glb'): Promise<void> {
    if (this.isDeviceLost) return;
    await this.loadPlayerGLB(arrayBuffer, fileName);
  }

  spawnPhysicsProp(kind: 'crate' | 'barrel' | 'octacrate' | 'cone' | 'bin' = 'crate', customName?: string): number {
    if (this.isDeviceLost) return -1;
    const meshMap: Record<typeof kind, { meshId: number; matId: number; halfExt: [number, number, number]; shape: 'box' | 'cylinder' | 'convex'; mass: number }> = {
      crate: { meshId: this.anarchyCrateMeshId, matId: this.anarchyCrateMatId, halfExt: [0.45, 0.45, 0.45], shape: 'box', mass: 1.0 },
      barrel: { meshId: this.anarchyBarrelMeshId, matId: this.anarchyBarrelMatId, halfExt: [0.38, 0.525, 0.38], shape: 'cylinder', mass: 1.25 },
      octacrate: { meshId: this.anarchyOctaCrateMeshId, matId: this.anarchyOctaCrateMatId, halfExt: [0.45, 0.45, 0.45], shape: 'convex', mass: 1.05 },
      cone: { meshId: this.anarchyConeMeshId, matId: this.anarchyConeMatId, halfExt: [0.34, 0.44, 0.34], shape: 'convex', mass: 0.55 },
      bin: { meshId: this.anarchyBinMeshId, matId: this.anarchyBinMatId, halfExt: [0.30, 0.36, 0.30], shape: 'convex', mass: 0.65 },
    };
    const cfg = meshMap[kind];
    if (!cfg || cfg.meshId < 0 || cfg.matId < 0) return -1;

    const p = this.playerController.position;
    const fwdX = -Math.sin(this.playerController.cameraTheta);
    const fwdZ = -Math.cos(this.playerController.cameraTheta);
    const spawnPos: [number, number, number] = [
      p[0] + fwdX * 2.4,
      p[1] + cfg.halfExt[1] + 0.25,
      p[2] + fwdZ * 2.4,
    ];
    const worldMat = Mat4.create();
    Mat4.fromTranslation(spawnPos, worldMat);
    const idx = this.physics.moveableObjects.length + 1;
    const propName = customName || `Spawned_${kind}_${idx}`;

    const entityId = this.entityManager.addEntity({
      meshId: cfg.meshId,
      materialId: cfg.matId,
      worldMatrix: worldMat,
      sphereCenter: [spawnPos[0], spawnPos[1], spawnPos[2], 1.2],
      flags: 1,
      animOffset: 0,
      name: propName,
    });
    this.physics.addMoveableObject({
      id: `spawned_${Date.now()}_${idx}`,
      entityId,
      name: propName,
      position: spawnPos,
      halfExtents: cfg.halfExt,
      shape: cfg.shape,
      mass: cfg.mass,
      restitution: 0.38,
    });

    const device = this.deviceManager.getDevice();
    this.entityManager.uploadToGPU(device);
    return entityId;
  }

  spawnProceduralCube(name = 'Moveable_Crate'): number {
    return this.spawnPhysicsProp('crate', name === 'Procedural_Cube' || name === 'Moveable_Crate' ? undefined : name);
  }

  /**
   * Fetches a legal free CC0 / CC-BY online GLB asset, computes its tight primitive AABB collider
   * for mobile-friendly physics, packs any textures into the shared atlas, and spawns it in front of player.
   */
  async spawnExternalGLBProp(
    url: string,
    options: {
      name: string;
      targetHeight?: number;
      physicsShape?: 'box' | 'cylinder' | 'convex';
      mass?: number;
    }
  ): Promise<{ success: boolean; entityId: number; error?: string }> {
    if (this.isDeviceLost) return { success: false, entityId: -1, error: 'WebGPU device is lost.' };
    try {
      const buf = await this.tryFetchGLB(url, true);
      if (!buf) {
        return { success: false, entityId: -1, error: 'Failed to download valid binary .GLB asset.' };
      }

      const parsed = GLBLoader.parse(buf, { normalizeToHeight: options.targetHeight ?? 0.9 });
      if (parsed.primitives.length === 0) {
        return { success: false, entityId: -1, error: 'GLB contained no renderable mesh primitives.' };
      }

      // Compute exact tight bounding box across all primitives for primitive physics collider
      let minX = Infinity, minY = Infinity, minZ = Infinity;
      let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
      for (const prim of parsed.primitives) {
        for (let v = 0; v < prim.positions.length; v += 3) {
          const vx = prim.positions[v];
          const vy = prim.positions[v + 1];
          const vz = prim.positions[v + 2];
          if (vx < minX) minX = vx;
          if (vy < minY) minY = vy;
          if (vz < minZ) minZ = vz;
          if (vx > maxX) maxX = vx;
          if (vy > maxY) maxY = vy;
          if (vz > maxZ) maxZ = vz;
        }
      }

      const cx = Number.isFinite(minX) ? (minX + maxX) * 0.5 : 0;
      const cy = Number.isFinite(minY) ? (minY + maxY) * 0.5 : 0.45;
      const cz = Number.isFinite(minZ) ? (minZ + maxZ) * 0.5 : 0;
      const hx = Math.max(0.15, Number.isFinite(minX) ? (maxX - minX) * 0.5 : 0.35);
      const hy = Math.max(0.15, Number.isFinite(minY) ? (maxY - minY) * 0.5 : 0.35);
      const hz = Math.max(0.15, Number.isFinite(minZ) ? (maxZ - minZ) * 0.5 : 0.35);

      // Re-center vertices cleanly around [0, 0, 0] so physics rotation spins smoothly around center
      const cleanPrims: ParsedGLBPrimitive[] = parsed.primitives.map((prim) => {
        const centeredPos = new Float32Array(prim.positions.length);
        for (let v = 0; v < prim.positions.length; v += 3) {
          centeredPos[v] = prim.positions[v] - cx;
          centeredPos[v + 1] = prim.positions[v + 1] - cy;
          centeredPos[v + 2] = prim.positions[v + 2] - cz;
        }
        return {
          ...prim,
          positions: centeredPos,
          joints: undefined,
          weights: undefined,
        };
      });

      const localToGlobalTex = this.registerTexturesInSharedAtlas(parsed.textures, cleanPrims);
      const defaultPropMatId = this.entityManager.registerMaterial({
        baseColor: [0.85, 0.85, 0.88, 1.0],
        emissiveColor: [0, 0, 0, 0],
        roughness: 0.5,
        metallic: 0.15,
        ao: 1.0,
        alphaCutoff: 0.5,
      });
      const primMatIds = this.registerTexturedPrimitivesMaterials(cleanPrims, localToGlobalTex, defaultPropMatId);

      // Compute current vertex/index offsets before appending
      let vOffset = 0;
      let iOffset = 0;
      for (const existing of this.loadedGeometryPrims) {
        vOffset += Math.floor(existing.positions.length / 3);
        iOffset += existing.indices.length;
      }

      const newMeshIds: number[] = [];
      for (let i = 0; i < cleanPrims.length; i++) {
        const prim = cleanPrims[i];
        const vCount = Math.floor(prim.positions.length / 3);
        const meshId = this.entityManager.registerMesh({
          name: `${options.name}_Part_${i}`,
          firstIndex: iOffset,
          indexCount: prim.indices.length,
          baseVertex: vOffset,
          vertexCount: vCount,
          boundingRadius: Math.hypot(hx, hy, hz) + 0.25,
          hasSkinning: false,
          hasMorphTargets: false,
          morphTargetCount: 0,
        });
        this.loadedGeometryPrims.push(prim);
        newMeshIds.push(meshId);
        vOffset += vCount;
        iOffset += prim.indices.length;
      }

      this.uploadGeometries(this.loadedGeometryPrims);
      if (parsed.textures.length > 0) {
        await this.rebuildSharedDiffuseAtlas();
      }

      const p = this.playerController.position;
      const fwdX = -Math.sin(this.playerController.cameraTheta);
      const fwdZ = -Math.cos(this.playerController.cameraTheta);
      const spawnPos: [number, number, number] = [
        p[0] + fwdX * 2.5,
        p[1] + hy + 0.25,
        p[2] + fwdZ * 2.5,
      ];
      const worldMat = Mat4.create();
      Mat4.fromTranslation(spawnPos, worldMat);

      let firstEntityId = -1;
      const extraEntityIds: number[] = [];
      for (let i = 0; i < newMeshIds.length; i++) {
        const entId = this.entityManager.addEntity({
          meshId: newMeshIds[i],
          materialId: primMatIds[i] ?? defaultPropMatId,
          worldMatrix: worldMat,
          sphereCenter: [spawnPos[0], spawnPos[1], spawnPos[2], Math.hypot(hx, hy, hz) + 0.3],
          flags: 1,
          animOffset: 0,
          name: newMeshIds.length === 1 ? options.name : `${options.name}_${i}`,
        });
        if (i === 0) firstEntityId = entId;
        else extraEntityIds.push(entId);
      }

      if (firstEntityId >= 0) {
        this.physics.addMoveableObject({
          id: `ext_${Date.now()}_${firstEntityId}`,
          entityId: firstEntityId,
          extraEntityIds: extraEntityIds.length > 0 ? extraEntityIds : undefined,
          name: options.name,
          position: spawnPos,
          halfExtents: [hx, hy, hz],
          shape: options.physicsShape ?? 'convex',
          mass: options.mass ?? 1.0,
          restitution: 0.38,
        });
      }

      const device = this.deviceManager.getDevice();
      this.entityManager.uploadToGPU(device);
      return { success: true, entityId: firstEntityId };
    } catch (err: any) {
      return { success: false, entityId: -1, error: err?.message || String(err) };
    }
  }

  /**
   * Fetches an external verified vehicle GLB, resolves any sibling textures (e.g. Kenney colormap.png),
   * centers it with wheels at Y=0, registers a live DriveableVehicle (100% health), and spawns it ahead of the player.
   */
  async spawnExternalDriveableCar(
    entry: Free3DAssetEntry
  ): Promise<{ success: boolean; error?: string }> {
    if (this.isDeviceLost) return { success: false, error: 'WebGPU device is lost.' };
    try {
      const buf = await this.tryFetchGLB(entry.glbUrl, true);
      if (!buf) {
        return { success: false, error: 'Failed to download valid binary .GLB vehicle.' };
      }

      const parsed = GLBLoader.parse(buf, {
        normalizeToHeight: entry.targetHeightMeters,
        bakeRotateY: entry.bakeRotateY,
      });
      if (parsed.primitives.length === 0) {
        return { success: false, error: 'Vehicle GLB contained no mesh primitives.' };
      }
      await GLBLoader.resolveExternalTextures(parsed, entry.glbUrl);

      let minX = Infinity, maxX = -Infinity, minY = Infinity, minZ = Infinity, maxZ = -Infinity;
      for (const prim of parsed.primitives) {
        for (let v = 0; v < prim.positions.length; v += 3) {
          const vx = prim.positions[v], vy = prim.positions[v + 1], vz = prim.positions[v + 2];
          if (vx < minX) minX = vx; if (vx > maxX) maxX = vx;
          if (vy < minY) minY = vy;
          if (vz < minZ) minZ = vz; if (vz > maxZ) maxZ = vz;
        }
      }
      const cx = Number.isFinite(minX) ? (minX + maxX) * 0.5 : 0;
      const offY = Number.isFinite(minY) ? minY : 0;
      const cz = Number.isFinite(minZ) ? (minZ + maxZ) * 0.5 : 0;

      const cleanPrims: ParsedGLBPrimitive[] = parsed.primitives.map((prim) => {
        const pos = new Float32Array(prim.positions.length);
        for (let v = 0; v < prim.positions.length; v += 3) {
          pos[v] = prim.positions[v] - cx;
          pos[v + 1] = prim.positions[v + 1] - offY;
          pos[v + 2] = prim.positions[v + 2] - cz;
        }
        return { ...prim, positions: pos, joints: undefined, weights: undefined };
      });

      const localToGlobalTex = this.registerTexturesInSharedAtlas(parsed.textures, cleanPrims);
      const defaultMatId = this.entityManager.registerMaterial({
        baseColor: [0.85, 0.85, 0.88, 1.0],
        emissiveColor: [0, 0, 0, 0],
        roughness: 0.42,
        metallic: 0.35,
        ao: 1.0,
        alphaCutoff: 0.5,
      });
      const primMatIds = this.registerTexturedPrimitivesMaterials(cleanPrims, localToGlobalTex, defaultMatId);

      let vOffset = 0;
      let iOffset = 0;
      for (const existing of this.loadedGeometryPrims) {
        vOffset += Math.floor(existing.positions.length / 3);
        iOffset += existing.indices.length;
      }

      const newMeshIds: number[] = [];
      for (let i = 0; i < cleanPrims.length; i++) {
        const prim = cleanPrims[i];
        const vCount = Math.floor(prim.positions.length / 3);
        const meshId = this.entityManager.registerMesh({
          name: `${entry.name}_Part_${i}`,
          firstIndex: iOffset,
          indexCount: prim.indices.length,
          baseVertex: vOffset,
          vertexCount: vCount,
          boundingRadius: 3.5,
          hasSkinning: false,
          hasMorphTargets: false,
          morphTargetCount: 0,
        });
        this.loadedGeometryPrims.push(prim);
        newMeshIds.push(meshId);
        vOffset += vCount;
        iOffset += prim.indices.length;
      }

      this.uploadGeometries(this.loadedGeometryPrims);
      if (parsed.textures.length > 0) {
        await this.rebuildSharedDiffuseAtlas();
      }

      const p = this.playerController.position;
      const fwdX = -Math.sin(this.playerController.cameraTheta);
      const fwdZ = -Math.cos(this.playerController.cameraTheta);
      const spawnPos: [number, number, number] = [p[0] + fwdX * 4.4, 0.06, p[2] + fwdZ * 4.4];
      const spawnRotY = this.playerController.cameraTheta + Math.PI * 0.5;
      const halfAngle = spawnRotY * 0.5;
      const worldMat = Mat4.create();
      Mat4.fromTranslationRotationScale(
        spawnPos,
        [0, Math.sin(halfAngle), 0, Math.cos(halfAngle)],
        [1, 1, 1],
        worldMat
      );

      const entIds: number[] = [];
      for (let i = 0; i < newMeshIds.length; i++) {
        const entId = this.entityManager.addEntity({
          meshId: newMeshIds[i],
          materialId: primMatIds[i] ?? defaultMatId,
          worldMatrix: worldMat,
          sphereCenter: [spawnPos[0], spawnPos[1], spawnPos[2], 3.5],
          flags: 1,
          animOffset: 0,
          name: `${entry.name}_${i}`,
        });
        if (entId >= 0) {
          entIds.push(entId);
          this.cityEntityIds.push(entId);
        }
      }

      const vehId = `ext_car_${Date.now()}_${this.vehicles.length}`;
      const colliderId = `veh_col_${vehId}`;
      this.physics.addBoxCollider({
        id: colliderId,
        name: entry.name,
        center: [spawnPos[0], spawnPos[1] + 0.65, spawnPos[2]],
        size: [2.22, 0.65, 1.02],
        category: 'floor',
      });
      this.physics.updateVehicleCollider(colliderId, spawnPos[0], spawnPos[1], spawnPos[2], spawnRotY);

      const vehicle: DriveableVehicle = {
        id: vehId,
        name: entry.name,
        position: [...spawnPos],
        rotationY: spawnRotY,
        speed: 0,
        velX: 0,
        velZ: 0,
        angularVelY: 0,
        tiltX: 0,
        tiltZ: 0,
        steerAngle: 0,
        health: 100,
        maxHealth: 100,
        impactCooldown: 0,
        entityIds: entIds,
        colliderId,
      };
      this.vehicles.push(vehicle);
      this.physics.registerVehicle(vehicle);

      const device = this.deviceManager.getDevice();
      this.entityManager.uploadToGPU(device);
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || String(err) };
    }
  }

  /**
   * Fetches a verified online ordinary human character GLB and swaps it in as the playable character.
   */
  async loadPlayerFromUrl(
    url: string,
    fileName: string
  ): Promise<{ success: boolean; error?: string }> {
    if (this.isDeviceLost) return { success: false, error: 'WebGPU device is lost.' };
    try {
      const buf = await this.tryFetchGLB(url, true);
      if (!buf) {
        return { success: false, error: 'Failed to download valid binary .GLB character.' };
      }
      await this.loadPlayerGLB(buf, fileName);
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || String(err) };
    }
  }

  /**
   * Load and play an external or custom BVH motion capture animation on the character
   */
  public loadBVHAnimation(
    bvhText: string,
    name?: string
  ): { success: boolean; clipName: string; duration: number } {
    try {
      const clipIdx = this.animController.loadBVH(bvhText, { name: name || 'Custom_BVH_Mocap' });
      const clip = this.animController.clips[clipIdx];
      this.userLockedClip = true;
      return { success: true, clipName: clip.name, duration: clip.duration };
    } catch (err: any) {
      console.error('Failed to parse BVH:', err);
      return { success: false, clipName: '', duration: 0 };
    }
  }

  /**
   * Switch active character animation clip by name
   */
  public switchAnimation(clipName: string): boolean {
    const ok = this.animController.playClipByName(clipName, true);
    if (ok) {
      this.userLockedClip = true;
    }
    return ok;
  }

  /**
   * Get list of all currently loaded animation clips
   */
  public getAvailableAnimations(): string[] {
    return this.animController.getClipNames();
  }

  public getPlayerEnergy(): number {
    return this.playerController.energy;
  }

  private launchStadiumPlayerRagdoll(
    idx: number,
    vx: number,
    vy: number,
    vz: number,
    spinBias: number,
    duration: number
  ): void {
    const sp = this.stadiumPlayers[idx];
    if (!sp) return;
    if (sp.ragdollSlotIdx < 0 && this.stadiumRagdollPoolOffsets.length > 0) {
      let chosenSlot = -1;
      for (let s = 0; s < this.stadiumRagdollPoolOwner.length; s++) {
        if (this.stadiumRagdollPoolOwner[s] < 0) {
          chosenSlot = s;
          break;
        }
      }
      if (chosenSlot < 0) {
        let bestOwner = -1;
        let maxAge = -1;
        for (let s = 0; s < this.stadiumRagdollPoolOwner.length; s++) {
          const ownIdx = this.stadiumRagdollPoolOwner[s];
          if (ownIdx >= 0 && this.stadiumPlayers[ownIdx] && this.stadiumPlayers[ownIdx].ragdollAge > maxAge) {
            maxAge = this.stadiumPlayers[ownIdx].ragdollAge;
            chosenSlot = s;
            bestOwner = ownIdx;
          }
        }
        if (bestOwner >= 0 && this.stadiumPlayers[bestOwner]) {
          const prev = this.stadiumPlayers[bestOwner];
          prev.ragdollActive = false;
          prev.usingRagdollTrack = false;
          prev.ragdollSlotIdx = -1;
          prev.ragdollJointOffset = -1;
          prev.x = prev.ragdollComX;
          prev.z = prev.ragdollComZ;
          prev.ragdollPitch = 0;
          prev.ragdollRoll = 0;
          for (let p = 0; p < prev.entityIds.length; p++) {
            this.entityManager.setEntityAnimOffset(prev.entityIds[p], prev.walkTrackOffset);
          }
        }
      }
      if (chosenSlot >= 0) {
        this.stadiumRagdollPoolOwner[chosenSlot] = idx;
        sp.ragdollSlotIdx = chosenSlot;
        sp.ragdollJointOffset = this.stadiumRagdollPoolOffsets[chosenSlot];
      }
    }

    if (!sp.ragdollActive) {
      sp.ragdollComX = sp.x;
      sp.ragdollComY = 0.88 * sp.scaleY;
      sp.ragdollComZ = sp.z;
      sp.ragdollPitch = 0;
      sp.ragdollRoll = 0;
      sp.ragdollAge = 0;
    }
    sp.ragdollActive = true;
    sp.ragdollTimer = Math.max(sp.ragdollTimer, duration);
    sp.ragdollHitCooldown = 0.30;
    sp.ragdollVx = Math.max(-30, Math.min(30, vx));
    sp.ragdollVy = Math.max(-4, Math.min(13.5, vy));
    sp.ragdollVz = Math.max(-30, Math.min(30, vz));
    const speedH = Math.hypot(vx, vz);
    if (speedH > 0.25) sp.rotY = Math.atan2(vx, vz);
    sp.ragdollAngVelX = -(4.8 + speedH * 0.42);
    sp.ragdollAngVelY = (idx % 2 === 0 ? 1 : -1) * (2.6 + Math.min(5.0, speedH * 0.28));
    sp.ragdollAngVelZ = spinBias;

    if (sp.ragdollJointOffset >= 0 && !sp.usingRagdollTrack) {
      sp.usingRagdollTrack = true;
      for (let p = 0; p < sp.entityIds.length; p++) {
        this.entityManager.setEntityAnimOffset(sp.entityIds[p], sp.ragdollJointOffset);
      }
    }
  }

  private updateLunaRidesAndStadiumMatch(deltaSec: number, elapsedSec: number): void {
    const dt = Math.min(deltaSec, 0.05);
    const pPosL = this.playerController.position;
    const pxL = pPosL[0];
    const pzL = pPosL[2];
    const simStep = this.simFrameCounter;

    // 1. Animate Starlight Luna Park Rides (Giant Ferris Wheel, Gondolas, Carousel, Sky Drop Tower)
    const lunaDx = pxL + 128;
    const lunaDz = pzL - 209;
    const updateRides = !this.isMobile || lunaDx * lunaDx + lunaDz * lunaDz <= 12100 || (simStep & 1) === 0;
    if (updateRides) {
      const wheelAng = elapsedSec * 0.32;
      const carouselAng = elapsedSec * 0.85;
      for (let i = 0; i < this.animatedRideNodes.length; i++) {
        const rn = this.animatedRideNodes[i];
        if (rn.tag === 'ferris_wheel') {
          const halfZ = wheelAng * 0.5;
          Mat4.fromTRSValues(
            rn.pivotX, rn.pivotY, rn.pivotZ,
            0, 0, Math.sin(halfZ), Math.cos(halfZ),
            1, 1, 1,
            this.tempRideMat
          );
          this.entityManager.updateEntityMatrixXYZ(rn.entityId, this.tempRideMat, rn.pivotX, rn.pivotY, rn.pivotZ, rn.sphereRadius);
        } else if (rn.tag === 'ferris_gondola') {
          const theta = rn.phase + wheelAng;
          const gx = rn.pivotX + Math.cos(theta) * 10.6;
          const gy = rn.pivotY + Math.sin(theta) * 10.6;
          const gz = rn.pivotZ;
          Mat4.fromTRSValues(gx, gy, gz, 0, 0, 0, 1, 1, 1, 1, this.tempRideMat);
          this.entityManager.updateEntityMatrixXYZ(rn.entityId, this.tempRideMat, gx, gy, gz, rn.sphereRadius);
        } else if (rn.tag === 'carousel_deck') {
          const halfY = carouselAng * 0.5;
          Mat4.fromTRSValues(
            rn.pivotX, rn.pivotY, rn.pivotZ,
            0, Math.sin(halfY), 0, Math.cos(halfY),
            1, 1, 1,
            this.tempRideMat
          );
          this.entityManager.updateEntityMatrixXYZ(rn.entityId, this.tempRideMat, rn.pivotX, rn.pivotY, rn.pivotZ, rn.sphereRadius);
        } else if (rn.tag === 'drop_tower_car') {
          const cyc = (elapsedSec + rn.phase) % 14.0;
          let dy = 1.2;
          if (cyc < 7.0) {
            const u = cyc / 7.0;
            dy = 1.2 + u * 22.3;
          } else if (cyc < 9.5) {
            dy = 23.5;
          } else if (cyc < 10.7) {
            const u = (cyc - 9.5) / 1.2;
            dy = 23.5 - u * u * 22.3;
          } else if (cyc < 11.4) {
            const u = (cyc - 10.7) / 0.7;
            dy = 1.2 + Math.abs(Math.sin(u * Math.PI)) * 1.1;
          }
          Mat4.fromTRSValues(rn.pivotX, dy, rn.pivotZ, 0, 0, 0, 1, 1, 1, 1, this.tempRideMat);
          this.entityManager.updateEntityMatrixXYZ(rn.entityId, this.tempRideMat, rn.pivotX, dy + 0.6, rn.pivotZ, rn.sphereRadius);
        }
      }
    }

    // 2. Simulate Drive-In Metro Arena Football Match (Soccer Ball + 22 AI Footballers + Car/Player Kicks)
    const stad = this.stadiumMatchSpec;
    if (!stad || this.stadiumPlayers.length === 0) return;

    const ball = this.stadiumSoccerBall;
    const stadDx = pxL - stad.center[0];
    const stadDz = pzL - stad.center[2];
    const isFarMobileStad = this.isMobile && stadDx * stadDx + stadDz * stadDz > 11025 && ball.goalCooldown <= 0;
    if (isFarMobileStad) {
      let anyStadRagdoll = false;
      for (let i = 0; i < this.stadiumPlayers.length; i++) {
        if (this.stadiumPlayers[i].ragdollActive) {
          anyStadRagdoll = true;
          break;
        }
      }
      if (!anyStadRagdoll && (simStep & 1) !== 0) return;
    }
    const matchDt = isFarMobileStad ? Math.min(dt * 2.0, 0.08) : dt;

    if (ball.goalCooldown > 0) {
      ball.goalCooldown = Math.max(0, ball.goalCooldown - matchDt);
      if (ball.goalCooldown === 0) {
        ball.x = stad.ballStart[0];
        ball.y = 0.28;
        ball.z = stad.ballStart[2];
        ball.vx = 0;
        ball.vy = 0;
        ball.vz = 0;
      }
    } else {
      ball.vy -= 18.0 * matchDt;
      ball.x += ball.vx * matchDt;
      ball.y += ball.vy * matchDt;
      ball.z += ball.vz * matchDt;
      if (ball.y <= 0.28) {
        ball.y = 0.28;
        if (ball.vy < -1.4) {
          ball.vy = -ball.vy * 0.48;
        } else {
          ball.vy = 0;
        }
        const damp = Math.max(0, 1.0 - matchDt * 1.75);
        ball.vx *= damp;
        ball.vz *= damp;
      } else {
        const airDamp = Math.max(0, 1.0 - matchDt * 0.22);
        ball.vx *= airDamp;
        ball.vz *= airDamp;
      }

      const cx = stad.center[0];
      const cz = stad.center[2];
      const minX = cx - stad.halfW;
      const maxX = cx + stad.halfW;
      if (ball.x < minX) {
        ball.x = minX;
        ball.vx = Math.abs(ball.vx) * 0.72;
      } else if (ball.x > maxX) {
        ball.x = maxX;
        ball.vx = -Math.abs(ball.vx) * 0.72;
      }

      const inGoalMouth = Math.abs(ball.x - cx) <= stad.goalHalfW;
      if (ball.z <= stad.northGoalZ) {
        if (inGoalMouth) {
          ball.awayScore++;
          ball.goalCooldown = 1.6;
          ball.vx *= 0.2;
          ball.vz *= 0.2;
        } else {
          ball.z = stad.northGoalZ;
          ball.vz = Math.abs(ball.vz) * 0.72;
        }
      } else if (ball.z >= stad.southGoalZ) {
        if (inGoalMouth) {
          ball.homeScore++;
          ball.goalCooldown = 1.6;
          ball.vx *= 0.2;
          ball.vz *= 0.2;
        } else {
          ball.z = stad.southGoalZ;
          ball.vz = -Math.abs(ball.vz) * 0.72;
        }
      }

      // Goalpost edge bounces
      for (let side = -1; side <= 1; side += 2) {
        const postX = cx + side * stad.goalHalfW;
        for (let gEnd = 0; gEnd < 2; gEnd++) {
          const postZ = gEnd === 0 ? stad.northGoalZ : stad.southGoalZ;
          const pdx = ball.x - postX;
          const pdz = ball.z - postZ;
          const pd = Math.hypot(pdx, pdz);
          if (pd < 0.45 && pd > 0.001) {
            const nx = pdx / pd;
            const nz = pdz / pd;
            ball.x = postX + nx * 0.45;
            ball.z = postZ + nz * 0.45;
            const dot = ball.vx * nx + ball.vz * nz;
            if (dot < 0) {
              ball.vx -= 1.8 * dot * nx;
              ball.vz -= 1.8 * dot * nz;
            }
          }
        }
      }

      // Player on foot kick ball
      const pPos = this.playerController.position;
      if (this.playerController.activeVehicleIndex < 0 && Math.abs(pPos[1]) < 2.0) {
        const dxB = ball.x - pPos[0];
        const dzB = ball.z - pPos[2];
        const dB = Math.hypot(dxB, dzB);
        if (dB < 0.95 && dB > 0.001) {
          const kickSpd = Math.max(8.5, Math.abs(this.playerController.currentSpeed) * 1.9 + 5.5);
          ball.vx = (dxB / dB) * kickSpd;
          ball.vz = (dzB / dB) * kickSpd;
          ball.vy = Math.max(ball.vy, 2.4);
        }
      }

      // Vehicles driving on pitch punt the soccer ball dynamically!
      for (let vIdx = 0; vIdx < this.vehicles.length; vIdx++) {
        const car = this.vehicles[vIdx];
        const vx = car.position[0];
        const vz = car.position[2];
        if (vx < cx - 50 || vx > cx + 50 || vz < cz - 62 || vz > cz + 62) continue;
        const dxV = ball.x - vx;
        const dzV = ball.z - vz;
        const dSq = dxV * dxV + dzV * dzV;
        if (dSq < 5.2) {
          const dV = Math.sqrt(dSq) || 1;
          const nx = dxV / dV;
          const nz = dzV / dV;
          const carSpd = Math.hypot(Math.sin(car.rotationY) * car.speed + car.velX, Math.cos(car.rotationY) * car.speed + car.velZ);
          const launch = Math.max(9.0, carSpd * 1.65 + 4.5);
          ball.x = vx + nx * 2.35;
          ball.z = vz + nz * 2.35;
          ball.vx = nx * launch;
          ball.vz = nz * launch;
          ball.vy = Math.min(9.5, 2.8 + carSpd * 0.28);
        }
      }
    }

    if (ball.entityId >= 0) {
      ball.rotX += ball.vz * matchDt * 2.5;
      ball.rotZ -= ball.vx * matchDt * 2.5;
      const sx = Math.sin(ball.rotX * 0.5), cxRot = Math.cos(ball.rotX * 0.5);
      const sz = Math.sin(ball.rotZ * 0.5), czRot = Math.cos(ball.rotZ * 0.5);
      Mat4.fromTRSValues(
        ball.x, ball.y, ball.z,
        sx * czRot, -sx * sz, cxRot * sz, cxRot * czRot,
        1, 1, 1,
        this.tempBallMat
      );
      this.entityManager.updateEntityMatrixXYZ(ball.entityId, this.tempBallMat, ball.x, ball.y, ball.z, 0.8);
    }

    // Find 2 closest active Home & Away chasers to keep the match lively even while cars are on pitch
    let closestHome1 = -1;
    let closestHome2 = -1;
    let homeDist1 = Infinity;
    let homeDist2 = Infinity;
    let closestAway1 = -1;
    let closestAway2 = -1;
    let awayDist1 = Infinity;
    let awayDist2 = Infinity;
    for (let i = 0; i < this.stadiumPlayers.length; i++) {
      const sp = this.stadiumPlayers[i];
      if (sp.ragdollActive) continue;
      const d = Math.hypot(ball.x - sp.x, ball.z - sp.z);
      if (sp.team === 'HOME' && (!sp.isKeeper || d < 14.0)) {
        if (d < homeDist1) {
          homeDist2 = homeDist1;
          closestHome2 = closestHome1;
          homeDist1 = d;
          closestHome1 = i;
        } else if (d < homeDist2) {
          homeDist2 = d;
          closestHome2 = i;
        }
      } else if (sp.team === 'AWAY' && (!sp.isKeeper || d < 14.0)) {
        if (d < awayDist1) {
          awayDist2 = awayDist1;
          closestAway2 = closestAway1;
          awayDist1 = d;
          closestAway1 = i;
        } else if (d < awayDist2) {
          awayDist2 = d;
          closestAway2 = i;
        }
      }
    }

    const ballShiftX = (ball.x - stad.center[0]) * 0.36;
    const ballShiftZ = (ball.z - stad.center[2]) * 0.42;
    const pitchMinX = stad.center[0] - stad.halfW + 1.5;
    const pitchMaxX = stad.center[0] + stad.halfW - 1.5;
    const pitchMinZ = stad.northGoalZ + 2.0;
    const pitchMaxZ = stad.southGoalZ - 2.0;

    for (let i = 0; i < this.stadiumPlayers.length; i++) {
      const sp = this.stadiumPlayers[i];
      if (sp.ragdollHitCooldown > 0) sp.ragdollHitCooldown = Math.max(0, sp.ragdollHitCooldown - matchDt);
      if (sp.kickCooldown > 0) sp.kickCooldown = Math.max(0, sp.kickCooldown - matchDt);

      if (sp.ragdollActive) {
        this.stepAndRenderRagdoll(matchDt, sp, i * 0.31);
        sp.punchTarget.position[0] = sp.ragdollComX;
        sp.punchTarget.position[1] = Math.max(0, sp.ragdollComY - 0.85);
        sp.punchTarget.position[2] = sp.ragdollComZ;
        if ((sp.ragdollTimer <= 0 && sp.ragdollComY <= 1.6) || sp.ragdollAge >= 2.2) {
          sp.ragdollActive = false;
          sp.usingRagdollTrack = false;
          if (sp.ragdollSlotIdx >= 0 && sp.ragdollSlotIdx < this.stadiumRagdollPoolOwner.length) {
            this.stadiumRagdollPoolOwner[sp.ragdollSlotIdx] = -1;
          }
          sp.ragdollSlotIdx = -1;
          sp.ragdollJointOffset = -1;
          sp.ragdollVx = 0;
          sp.ragdollVy = 0;
          sp.ragdollVz = 0;
          sp.x = Math.max(pitchMinX, Math.min(pitchMaxX, sp.ragdollComX));
          sp.z = Math.max(pitchMinZ, Math.min(pitchMaxZ, sp.ragdollComZ));
          sp.ragdollPitch = 0;
          sp.ragdollRoll = 0;
          sp.punchTarget.position[1] = 0;
          const recOff = sp.usingFastTrack ? sp.fastWalkTrackOffset : sp.walkTrackOffset;
          for (let p = 0; p < sp.entityIds.length; p++) {
            this.entityManager.setEntityAnimOffset(sp.entityIds[p], recOff);
          }
        } else {
          continue;
        }
      }

      const isPrimaryChaser = i === closestHome1 || i === closestAway1;
      const isSecondChaser = i === closestHome2 || i === closestAway2;
      let tx: number;
      let tz: number;
      if (isPrimaryChaser && ball.goalCooldown <= 0) {
        tx = ball.x;
        tz = ball.z;
      } else if (isSecondChaser && ball.goalCooldown <= 0) {
        tx = Math.max(pitchMinX, Math.min(pitchMaxX, ball.x + ((i % 2 === 0 ? 1 : -1) * 3.8)));
        tz = Math.max(pitchMinZ, Math.min(pitchMaxZ, ball.z + (sp.team === 'HOME' ? -3.0 : 3.0)));
      } else if (sp.isKeeper) {
        tx = stad.center[0] + Math.max(-4.2, Math.min(4.2, (ball.x - stad.center[0]) * 0.45));
        tz = sp.homeZ;
      } else {
        const swayX = Math.sin(elapsedSec * 1.4 + i * 0.9) * 2.2;
        const swayZ = Math.cos(elapsedSec * 1.2 + i * 1.1) * 2.4;
        tx = Math.max(pitchMinX, Math.min(pitchMaxX, sp.homeX + ballShiftX + swayX));
        tz = Math.max(pitchMinZ, Math.min(pitchMaxZ, sp.homeZ + ballShiftZ + swayZ));
      }

      const dx = tx - sp.x;
      const dz = tz - sp.z;
      const distT = Math.hypot(dx, dz);
      const sprinting = (isPrimaryChaser || isSecondChaser) && distT > 0.9;

      if (distT > 0.25) {
        sp.rotY = Math.atan2(dx, dz);
        const moveSpd = isPrimaryChaser ? 7.8 : isSecondChaser ? 6.4 : 3.4;
        const step = Math.min(distT, moveSpd * matchDt);
        sp.x += (dx / distT) * step;
        sp.z += (dz / distT) * step;
      } else {
        sp.rotY = Math.atan2(ball.x - sp.x, ball.z - sp.z);
      }

      // Kick soccer ball toward opponent goal when within foot range!
      const distBall = Math.hypot(ball.x - sp.x, ball.z - sp.z);
      if (distBall < 0.92 && sp.kickCooldown <= 0 && ball.goalCooldown <= 0) {
        sp.kickCooldown = 0.65;
        const targetGoalZ = sp.team === 'HOME' ? stad.southGoalZ + 2.0 : stad.northGoalZ - 2.0;
        const spreadX = ((i % 5) - 2) * 3.8 + Math.sin(elapsedSec * 2.1 + i) * 3.2;
        const gx = stad.center[0] + spreadX - ball.x;
        const gz = targetGoalZ - ball.z;
        const gLen = Math.hypot(gx, gz) || 1;
        const power = sp.isKeeper ? 17.5 : 13.5 + (i % 3) * 1.8;
        ball.vx = (gx / gLen) * power;
        ball.vz = (gz / gLen) * power;
        ball.vy = sp.isKeeper ? 4.4 : 2.2 + (i % 2) * 1.1;
      }

      if (sprinting !== sp.usingFastTrack) {
        sp.usingFastTrack = sprinting;
        const targetOff = sprinting ? sp.fastWalkTrackOffset : sp.walkTrackOffset;
        for (let p = 0; p < sp.entityIds.length; p++) {
          this.entityManager.setEntityAnimOffset(sp.entityIds[p], targetOff);
        }
      }

      sp.punchTarget.position[0] = sp.x;
      sp.punchTarget.position[1] = 0;
      sp.punchTarget.position[2] = sp.z;

      const halfY = sp.rotY * 0.5;
      Mat4.fromTRSValues(
        sp.x, 0, sp.z,
        0, Math.sin(halfY), 0, Math.cos(halfY),
        sp.scaleXZ, sp.scaleY, sp.scaleXZ,
        this.tempCitizenMat
      );
      for (let p = 0; p < sp.entityIds.length; p++) {
        this.entityManager.updateEntityMatrixXYZ(sp.entityIds[p], this.tempCitizenMat, sp.x, 0.9, sp.z, 1.9);
      }
    }
  }

  private computeDistrictName(x: number, z: number): string {
    if (x >= 302 && x <= 406 && z >= 4 && z <= 132) return 'Metro Arena Stadium';
    if (x >= -158 && x <= -98 && z >= 176 && z <= 242) return 'Starlight Luna Park';
    if (x >= -222 && x <= -162 && z >= -172 && z <= -106) return 'Memorial Cemetery';
    if (x >= -94 && x <= -34 && z >= -172 && z <= -106) return 'NW Central Park';
    if (x >= 98 && x <= 158 && z >= -172 && z <= -106) return 'East Civic Park';
    if (x >= -94 && x <= -34 && z >= 176 && z <= 242) return 'South Fountain Park';
    if (z < -185) return 'Max Security Prison';
    if (x >= -36 && x <= 26 && z >= 58 && z <= 108) return 'South Precinct';
    if (x >= -38 && x <= 98 && z >= -42 && z <= 46) return 'Downtown Core';
    if (x > 165) return 'Harbor East';
    if (x < -105) return 'West Suburbs';
    if (z > 135) return 'Metro South Ring';
    if (z < -70) return 'North Parkway';
    return 'Midtown';
  }

  public getMinimapSnapshot(): MinimapSnapshot {
    const buf = this.minimapSnapshotBuf;
    const pPos = this.playerController.position;
    buf.playerX = pPos[0];
    buf.playerZ = pPos[2];
    const activeV = this.playerController.activeVehicleIndex;
    buf.isDriving = activeV >= 0;
    buf.playerRotY =
      activeV >= 0 && this.vehicles[activeV]
        ? this.vehicles[activeV].rotationY
        : this.playerController.rotationY;
    buf.camTheta = this.playerController.cameraTheta;
    buf.policeAlertActive = this.policeAlertActive;
    buf.bigCrimeActive = this.bigCrimeActive;
    buf.ballX = this.stadiumSoccerBall.x;
    buf.ballZ = this.stadiumSoccerBall.z;
    buf.landmarks = this.cityLandmarks;

    const vLen = this.vehicles.length;
    if (this.minimapVehiclesBuf.length !== vLen) {
      this.minimapVehiclesBuf = new Array(vLen);
      for (let i = 0; i < vLen; i++) {
        this.minimapVehiclesBuf[i] = { x: 0, z: 0, rotY: 0, kind: 'parked', activeAlert: false };
      }
      buf.vehicles = this.minimapVehiclesBuf;
    }

    for (let i = 0; i < vLen; i++) {
      const car = this.vehicles[i];
      const slot = this.minimapVehiclesBuf[i];
      slot.x = car.position[0];
      slot.z = car.position[2];
      slot.rotY = car.rotationY;
      if (car.id.startsWith('police_')) {
        slot.kind = 'police';
        slot.activeAlert = this.policeAlertActive;
      } else if (car.id.startsWith('traffic_')) {
        slot.kind = 'traffic';
        slot.activeAlert = false;
      } else {
        slot.kind = 'parked';
        slot.activeAlert = false;
      }
    }
    return buf;
  }
}
