# Destroyer

## Ultimate webgpu setup

Destroyer is created with google studio. I forces some stuff from begin like subgroups GPU feature etc.

The default application scene remains the full **Destroyer Anarchy** 3D open-city WebGPU game (`src/engine/DestroyerEngine.ts`). Engine can be reused for any other demo.



<p align="center">
  <img src="public/image.png" alt="Game play" width="612" />
</p>

---

## Out-of-Core Engine Export (`src/engine/index.ts`)

Standalone examples in the root `/examples` directory import the ready-to-use `engine` instance (or `createEngine()`) directly from `src/engine` without depending on the Destroyer Anarchy game world:

```ts
import { engine, ProceduralModels, Mat4 } from '../src/engine';
```

---

## Minimal Example: Ground + Rotating Cube + Volumetric Light

The standalone example lives at root: `examples/VolumetricCubeDemo.ts`.
You can launch it at any time without changing the default game template:

- Click **`Cube Demo`** in the top navigation bar (and click **`Anarchy`** to return to Destroyer)
- Or open `?demo=volumetric-cube` in the URL

### How to Build That Demo Step by Step

1. **Initialize the Exported `engine` Instance**
   Import `engine`, `ProceduralModels`, and `Mat4` from `../src/engine` and attach it to your `<canvas>`:

   ```ts
   import { engine, ProceduralModels, Mat4 } from '../src/engine';

   await engine.init(canvas, {
     enableSubgroups: true,
     enableCulling: true,
     cullDistance: 120.0,
   });
   ```

2. **Configure Lighting & Volumetric Ray Mode**
   Aim the directional spotlight and turn on volumetric beam scattering:

   ```ts
   engine.renderer.dayNightEnabled = false;
   engine.renderer.bloomEnabled = true;
   engine.renderer.ssrEnabled = true;
   engine.renderer.volumetricEnabled = true;

   // Light pointing from [3.8, 8.0, 2.8] toward scene origin
   engine.renderer.lightDir = [-0.41, -0.86, -0.30];
   engine.renderer.lightColor = [1.0, 0.88, 0.62];
   engine.renderer.lightIntensity = 2.65;
   engine.renderer.ambientIntensity = 0.24;
   ```

3. **Upload Procedural Geometry (`Ground`, `Cube`, and `Volumetric Light Cone`)**
   Generate meshes with `ProceduralModels` and upload them in one call with `engine.uploadPrimitives(...)`:

   ```ts
   const groundPrim = ProceduralModels.createCube(0.5);
   groundPrim.name = 'Ground_Slab';

   const cubePrim = ProceduralModels.createCube(0.95);
   cubePrim.name = 'Rotating_Cube';

   const conePrim = ProceduralModels.createVolumetricCone(0.32, 3.8, 10.6, 36);
   conePrim.name = 'Volumetric_Light_Cone'; // 'volumetric' routes this mesh to the additive volumetric pipeline

   const [groundMeshId, cubeMeshId, coneMeshId] = engine.uploadPrimitives([
     groundPrim,
     cubePrim,
     conePrim,
   ]);
   ```

4. **Register Materials & Spawn Entities**
   Register PBR materials (`engine.registerMaterial`), spawn the Ground, Cube, and Volumetric Light Cone (`engine.addEntity`), then call `engine.commitEntities()`:

   - **Ground**: scaled `[36, 0.25, 36]` at `[0, -0.125, 0]` (`flags: 4` for crisp modular floor tiles receiving shadows)
   - **Rotating Cube**: positioned at `[0, 1.85, 0]` with metallic cyan PBR material
   - **Volumetric Light Cone**: placed at the emitter `[3.8, 8.0, 2.8]` and aligned with the spotlight vector using `flags: 32` (`fs_volumetric` additive blend pass)

5. **Animate the Cube with `engine.onFrame` and Start**

   ```ts
   const cubeMatrix = Mat4.create();
   let angleY = 0;

   engine.onFrame((deltaSec) => {
     angleY += deltaSec * 0.95;
     const qy = Math.sin(angleY * 0.5);
     const qw = Math.cos(angleY * 0.5);
     Mat4.fromTRSValues(0, 1.85, 0, 0, qy, 0, qw, 1, 1, 1, cubeMatrix);
     engine.updateEntityMatrix(cubeEntityId, cubeMatrix, 0, 1.85, 0, 2.2);
   });

   engine.start();
   ```

---

## Credits

 - https://www.mixamo.com/#/?page=1&query=walk&type=Motion%2CMotionPack
