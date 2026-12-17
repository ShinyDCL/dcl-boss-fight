# asset_pipeline

Generates every 3D model and its textures for the scene from code, in headless Blender, and writes them ready to use
into `../assets/scene/models/`. Nothing is made by hand: change a script and rerun. Also writes where the models stand
(`../assets/scene/main.composite`).

Needs **Blender 4.5** (it ships its own Python with numpy) and nothing else. On Windows, `blender` below is
`"C:\Program Files\Blender Foundation\Blender 4.5\blender.exe"`.

This folder is never deployed (`.dclignore` lists it); only its output in `assets/scene/` ships. The built models and
textures *are* committed, so the scene deploys without Blender; the generated `library.blend` is not (`.gitignore`).

## Use

Run from the project root.

1. **Build the models**: writes `assets/scene/models/<Name>.glb`, their textures to `assets/scene/models/textures/`,
   and `asset_pipeline/library.blend`: every distinct piece of the models (a lollipop, a plushie, a sofa, a speaker
   stack...) once, about its own origin, side by side - to look at in Blender; each with its collider in the game, if it
   has one (a wireframe). A few seconds.

   ```
   blender --background --factory-startup --python asset_pipeline/build.py
   blender --background --factory-startup --python asset_pipeline/build.py -- --only lobby
   ```

   `--only` builds some groups (`GROUPS` in `build.py`); the library then holds only those.

2. **Place them**: writes `assets/scene/main.composite`, the static scene (plain Python, no Blender), and
   `src/client/world/arenaContent.ts`, the arena's models, which the scene adds only when a player heads there (`src/client/world/arenaLoader.ts`).
   Rerun it when a placement changes; never edit either by hand or in the Creator Hub (the next run overwrites them).

   ```
   python asset_pipeline/scene.py
   ```

Not made here: the skills' sheet `fx_skills.png` (1024 x 512: the blue bolt and the pink one, each 256 x 512, then the
Shockwave's burst, 512 square) and `p_smoke_cloud.png`, both in `assets/scene/models/textures/`, are AI-generated
images (ChatGPT), cut out and sized once (the smoke also lightened, its darker parts most; the burst, magenta at
first, turned towards the scene's pink); the build leaves them as they are. The painted effect pictures (the flash,
the glint, the circles, the rings, the walls of light) share `fx_atlas.png` (`paint.fx_atlas`).

Textures are written squeezed: PNGs at zlib's hardest with the best filter per row (RGB when opaque), and the big
opaque ones as JPEG (`export.JPEG`). Pictures that share a model's material sit in an atlas (`mats.ATLAS`: the
boss's eyes and belly heart in `boss_face.jpg`, the walls of light in `fx_atlas.png`).

## What is in here

