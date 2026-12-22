# How a building collapses in Breakwater

[Game and controls](README.md) · [Rendering](RENDERING.md) · [Structure tests](tests/structure.test.js) · [Collision tests](tests/rigid.test.js)

In the [game running locally](http://localhost:5189/), choose **Free demolition**. In **Hotel Square**, walk up to the yellow panel and press **E** when you see **Retract winter garden supports**. The windows of the winter garden make it easy to see each floor lose its support. The second panel, by the water tower, lets you watch a large body fall from a greater height. **Tab** shows both places.

![A section of the winter garden broken off above the square](../docs/breakwater/collapse.webp)

## From damage to debris

The yellow panel [starts a mechanism](src/fixtures.js) that removes a short segment of each of the four supports in turn. The current state of the building decides when a floor cracks and what falls first. Earlier damage can change how the demolition unfolds.

### What still holds up a floor

The [simulation](src/world.js) checks the neighbours of removed cells. It looks for a path to the ground through shared voxel faces. Touching at a corner is not enough. Large searches are spread over successive steps. The same test runs after a tool cut, a burnt-through plank, an undermined pillar, a collision with a car and an impact from debris.

A floor can crack while it is still connected to the rest of the building. The [load model](src/structure.js) remembers the original distance to the vertical supports on each of the marked storeys. This way a wide hall entrance does not cause a collapse by itself. Glass, lamps and foliage do not count as supports.

As supports disappear, the game assesses floor sections measuring **2 × 2 m**. It checks how much the span has grown, how concentrated the damage is, and the material of the floor and the remaining supports. It also adds up the [relative masses](src/materials.js) of voxels from the floor level to the roof, with a small margin at the sides. That is why taking off a heavy load before undercutting a wall can save the same wooden floor. Among sections at the same stage of failure, the most overloaded ones go first. A crack can travel up through several storeys and pass by the neighbouring part of the building.

### How bodies detach

When it loses its last connection to the ground, a section of the building can fall in one piece. In larger collapses, the [division algorithm](src/fracture.js) matches the number of pieces to the volume and shape of the detached part. A tall wall usually keeps larger bodies than a thin slab with the same number of voxels.

The game picks points inside the material that are far apart from each other. From each one, a region of connected voxels grows until it meets its neighbours. Growth is fast along a steel rib and slows at the boundary between materials, while an opening in the wall forces it to go around. In a thin slab, the cracks run through the full thickness. A small detail may stay with the piece it shares the most faces with. The uneven edges come from the cell coordinates, so dividing the same slab again gives the same cracks without changing the state of the game's random generator.

**64 bodies** can move at once. The remaining parts wait in the visible, editable grid. The game usually releases the lower pieces of a division first. If a falling slab touches a part waiting in the queue, the game tries to release it straight away. When the simulation has room, both can fall together.

### Motion and collisions

The [game clock](src/game.js) runs at **90 Hz** and body physics at **180 Hz**. The unused fraction of time carries over to the next update. In free fall, wood, concrete and steel accelerate at the same rate. The distribution of mass affects collisions and rotation. A beam with its heavier end past the support starts to tip towards that end.

| Type of contact | How the game resolves it |
| --- | --- |
| Two moving bodies | [Zorza Physics](src/rigid.js) calculates their motion, rotation, friction and momentum transfer. The game groups the voxels of each body into solid boxes and picks the heaviest ones for collision detection. Another fragment can fly through an opening in a falling frame. |
| A body and a building, the ground or settled debris | [Breakwater](src/world.js) checks the proposed position directly in the current grid. For small bodies it examines every cell. For large ones it picks the lowest voxel in each column plus samples from the rest of the body. If a wall only blocks sideways motion, a beam can slide down. |
| Impact on an edge | The game finds the centre and extent of the contact area. On a rebound, Zorza Physics applies the impulse at the contact point. If the centre of mass lies outside the support area, the weight of the body can keep rotating it around the edge even when the falling speed is already low. |

### When a falling section cracks

![The winter garden 2.8 s after using the panel in versions 0.1.0 and 0.1.1](../docs/breakwater/comparison-0.1.1.webp)

Both pictures show the same view 2.8 s after pressing **E**. In version 0.1.1, the broken-off part with the letters **TEL** is still rotating. Below it you can see a piece of the frame with an awning settling on the square.

A heavy slab can break through a lower floor. From the falling energy, the game subtracts the cost of breaking individual cells, which depends on their material. After an opening is made, it checks the floor's support again. If the slab keeps enough speed, it can break through the next storey.

The slab itself can [crack on impact](src/impact.js), or later under the weight of an end that overhangs its support. The game converts the contact point into the coordinates of the rotating body. From the distance to the centre of mass and the length of the body, it chooses the direction in which to look for a weak cross-section. The bending strength of the material counts here. A wall can crack along a row of windows, and a beam across an overhanging arm.

After the crack, both parts stay in motion. Each gets its own centre of mass and a velocity that accounts for the existing rotation. The part at the obstacle can rebound, while the free end rotates and keeps falling. The game gives the new bodies time to separate before the next crack.

### What remains after the fall

After a gentle landing, the game tries to settle the whole element along the grid axes. It checks the orientation of the body, the free space and the position of the centre of mass relative to the supports. This way a shelf or a window frame can keep all of its connections.

When a large body comes to rest at an angle or hits hard, the [settling algorithm](src/rubble.js) moves its voxels into the grid where it stopped. If two voxels land in the same cell after rotation, the game looks for a free place next to it. It then moves outwards from the support points through shared faces and settles the connected material. This lets the middle of a beam resting on both ends stay above empty space.

Larger parts that lost their connection to a support while settling can start moving again as separate bodies. Glass and the material at the lower edge of the impact crumble most easily. Loose debris scatters and slides off edges. Lamps and signs go dark. You can break both whole elements and settled debris again with a tool.

### Dust, sound and camera

The [game](src/game.js) signals cracking on contact and the final settling of fragments separately. The strength of the effects depends on the number of cells, the material and the square of the impact speed. [Dust](src/dust.js) from brick has a rusty tint, concrete gives pale dust, and glass and metal raise less of it. Some emitters stay available for the moment of landing. Walls limit the sideways motion of the clouds, underground as well.

The [sound of cracking and the boom of a landing](src/sound.js) have separate limits. The direction of the source affects the position of the sound in stereo, and the distance affects its delay, volume and the clarity of high tones. [Camera shake](src/motion.js) weakens with distance. When many sections fall at once, another impact strengthens the shake only if it is stronger than the one in progress. You can turn it off in **Settings → Camera motion**.

![The water tower tank after losing its support](../docs/breakwater/water-tower.webp)

## Doors and gates

The game records the span of the floors before it installs the [moving doors](src/doors.js). This way, opening a gate does not remove a floor's support. A door panel occupies cells in the same grid as the walls. As it moves, both the shape of the passage and the place a tool hits change. Damage belongs to the planks, panes and segments of the gate. In tight passages, the panel slides into the wall.

In solo play, a panel moves back if a player blocks it. In a Stellarr session, every computer replays the motion in the same simulation step and moves its own character to a free spot. Vehicles and debris can stop a gate in both modes. The [door tests](tests/doors.test.js) check every passage from both sides, and the [synchronisation test](tests/coop.test.js) replays a broken pane and the door's motion after another person joins.

## Excavations and support

Street level is at 0 m. The [ground](src/earth.js) has 64 layers, each 12.5 cm thick. The lowest layer and the outer edge by the water stay fixed. The same tool ray reaches a wall on the surface, the ground and the inside of a tunnel. Only removing the layer that touches the base of a pillar takes away its support. The game accounts for this both in the connection test and when assessing the load capacity of a floor. Debris can settle at the bottom of an excavation.

The position of the wheels determines whether a [vehicle](src/lift.js) can keep going. A wheel can pass over a gap if part of the tread still has support. A deep hole across the full width of the contact area stops the vehicle. Cars stay at street level. The game does not simulate them falling into a hole, shafts flooding or earth sliding. Vaults carved into the ground keep their shape until a player removes them.

The [excavation test](tests/excavation.test.js) checks breaking through a street, the rock layer, loss of support under a pillar, debris motion, restoring the terrain and walking through the underground.

## Trees

[Trees](src/trees.js) in the western hills, the city and the shipyard follow the same rules. Once a trunk is cut through, the game checks whether the detached part contains wood and a crown. If it does, the game keeps it as one body even across the boundary of several map chunks. Single twigs and flowers fall off like other small elements.

The [rotation of a tree](src/topple.js) starts at the lower edge of the cut wood. A trunk rotating around the cut has its own motion model and does not take part in collisions between freely falling bodies. The direction depends on the position of the centre of mass and the side of the strike. Gravity speeds up the rotation, and the moment of inertia depends on the distribution of the wood and the much lighter foliage. In the collision model, the tips of the branches give way under the weight of the trunk. The fall stops when the wood or the middle of the crown meets an obstacle. The game then settles the material in the grid, where you can destroy it again.

| Spruce after a hammer strike | After the fall |
| --- | --- |
| ![The trunk rotates around the cut](../docs/breakwater/tree-cut.webp) | ![The spruce lies along the waterfront](../docs/breakwater/felled-spruce.webp) |

The [tree tests](tests/trees.test.js) cover all six species. They also check the angle at which a spruce falls in open space after an uneven cut above the lowest needles.

## Galleries, floors and hanging loads

The [Power Plant, Cinema and Market Hall](src/east.js) have different support layouts. In the power plant, galleries surround the open space above the turbines. In the cinema, the balcony takes up only part of the auditorium, and in the market hall the mezzanine runs along three walls. Each building has its own boundaries and a list of levels at which the game checks for changes in floor span.

In the [old town](src/oldtown.js), the bell tower and the church nave have separate supports. In the windmill, two wooden floors and the base of the roof are checked. Staircases, organ pipes and the windmill's sails belong to the same grid as the walls.

In the [North Shipyard](src/harbour.js), the game tracks the support of the roofs of three buildings (**Hall 07**, **Warehouse**, **Dock Office**) and of the crane platform. The origin of the shipyard's local coordinate system lies 192 m east of the western edge of the grid. To check damage, the game uses the same coordinate system as in the city.

With **E** you can release three kinds of fastening. Each of these panels works once per game. After the connections are removed, the game checks whether another path of support remains. A free weight falls by the same rules as a section broken off a building.

| Place | What the button releases |
| --- | --- |
| [Auto Shop](src/south.js) | The hoist link above the engine |
| [Crane](src/shipyard.js) | A length of rope above the spreader beam with the container |
| [Arena 94](src/campus.js) | Sections of both posts under the scoreboard |

## Vehicle damage

Each of the [13 vehicles](src/vehicles.js), including both forklifts, has its own grid that rotates with the body. The game converts the direction of a tool into the vehicle's local coordinates. After damage, it searches the remaining cells through shared faces. The largest connected part stays with the vehicle, and smaller ones turn into fragments. The game updates the collision outline and checks the state of the wheels, drive and structure.

| Event | Effect in the simulation |
| --- | --- |
| Hitting a building | At low speed the vehicle stops. A harder impact can break an opening in the wall and damage the vehicle. |
| Vehicles colliding | Both stop. The game uses the speeds of both machines to determine the damage where they touch. |
| Falling debris | The game checks contact between larger pieces and the car's voxels. Mass and speed affect the extent of the damage. The hit slows the debris down. |
| Unevenly damaged wheels | The vehicle may pull to one side. Severe wheel damage reduces the available power and can make driving impossible. |
| Destroyed drive or structure | The vehicle loses drive when the state of the model, engine or frame becomes critical. The game checks what share of the cells survives in each of these parts. |

The [driving model](src/lift.js) moves vehicles over a flat surface. Cars and forklifts differ in the position of the steering axle and in power. The game simplifies collisions and leaves out suspension, rollovers and sheet metal deformation. Damage means missing geometry.

## Shared simulation

In a voice session, the [host](src/coop.js) gives commands their order and step number. In the same step on every computer, the game processes commands, vehicle motion, devices, destruction and burning. Vehicle controls take six bits. Freeing the cab after a driver disconnects goes into the shared log, so that later replays of the history keep the same order.

The `breakwater.v6` protocol keeps **18 bytes per event** in its [binary form](src/codec.js). The coordinates of a tool ray's origin have a step of **1/384 m**, or 1/48 of a voxel's side. With a map 240 m wide, the X coordinate needs 17 bits. Its highest bit goes into a free place in the height field. The remaining 15 bits of the height field now store a signed number. The game also reads format 5, which has the same coordinate system, and format 4, with non-negative height. When it reads older saves in formats 2 and 3, the game shifts positions 48 m east to match the position of the city relative to the park.

Pedestrian movement and camera effects are local. In group play, the debris simulation does not use the local player's position when it settles pieces. After an impact, the game checks separately whether the character has to be freed from the debris. Network delays can lengthen the time between pressing a button and seeing the effect.

## What to check and how

In the game directory, run `pnpm test`. You can check the collapse mechanics alone with a shorter command.

```sh
node --test tests/load.test.js tests/fragmentation.test.js tests/rigid.test.js tests/structure.test.js
```

| Suite | What it checks |
| --- | --- |
| [Load capacity](tests/load.test.js) | The same floor before and after a load is taken off, the effect of materials, concentrated and scattered damage, the order of cracking and undermining the base. |
| [Division into pieces](tests/fragmentation.test.js) | Pieces staying connected, all voxels being preserved in a division, the effect of steel ribs and the repeatability of cracks. |
| [Collisions and settling](tests/rigid.test.js) | Momentum transfer in the air, flying through an opening, a gentle landing of a whole slab, rotation on a corner and the release of a queued part after contact with another body. Trials with brick and steel check how the material affects cracking. Repeating the fall of a brick slab at different frame rates checks that the results agree. |
| [Structures](tests/structure.test.js) | Loss of support in one wing of the hotel, breaking through a floor, the motion of both parts of a cracked wall before they settle separately, a sign going dark and a queue of more than 64 parts. The free fall test compares the distance and speed of bodies with different masses and materials. |

The [district tests](tests/district.test.js) also check both panels and the restored grid after a restart. Separate trials cover [dust](tests/dust.test.js), [sound](tests/sound.test.js) and the [camera response](tests/motion.test.js).

## Limits of the model

The load model approximates the behaviour of buildings for the needs of the game. The relative masses, strengths and cracking thresholds are not meant for engineering calculations. A limited number of boxes and contact samples makes large collapses possible to simulate, but small protrusions can sometimes pass each other without colliding.

The game limits the number of successive cracks in the same body. When all **64 places** are taken, a falling body does not split on impact, and pieces that break off while settling become loose debris. The smallest chips have a separate pool and disappear over time. The player takes no damage.

The [land boundaries](src/geography.js) limit the movement of players and vehicles and the places where debris can settle. To the west, the boundary follows the irregular shoreline of the park. To the east, it takes in the protruding shipyard quay and the 13-metre strip of land with the road to the landing. The [route test](tests/coast.test.js) checks the outline of a car on the bends, at the entrances and in the open cargo area. Rays can cross the space above the water.

The [extra 20 m of surroundings](RENDERING.md#shoreline-and-distant-coast) has separate geometry. It has no collisions, supports or fuel for fire. The grip and pulses only work in the simulated world.

## Gravity grip and pulses

The [gravity grip](src/field-tools.js) can tear a piece out of a wall or take hold of a free body of up to 1,350 voxels. The game changes its velocity towards a point in front of the player and damps its rotation. Zorza still calculates collisions. Releasing the button, getting into a vehicle or an interrupted command stream lets go of the hold.

Each of the four players can attach up to three markers. If the surface disappears before the trigger, the marker falls off too. After the trigger, the simulation processes the pulses one after another about 0.14 s apart. The host records the players' actions in the log. When another person joins the room, their game replays them with the same simulation step.

## Reference material

[Juan Diego Montoya's renderer analysis](https://juandiegomontoya.github.io/teardown_breakdown.html) describes how the picture is built. It does not contain a full model of building strength or a camera motion curve for walking. The default gravity comes from the [SetGravity documentation](https://teardowngame.com/modding/api.html#SetGravity). [Dennis Gustafsson's post](https://blog.voxagon.se/2020/11/18/teardown-quicksave.html) describes how voxel data is represented for physics. A [video with skyscrapers](https://www.youtube.com/watch?v=KvLGiK7ma6k&t=573s) shows large sections breaking up in a modified game. It was used to judge the look and pace.

| Project | Approach useful for comparison |
| --- | --- |
| [three-voxel-destruction](https://github.com/sbobyn/three-voxel-destruction) · [demo](https://three-voxel-destruction.vercel.app/) | A city scene with 94,000 voxels. Each voxel is a body in a GPU solver. The project matches the limit on loose elements to the device's performance. |
| [PhoxelVase](https://github.com/nickponline/PhoxelVase) | A building consists of bodies connected in a graph. Load calculations show which connections break. Rapier handles the motion of released elements. |
| [Tetrafract](https://github.com/sh1ftmaker/tetrafract) · [demo](https://sh1ftmaker.github.io/tetrafract/) | Tearing a tetrahedral mesh on the GPU, with separate effects for glass, wood, steel and stone. |
| [Voxel Demolition](https://github.com/JerzySukiennik/voxel-demolition) | A browser game with demolition maps and vehicles. It uses Three.js and Rapier in WebAssembly. |

In Breakwater, a voxel has a side of 12.5 cm. Moving larger sections as a whole keeps small details without simulating a separate body for every cube. These projects served as a comparison. The game's code and buildings were made separately, and the engine remains [Zorza.js](https://github.com/Arkazzae/zorza.js).
