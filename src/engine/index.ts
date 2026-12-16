/**
 * Destroyer Engine - Public Core Entry Point
 * Exports reusable engine instances, factories, renderers, geometry generators, and math utilities
 * for out-of-core examples (/examples) and custom 3D scenes.
 */

import { createEngine } from './core/EngineInstance';

export { DestroyerEngine, isMobileBrowser } from './DestroyerEngine';
export { EngineInstance, createEngine } from './core/EngineInstance';
export type { EngineInstanceOptions, EngineFrameStats } from './core/EngineInstance';

export { DeviceManager } from './core/Device';
export { FlatEntityManager } from './core/FlatEntityManager';
export { Camera } from './camera/Camera';
export { IndirectRenderer } from './render/IndirectRenderer';
export { ProceduralModels } from './loaders/ProceduralModels';
export { GLBLoader } from './loaders/GLBLoader';
export { Mat4 } from './math/Mat4';
export * from './core/Types';

/**
 * Ready-to-use shared engine instance for standalone out-of-core examples.
 */
export const engine = createEngine();