| Path | What it is |
|---|---|
| `build.py` | Builds every model group and exports each top-level object as `<object name>.glb`; saves `library.blend`. |
| `scene.py` | Writes `main.composite` (the entities, their models and where they stand, and the name on the lobby's marquee) `src/client/world/arenaContent.ts` (the arena's models, loaded on demand) and `src/shared/pads.ts` (where the jump pads stand). |
| `legends.py` | Renders the arena keys' letters into `lib/legends.png` (run with the system Python, Pillow; again whenever a floor word changes). |
| `fonts/` | The keys' letters' font, Barlow SemiBold, and its licence (SIL Open Font License, `OFL.txt`). |
| `lib/geo.py` | Mesh building in Decentraland axes: primitives, outlines (hearts, stars), puffy inflated shapes, UVs, the ink outline, `Model` (parts joined into one object), colliders. |
| `lib/cleanup.py` | Before export: strip faces nobody can see, check every closed piece's normals. |
| `lib/tex.py` | The palette and the texture painting toolkit (numpy, signed distance fields). |
| `lib/paint.py` | Every texture: the flat-colour swatch atlas, patterns, stickers, eyes, records, key legends; and the textures only the scene's code uses (`scene_textures()`: the lit keys' glow, the boss's shield, the fight's effects and particle sprites, the skills' and hearts' icons, the screen's frame), written beside the others. |
| `lib/mats.py` | The materials (`DEFS`) and how they are made in Blender. |
| `lib/export.py` | GLB export: textures moved out into `textures/`, alpha modes, no Draco. |
| `models/lobby.py`, `models/lobby_props.py` | The lobby: plaza, launch pad, decorations, sky inflatables; the black-and-white panda props. |
| `models/lobby_library.py` | The lobby's library: each distinct piece once (`PIECES`), built with the same functions as the models. |
| `models/arena.py`, `models/arena_library.py` | The arena: the keyboard floor (192 tiles of 3 x 3 keys spelling DECENTRALAND, GAMEOVER2026 and THEFINALBOSS, 4 tile models: the code drops, lights and reddens them one by one; no case round them), jump pads (each in the middle of a tile), the lit key, the respawn cloud, the stands, floaties, disco balls and clouds, the panda's stage, its spiral of light, its tornadoes and the walls of light round the warnings and aiming circles; its library. |
| `models/lobby_layout.py` | Where the piano path's keys stand (one entity each: `src/client/lobby/piano.ts` sinks and lights them), plain Python: read by the models and by `scene.py`. |
| `models/boss.py`, `models/boss_rig.py`, `models/boss_library.py` | The boss, Megapaw: its body, head, tail, belly heart and arms (`boss.py`), joined into one mesh on a skeleton with its clips (its dance (a rave jump), walk, dizzy, defeat, its attacks' groove, spin and two slams, a robot dance and standing still: `boss_rig.py`; the scene's code plays them), the big hearts holding up its shield, the glow round it on its entrance, its horde's trios of red keycaps marked X; its library. |
| `models/arena_layout.py` | Where things stand in the arena (floor grid, stands, floaties, pads), plain Python: read by the models and by `scene.py`. |
| `models/shapes.py` | Shape helpers shared by the models (clouds, speakers, inflatables, stickers). |

**Axes:** every shape is built in Decentraland's axes (x east, y up, z north; a model's front faces -z) and turned
into Blender's on the way in (`geo.to_object`), so numbers in the scripts are the numbers the scene uses.

**Names:** a model's file name is its object name in Blender (`Lobby_Plaza` -> `Lobby_Plaza.glb`). Its collider is a
child object named `<model>_collider`, exported inside the same GLB.

**The look:** flat candy colours lit by the sun and sky (only bulbs, LEDs and eyes glow), thick navy ink outlines
(an inverted hull: the mesh pushed out along its normals, turned inside out, drawn with backface culling), polka
dots, checkers, stripes, stickers and inflated puffy shapes. Plain-coloured parts all share one material: their UVs
are pinned to a cell of the 256 px swatch atlas (`paint.SWATCHES`), so any number of colours costs one draw call;
the ink outlines too (the ink cell).

## Decentraland rules the models rely on

These were each learned from a deploy; the pipeline keeps them.

- **Textures live in a subfolder of the models** (`models/textures/<name>.png`), and each GLB points at them by URI
  instead of embedding them. A texture several models use downloads once. Never put textures beside the models in a
  parent folder: the mobile explorer fails to load a model whose texture path starts with `../`.
- **No Draco compression.** Draco-compressed models come out washed out after the server's conversion, at every
  setting. Players download the converted asset bundles anyway, so Draco only ever saved upload size.
- **Texture sides are powers of two, at most 1024.** The server caps textures at 1024 when it converts.
- **JPEG for opaque painted textures is fine, PNG for the rest** (alpha, masks, atlases, crisp detail or lettering).
- **Every scene model renders single-sided.** The Explorer forces back-face culling on scene GLB materials whatever
  they say, so `doubleSided: true` does nothing. Anything seen from both sides (cards, leaves, wings, open tube ends)
  needs its faces duplicated with reversed winding, the copy on **its own vertices**: a face built on the exact vertex
  set of an existing face is merged away when the mesh is validated, and silently vanishes (check that the triangle
  count doubled). The export writes `doubleSided: false` and the materials use backface culling, so Blender shows
  what the Explorer draws; the ink outline depends on it.
