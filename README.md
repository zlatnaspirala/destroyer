# Destroyer

## Ultimate webgpu setup

Destroyer is created with google studio. I forces some stuff from begin like subgroups GPU feature etc.

The default application scene remains the full **Destroyer Anarchy** 3D open-city WebGPU game (`src/engine/DestroyerEngine.ts`).

---

## Minimal Example: Ground + Rotating Cube + Volumetric Light

A standalone minimal example lives at `src/engine/examples/VolumetricCubeDemo.ts`.
You can launch it at any time without modifying the default game template:

- Click **`Cube Demo`** in the top navigation bar (and click **`Anarchy`** to switch back to Destroyer)
- Or open `?demo=volumetric-cube` in the URL

### How to Build That Demo Step by Step

1. **Create the Core WebGPU Engine Objects**
   Instantiate `DeviceManager`, `FlatEntityManager`, `Camera`, and `IndirectRenderer`:

   ```ts
   import { Camera } from './engine/camera/Camera';
   import { DeviceManager } from './engine/core/Device';
   import { FlatEntityManager } from './engine/core/FlatEntityManager';
   import { GLBLoader } from './engine/loaders/GLBLoader';
   import { ProceduralModels } from './engine/loaders/ProceduralModels';
   import { Mat4 } from './engine/math/Mat4';
   import { IndirectRenderer } from './engine/render/IndirectRenderer';

   const deviceManager = new DeviceManager();
   const entityManager = new FlatEntityManager(256, 32, 64);
   const camera = new Camera();
   const renderer = new IndirectRenderer(deviceManager, entityManager, camera);

   await deviceManager.init(true);
   deviceManager.configureCanvas(canvas);
   entityManager.initGPU(deviceManager.getDevice());
   await renderer.initPipelines({
     enableSubgroups: true,
     enableCulling: true,
     cullDistance: 120.0,
   });
   ```

2. **Configure Lighting & Volumetric Ray Mode**
   Aim the directional spotlight and turn on volumetric beam scattering:

   ```ts
   renderer.dayNightEnabled = false;
   renderer.bloomEnabled = true;
   renderer.ssrEnabled = true;
   renderer.volumetricEnabled = true;

   // Light pointing from [3.8, 8.0, 2.8] toward scene origin
   renderer.lightDir = [-0.41, -0.86, -0.30];
   renderer.lightColor = [1.0, 0.88, 0.62];
   renderer.lightIntensity = 2.65;
   renderer.ambientIntensity = 0.24;
   ```

3. **Generate Geometry (`Ground`, `Cube`, and `Volumetric Light Cone`)**
   Pack `ParsedGLBPrimitive` meshes into the unified 22-float vertex stride and register each mesh on `entityManager`:

   ```ts
   const groundPrim = ProceduralModels.createCube(0.5);
   groundPrim.name = 'Ground_Slab';

   const cubePrim = ProceduralModels.createCube(0.95);
   cubePrim.name = 'Rotating_Cube';

   const conePrim = ProceduralModels.createVolumetricCone(0.32, 3.8, 10.6, 36);
   conePrim.name = 'Volumetric_Light_Cone'; // 'volumetric' routes this mesh to the additive volumetric pipeline

   // Interleave with GLBLoader.interleavePrimitive(p), register via entityManager.registerMesh(...),
   // and upload with renderer.uploadGeometry(combinedVerts, combinedIndices).
   ```

4. **Register Materials & Spawn the Entities**
   - **Ground**: scaled `[36, 0.25, 36]` at `[0, -0.125, 0]` (`flags: 4` for crisp modular floor tiles receiving shadows)
   - **Rotating Cube**: positioned at `[0, 1.85, 0]` with metallic cyan PBR material
   - **Volumetric Light Cone**: placed at the emitter `[3.8, 8.0, 2.8]` and aligned with the spotlight vector using `flags: 32` (`fs_volumetric` additive blend pass in `IndirectRenderer`)

5. **Update Bind Groups & Run the Render Loop**
   Bind storage buffers once via `renderer.updateBindGroups(...)`, then rotate the cube matrix each animation frame:

   ```ts
   const cubeMatrix = Mat4.create();
   let angleY = 0;

   function frame(now: number) {
     angleY += 0.016;
     const qy = Math.sin(angleY * 0.5);
     const qw = Math.cos(angleY * 0.5);
     Mat4.fromTRSValues(0, 1.85, 0, 0, qy, 0, qw, 1, 1, 1, cubeMatrix);
     entityManager.updateEntityMatrixXYZ(cubeEntityId, cubeMatrix, 0, 1.85, 0, 2.2);

     entityManager.uploadToGPU(deviceManager.getDevice());
     camera.update(0.016);
     renderer.render(now * 0.001, {});
     requestAnimationFrame(frame);
   }
   ```

---

## Credits

 - https://www.mixamo.com/#/?page=1&query=walk&type=Motion%2CMotionPack
