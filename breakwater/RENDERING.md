# How a Breakwater frame is made

[Game and controls](README.md) · [Renderer code](src/render.js) · [WGSL materials](src/shaders.js)

Choose **Free demolition** and drive east from **Hotel Square**, past the **Fish Market**. Beyond the PORT gate, look at the puddles under the forklift. In **Settings → Lighting and weather**, change **After rain** to **Dusk**. In the shipyard you will see the direction of the shadows, the colour of the fog and the lamp reflections change. Both views below come from the game.

| After rain | Dusk |
| --- | --- |
| ![The shipyard by day](../docs/breakwater/shipyard-day.webp) | ![The hall lights at dusk](../docs/breakwater/shipyard-dusk.webp) |

## From voxel grid to picture

[Juan Diego Montoya's analysis](https://juandiegomontoya.github.io/teardown_breakdown.html) shows how changing geometry, visibility, light, reflections and camera effects can work together. In Breakwater these tasks are split between a simulation in JavaScript, WGSL materials and the [Zorza.js 0.8.2](https://github.com/Arkazzae/zorza.js) graphics pipeline. The maps, tools, textures, shaders and animations were made for this game.

| Stage | Approach in Breakwater |
| --- | --- |
| Surface visibility | The [world](src/world.js) stores material identifiers above ground in a grid of **1920 × 1152 × 160 voxels** (X × Z × Y). It covers 240 × 144 m of land and sea and 20 m of height. Copper Mole uses the same code with a grid of **576 × 576 × 160**. The [mesh generator](src/mesh.js) discards covered faces and merges neighbouring rectangles with matching material, normals and lighting. |
| Editing during play | A chunk has a side of 32 voxels, or 4 m. The grid is divided into **10,800 chunks** (60 × 36 × 5). When a chunk first changes, the game keeps its original cells for a restart. After an opening is cut, the game marks the changed chunks and their neighbours at the boundaries. One Zorza scene edit replaces their geometry and the matching parts of the reflection texture and adds the pieces that broke away. A wall and its fragments therefore swap in the same frame. Further changes wait in a set for the next edit. |
| Edges and glass | Normals on convex corners tilt slightly towards the neighbouring face. Concave edges keep a sharp shadow. Panes have a separate index range with transparency blending. After they are broken, the inner walls remain visible. |
| Diffuse light | While the mesh is built, four slanted rays and a vertical sky visibility test give an approximate light level. Corner occlusion is calculated separately. The shader takes eight samples of the surroundings to add the colour of nearby walls and darken the places where surfaces meet. |
| Sun and lamps | Three cascades of shadow maps cover the yard. The flashlight has its own cone of light and shadow. Fixtures tied to voxels go dark when their last glowing element is destroyed. Extra lights handle the heated spot and the flames. |
| Materials | The [palette](src/materials.js) sets the base colour. Among other things, the shader calculates the direction of wood grain, brick joints, missing paint and dirt at the base of a wall. Painted metal, painted masonry and painted boards share a colour but not a material: only the boards have a grain, and only they burn. Roughness and metalness set apart sheet metal, wood and glass. |
| Vegetation | [Trees](src/trees.js), [gardens](src/garden.js) and [waterfront plants](src/dunes.js) are made of voxels. Light brightens leaves from behind, depending on the direction of the sun and the visibility of the sky. Dapples of light move across the crown without changing the position of the branches. Birch bark has horizontal stripes, and other trees have vertical furrows. |
| Camera and final picture | Five rays around the crosshair give the median distance for optional depth of field. Zorza handles exposure adaptation, ACES, AgX or Neutral tone mapping, bloom, vignette, grain and TAA where they are available. The HTML interface is drawn above the scene. |

### Changing quality during play

The [settings panel](src/settings.js) passes your preferences to the [renderer](src/render.js). The [camera and effects configuration](src/graphics.js) takes the capabilities of the active device into account. When you change shadow quality, the game chooses which lights cast shadows. The resolution of the shadow maps stays fixed. The detail of fire, reflections and water changes without rebuilding the city. With fewer particles, the game limits visible fragments, dust and precipitation while keeping the same physics step.

A section that breaks off is [meshed once](src/wrecks.js), with one joint for each of its blocks. From then on every block follows the body it belongs to, so a falling wall can break up again and again without new geometry, and the pieces of a whole house draw in a few calls.

## Visibility behind a wall

Zorza checks whether the bounding volume of a mesh intersects the camera's field of view. Each [map chunk](src/mesh.js) now has its own centre. The size of the volume therefore depends on the geometry of the chunk and stays small even in a distant corner of the city.

The [occlusion test](src/occlusion.js) runs on the CPU. For each chunk with a side of 4 m, the game looks for a cross-section between the camera and the chunk that is completely filled with opaque voxels. It checks a rectangle that covers the rays from the whole camera cell to all corners of the chunk. A hole one voxel wide, or glass, rules out that cross-section. The result can be kept while the camera turns on the spot.

The game looks for occluders within 32 m and samples farther layers less often. It may therefore send more geometry to be drawn, but the view distance stays the same. When the terrain changes, the game does not use chunks waiting to be sent to the GPU as occluders, and it checks visibility again once the changes are committed. Vehicles, detached bodies and players are outside this test.

A [local patch for Zorza 0.8.2](patches/zorzajs@0.8.2.patch) adds `cameraVisible` to instances on both WebGPU and WebGL 2. An occluded chunk still casts shadows and takes part in reflections and collisions. The patch also balances the search tree of the physics engine, lets a body drop single colliders and takes over mesh data without copying it. pnpm applies the patch during installation. Compare the [view with the occlusion test](http://localhost:5189/) and the [view without the test](http://localhost:5189/?occlusion=0). Culling outside the frame works in both.

| Hall 07 before the strike | View through the breach |
| --- | --- |
| ![The wall between the hall's windows](../docs/breakwater/wall.webp) | ![Through the opening you can see the boat's hull, lamps and roof trusses](../docs/breakwater/breach.webp) |

## Reflections and weather

In the Mill District, the [reflection atlas](src/mesh.js) measures **3072 × 3636 pixels**. The one for Copper Mole is smaller. Each chunk of the world takes up a tile of **32 × 32 texels**. A row holds 96 tiles, so all the chunks take up 113 rows. The remaining 20 lines of the texture are set aside for the palette and a vehicle.

The game picks one material for every 2 × 2 × 2 voxels. A chunk therefore gives 16 × 16 × 16 samples. The four RGBA channels of each texel hold four material indices from successive height layers. Index zero means air.

The [shader](src/shaders.js) picks a channel based on height and takes the colour and emission information from a separate palette line. Rays from wet concrete, panes and selected metals can hit a building outside the frame. After a demolition, the game sends only the changed tiles to the atlas.

A separate strip of the atlas holds **one vehicle** at full resolution. The [renderer](src/render.js) picks the vehicle the player is driving. When the player is on foot, the vehicle nearest to the camera in the XZ plane goes into the atlas. Other cars are visible in the scene but missing from reflections. The shader converts a ray to the vehicle's local coordinates and compares the hit distance with the distance to the buildings. Movement only requires a change of position and angle. Changing the vehicle or damaging its body requires an update of the atlas strip.

In the yard, puddles change the colour and roughness of the concrete. In rain, overlapping rings distort the reflection. The [precipitation emitters](src/weather.js) check for cover above the player and above the place where drops or flakes appear. On the sea, two layers of waves change the normals, and the position of the sun sets the streak of light.

![The forklift's cab reflected on a wet slab](../docs/breakwater/forklift.webp)

## Shoreline and distant coast

The western shore of the park has one shared outline. The function [`shore(z)`](src/geography.js) gives the X coordinate every 25 cm along the Z axis and rounds it to the width of a voxel, 12.5 cm. The map, the land boundary tests and the [beach generator](src/coast.js) all use it. The upper edge of the beach lies at road level. Below it, five steps 25 cm wide and 16 cm high go down to the sea. The visible edge of the land therefore matches the movement boundary.

In the east, the southern part of the [waterfront](src/waterfront.js) ends 205 m from the origin of the grid. The northern 48 m is taken up by the shipyard, which juts another 48 m into the bay and ends 240 m from the origin. The [road geometry](src/geography.js) sets the bend from the gate, the narrowing by the warehouse and two bends with a radius of 7.75 m beyond the clinic. The [road surface shader](src/shaders.js) recreates them from the same dimensions and adds wheel tracks, give way lines and yellow markings for the cargo areas.

The [surroundings generator](src/extension.js) extends the land by **20 m**. To the [north](src/north-extension.js) there are shops, a depot, a viaduct and a mill. To the [south](src/south-extension.js), streets run between workshops and housing. To the [west](src/west-extension.js), a trail leads to a forest, and a lighthouse stands on an island. To the [east](src/east-extension.js) you can see a container terminal, a ferry and fishing boats.

While the game loads, the generator writes cells with a side of 12.5 cm into temporary blocks. An overlap one cell wide makes it possible to remove inner walls and calculate corner shading at the joins. The game merges flat surfaces with the same material and lighting, then frees the temporary data. Each sector with a **16 × 16 m** base has one mesh regardless of the distance from the camera. It uses the same wall, glass and road surface materials as the city and casts shadows. It is not included in the collision grid, the fire simulation or the reflection atlas.

## Layers under the pavement

The [ground](src/earth.js) uses separate chunks measuring 32 × 32 × 64 voxels. The game creates them only when carving [caves](src/caves.js), [sewers](src/sewers.js) or your own excavation. Elsewhere, the material follows from depth and position. The [wall generator](src/subsoil-mesh.js) merges neighbouring surfaces with matching material and corner shading. When you edit at a cell boundary, the neighbouring chunks get a new mesh too.

The [road surface generator](src/undercroft.js) joins strips of ground and skips openings. The new street geometry and the excavation walls go into the same scene update. The sea mesh ends at the shore. This keeps the water from cutting through stairs or corridors below sea level.

## City map and characters

The [map under the Tab key](src/map.js) measures 1500 × 900 pixels. It shows the western hills, the city and the **North Shipyard** at the same scale. The [shape of the land](src/geography.js) gives the irregular shore in the west and the shipyard quay that juts out to the east.

The map shows the material and height of the highest surviving cell in each column. Opening it for the first time means reading the whole grid. After changes, the game rescans the areas of the edited chunks, sets shadows along the diagonals and keeps the terrain picture until the next update. In empty columns, the map recreates the course of the streets and tram tracks, which the road surface shader draws in the player's view.

Vehicles, places, switches and players form a separate layer above the map. The coordinates of map points are given in voxels, and the positions of players and cars in metres. The arrow colours of the other players match their [vests](src/crew.js). The game smooths the movement and view direction of remote characters between messages. The state of destruction follows from the order of events set by the host.

Below −1 m, the [map](src/map.js) shows the underground space. It reads clearances and depths from the current ground chunks. A record of the last revision makes it possible to refresh changed places regardless of the order in which meshes are sent to the graphics card.

## The picture in motion

The [renderer analysis](https://juandiegomontoya.github.io/teardown_breakdown.html) discusses shifting image samples by fractions of a pixel. In Breakwater, view bobbing while walking has a separate [motion model](src/motion.js). The step frequency follows from the distance covered, and smooth noise varies each step slightly. When you walk sideways, the camera tilts. After a landing, it returns to balance like a damped spring. Impacts of large sections cause short shakes that depend on distance. You can turn them off together with the bobbing in **Settings → Camera motion**.

## Demolition and animation

The [ten models](src/tools.js) are made of simple shapes. On the hammer you can see the worn ends of the head, the socket and the grain of the handle. The shader uses the tool's local coordinates, so the pattern follows the swing. The saw blade turns independently of the body. The blowtorch and the extinguisher have moving levers. The crusher closes its jaws, and the borer's head turns around the drilling axis. The [tool effects](src/field-visuals.js) connect the muzzles of the gravity grip and the laser with the target. For other players, the position of the muzzle comes from the character animation.

A [Teardown recording](https://www.youtube.com/watch?v=guIN0bSt0uo&t=812s) shows the resting position of the hammer head and its movement towards the centre of the frame. In Breakwater, the original hammer animation lasts 600 ms. The [game controller](src/game.js) checks for a hit after 38% of the cycle, which is after 228 ms, to the nearest simulation step. At the same moment the head crosses the line of aim. After a miss it keeps its speed, and after a hit it rebounds harder from concrete than from glass. The material also affects the [sound of the impact](src/sound.js) and the strength of the camera jolt. In network play, you see the rebound immediately. The host decides on changes to the wall.

[Detached sections](PHYSICS.md) fall, rotate and return to the editable grid once they settle. [Cables](src/cables.js) are chains of points joined by segments of a set length. Destroying a mounting releases the matching end. Cables do not hold up the structure.

![An opening in the hall wall and fragments at the moment of impact](../docs/breakwater/demolition.webp)

## Fire and smoke

![The timber yard on Copper Mole burning down](../docs/breakwater/copper-mole-fire.webp)

The [burning simulation](src/fire.js) works on bricks with a side of half a metre. One record burns what used to be 64 separate flames, and up to **2,600** bricks can burn at once. Heat climbs, creeps sideways and radiates over small gaps. A brick first scorches, then glows, is eaten through and finally falls apart. Thick timber leaves char that holds much less weight, so a burnt floor gives way under its load. A section that breaks off takes its flames along and can set the ground around it on fire.

What burns depends on the material and not on the colour. Boards, beams, bark and leaves are fuel. Steel, sheet metal, concrete, brick and glass are not, and neither is the paint on them. The extinguisher cools bricks and keeps them damp for a while.

The [flames](src/flames.js) come from a baked sheet with 64 frames. It stores how hot the gas is and no colour. A shader turns heat into the glow of soot, from white through orange to red, so a dying fire changes colour as it cools. Neighbouring bricks share one flame, and distant ones share a larger one. The card starts behind the burning surface and fades into it, which gives the flame no visible lower edge. Under a ledge it moves out in front, as a real flame would. Both sheets are made by [a script](tools/bake_fx.py) and belong to the game.

Soot, sparks and dust are particles on the GPU. They receive light and fade softly where they meet a wall. A house on fire feeds up to four tall columns instead of hundreds of small clouds. Around the nearest large fire, a 24 × 34 × 24 density field carries smoke upwards and sideways, and a scrolling noise tile adds the curls. The haze over the city is an [atmosphere](src/render.js) of the engine with a fixed budget. **Fire & smoke** sets how many flames are drawn at once: 20, 44 or 88. It does not change how fire spreads.

The blue [jet of the torch](src/torch.js) starts at the end of the moving nozzle and shortens at an obstacle. The [contact point](src/contact.js) has a local light, sparks and a fading mark on the material.

When there is a lot of damage, the game combines successive changes in the same chunk. The camera's surroundings and the chunks that have waited longest take priority. Up to three [worker threads](src/mesh-worker.js) build the geometry from a [copy of their surroundings](src/mesh-dispatch.js). In a browser without worker support, the main thread takes over. While a whole street burns, the view of distant buildings may update late.

[Juan Diego Montoya's analysis](https://juandiegomontoya.github.io/teardown_breakdown.html) shows the geometry and shading of smoke and the local lighting of a fire. It does not contain a full flame shader or an algorithm for the spread of fire. A [recording of a fire in the reference game](https://www.youtube.com/watch?v=CsdIRHpfowk&t=48s) helped in choosing the contrast of flames and smoke.

| Burning awning of the hotel | Inside Hall 07 |
| --- | --- |
| ![Flames along the awning above the hotel entrance](../docs/breakwater/fire.webp) | ![The hall lights, the boat and smoke seen from inside](../docs/breakwater/hall-interior.webp) |

## Limits of the simplifications

The main picture is made of triangles. Custom ray tracing is used for selected reflections and visibility tests. The game leaves out full deferred rendering of voxels and the separate spatio-temporal filters for each kind of lighting described in the analysis. Reflected light is a local approximation. Thin elements may disappear in a reflection, and flying debris goes into the atlas only after it settles. One density field covers the area of the nearest large fire. Distant fires share larger flames and tall columns of smoke.