- **Curves shade smooth, corners sharp.** Every part is smooth-shaded; an edge is split sharp only where its faces
  meet at more than `geo.SHARP_ANGLE` (80 degrees: a box's edges, a cylinder's rim) or a generator marks it
  (`prism(sharp=)`). A curved part (sphere, torus, tube, ring, cushion) bends at most 72 degrees between faces even at
  5 sides round, so cutting its sides to save triangles never makes it faceted. A wire of 4 sides or fewer:
  `geo.soft_all()`. Never split edges to make them sharp: mark them (`edge.smooth = False`).
- **Every model is cleaned before export** (`lib/cleanup.py`, run by `build.py`): each part's vertices are merged by
  distance (`geo.MERGE_DIST`), every closed piece's normals are checked (the build prints `WRONG NORMALS` for any
  piece facing inwards; the ink hull faces inwards on purpose), and faces nobody can ever see are stripped (buried in
  other parts, or lying face down on the floor in the models listed in `lobby.GROUNDED`). The ink hull never hides
  anything (from outside it is all culled back faces); see-through materials neither hide nor go. The library is
  not stripped: it shows every piece whole.
- **No two visible faces in one plane.** Coplanar faces flicker (z-fighting), worse at a distance: keep stacked layers
  (decals, stickers, trim, panels) **at least 1 cm** apart, and let pieces meet instead of overlapping with faces in
  one plane. Same-coloured faces of one material can share a plane harmlessly (nothing changes when they swap).
- **Vertex colours are ignored.** All colour comes from textures (here: the swatch atlas).
- **One UV map per model** (Decentraland's 3D model docs).
- **Objects named `*_collider` become invisible colliders.** They are also what the pointer hits. The
  `_collider_box`, `_collider_sphere` and `_collider_capsule` suffixes the docs mention do nothing (the explorer and
  the asset-bundle converter only check that a name contains `_collider` and always build a mesh collider), so keep
  colliders low-poly instead: boxes and cylinders of 6 - 24 sides.
- **A collider blocks only from its front side**, for players and for the third-person camera. Make colliders closed
  solids; a sheet that must block from both sides needs both windings (the reversed copy on its own vertices). Players
  jump onto everything: leave no gap between solids an avatar can drop into and not climb out of.
- **Collision masks** are set where the model is placed (`scene.py` `glb()`): by default visible meshes don't collide
  (`visibleMeshesCollisionMask: 0`) and the `_collider` meshes block players and the pointer
  (`invisibleMeshesCollisionMask: 3`). Out-of-reach scenery gets `0, 0`.
- **One animation clip per model, played on its own.** A model with no `Animator` plays its first clip, so keep all
  of a model's motion in one clip, and animate node transforms only (no shader or particle animation). The models here
  have no animation (`export_animations=False`); motion comes from the scene's code (tweens, transforms). A model
  that does get animation exports with the timeline at its first frame (`scene.frame_set(scene.frame_start)`: nodes
  export as they stand at the current frame) and `export_animation_mode='ACTIVE_ACTIONS'` (the default leaks every
  action in the .blend into the GLB).
- **Export settings:** binary `.glb`, +Y up (a Z-up export loads tipped over), modifiers applied, no cameras or
  lights (`lib/export.py`).
- **Emission** comes through the material's emissive texture and strength; the in-world bloom makes strong values
  look much brighter than in Blender, so no material glows stronger than 0.6.

## Performance: what costs what

- **Draw calls are what players feel.** One draw call per material slot per rendered object. Decentraland does no
  batching or instancing, so placing one GLB many times shares its download and memory but not its draw calls. Only
  joining meshes in Blender cuts them: that is why each lobby model is one object of many parts (`geo.Model`).
- **Share materials.** Every distinct material on an object is another draw call: pin flat colours to an atlas
  (the swatch atlas) instead of making a material per colour, and reuse patterns across models.
- **Texture format and file size matter less than they look.** The server converts every model to an asset bundle,
  compresses its textures and caps them at 1024. File size mostly costs upload time and raw-GLB previews.
- **Triangles** count against the scene's limits, which scale with its parcel count. `build.py` prints each model's
  triangles; the ink outline doubles a part's triangles, so give it only to parts whose silhouette matters.
