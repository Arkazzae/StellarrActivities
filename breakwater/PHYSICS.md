# How a building collapses in Breakwater

[Game and controls](README.md) · [Rendering](RENDERING.md) · [Structure tests](tests/structure.test.js) · [Collision tests](tests/rigid.test.js)

In the [game running locally](http://localhost:5189/), choose **Free demolition**. In **Hotel Square**, walk up to the yellow panel and press **E** when you see **Retract winter garden supports**. The windows of the winter garden make it easy to see each floor lose its support. The second panel, by the water tower, lets you watch a large body fall from a greater height. **Tab** shows both places. The rules below are the same on both maps.

![The hotel comes down behind a bank of dust and its sign lies in the street](../docs/breakwater/collapse.webp)

## From damage to debris

The yellow panel [starts a mechanism](src/fixtures.js) that removes a short segment of each of the four supports in turn. The current state of the building decides when a floor cracks and what falls first. Earlier damage can change how the demolition unfolds.

### What still holds up a floor

Every building is a graph. The [structure solver](src/structure.js) divides a connected solid into jagged [blocks](src/lattice.js) of about 1.5 m. Neighbouring blocks share a joint that knows how many voxel faces hold it together and what they are made of. While the map loads, the game works out how much weight each joint of the untouched buildings carries and grants it a reserve on top. That is why a wide hall entrance does not cause a collapse by itself.

Weight flows from block to block down to the quay. After every cut, burnt-through plank, undermined pillar, collision with a car or impact from debris, the solver finds the new flow. A joint can fail in three ways.

| Failure | What it means in the game |
| --- | --- |
| Compression | Too much weight stands on what is left of a wall or a pillar. |
| Shear and tension | A floor hangs on a joint that is too small to hold it. |
| Bending | A beam or a slab sticks out too far. Steel and reinforced concrete resist this well. Brick and stone hardly do, so masonry above a missing pier cracks open. |

The most overloaded joints break first. The load moves on to the ones beside them, and the next wave follows 15 times a second. This gives a collapse a visible front that runs through the building. Blocks with no path to the ground fall. Taking a heavy load off a floor before undercutting its wall can save it, and rubble on a floor weighs on it for as long as it lies there. [Charred timber](src/fire.js) loses most of its strength.

### How bodies detach

Falling blocks stay joined. A gable can come down in one piece and break only when it lands. The borders between the blocks wander by a few voxels, so the edges are ragged and do not follow a grid. They follow from the cell coordinates alone, which makes the cracks identical for every player in a room.

Up to **240 bodies** can move at once. If there are more, the smallest pieces at rest become loose rubble.

### Motion and collisions

The [game clock](src/game.js) runs at **90 Hz**. Bodies and stresses advance on every second tick, at **45 Hz**. The unused fraction of time carries over to the next update. In free fall, wood, concrete and steel accelerate at the same rate.

[Zorza Physics](src/rigid.js) handles all contacts between pieces, the standing city, vehicles and piles. The shapes of the city are built only around moving pieces. An opening in a falling frame stays open, so another fragment can fly through it. A piece that lies still for a moment comes to rest and hands its weight to whatever is under it. If its support disappears, everything that leaned on it starts to move again.

### When a falling section cracks

A hard landing works on a piece from the inside. The [game](src/world.js) spreads the contact force over the blocks of the piece, and the joints on the way have to pass it on.

- Blocks that take more than they can bear are ground up on the spot. The rest of the building comes down on the next row with most of its speed, so a tower collapses floor by floor instead of coming to rest on its own rubble.
- Overloaded joints crack. Lumps of several blocks hold together along the sound joints, so a wall breaks into chunks and not into single bricks.
- The floor below takes the same blow. If its joints fail, it joins the fall.

Material counts here too. Masonry breaks from a height that steel survives.

### What remains after the fall

Crushed material pours down as [single cells](src/rubble.js) that roll to a lower neighbour and form a pile. Rubble loads the floor below it but never holds a building up. Larger pieces stay loose and come to rest at the angle at which they landed. You can walk on them, push them with a car, pull them with the gravity grip or break them up with any tool. Lamps and signs go dark.

### Dust, sound and camera

The [game](src/game.js) signals cracking on contact and the final settling of fragments separately. The strength of the effects depends on the number of cells, the material and the square of the impact speed. [Dust](src/dust.js) from brick has a rusty tint, concrete gives pale dust, and glass and metal raise less of it. Some emitters stay available for the moment of landing. Walls limit the sideways motion of the clouds, underground as well.

The [sound of cracking and the boom of a landing](src/sound.js) have separate limits. The direction of the source affects the position of the sound in stereo, and the distance affects its delay, volume and the clarity of high tones. [Camera shake](src/motion.js) weakens with distance. When many sections fall at once, another impact strengthens the shake only if it is stronger than the one in progress. You can turn it off in **Settings → Camera motion**.

![The water tower tank after losing its support](../docs/breakwater/water-tower.webp)

## Doors and gates

A panel of the [moving doors](src/doors.js) occupies cells in the same grid as the walls. As it moves, both the shape of the passage and the place a tool hits change. Damage belongs to the planks, panes and segments of the gate. In tight passages, the panel slides into the wall.

In solo play, a panel moves back if a player blocks it. In a Stellarr session, every computer replays the motion in the same simulation step and moves its own character to a free spot. Vehicles and debris can stop a gate in both modes. The [door tests](tests/doors.test.js) check every passage from both sides, and the [synchronisation test](tests/coop.test.js) replays a broken pane and the door's motion after another person joins.

## Excavations and support

Street level is at 0 m. The [ground](src/earth.js) has 64 layers, each 12.5 cm thick. The lowest layer and the outer edge by the water stay fixed. The same tool ray reaches a wall on the surface, the ground and the inside of a tunnel. Only removing the layer that touches the base of a pillar takes away its support. Debris can settle at the bottom of an excavation.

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

The [Power Plant, Cinema and Market Hall](src/east.js) have different support layouts. In the power plant, galleries surround the open space above the turbines. In the cinema, the balcony takes up only part of the auditorium, and in the market hall the mezzanine runs along three walls. None of them needs a description for the simulation. The load model reads every building from its voxels.

In the [old town](src/oldtown.js), the bell tower and the church nave have separate supports. Staircases, organ pipes and the windmill's sails belong to the same grid as the walls.

With **E** you can release these fastenings. Each of the panels works once per game. After the connections are removed, the game checks whether another path of support remains. A free weight falls by the same rules as a section broken off a building.

| Place | What the button releases |
| --- | --- |
| [Auto Shop](src/south.js) | The hoist link above the engine |
| [Crane](src/shipyard.js) | A length of rope above the spreader beam with the container |
| [Arena 94](src/campus.js) | Sections of both posts under the scoreboard |
| [Copper Mole crane](src/mole.js) | The hook above a load of girders and a concrete slab |
| [Copper Mole gasholder](src/mole.js) | The four shoes under the tank |

## Vehicle damage

Each of the [13 vehicles](src/vehicles.js), including both forklifts, has its own grid that rotates with the body. The game converts the direction of a tool into the vehicle's local coordinates. After damage, it searches the remaining cells through shared faces. The largest connected part stays with the vehicle, and smaller ones turn into fragments. The game updates the collision outline and checks the state of the wheels, drive and structure.

| Event | Effect in the simulation |
| --- | --- |
| Hitting a building | At low speed the vehicle stops. A harder impact can break an opening in the wall and damage the vehicle. |
| Vehicles colliding | Both stop. The game uses the speeds of both machines to determine the damage where they touch. |
| Falling debris | Cars are solid to loose pieces. Mass and speed affect the extent of the damage. A moving car also pushes debris aside. |
| Unevenly damaged wheels | The vehicle may pull to one side. Severe wheel damage reduces the available power and can make driving impossible. |
| Destroyed drive or structure | The vehicle loses drive when the state of the model, engine or frame becomes critical. The game checks what share of the cells survives in each of these parts. |

The [driving model](src/lift.js) moves vehicles over a flat surface. Cars and forklifts differ in the position of the steering axle and in power. The game simplifies collisions and leaves out suspension, rollovers and sheet metal deformation. Damage means missing geometry.

## Shared simulation

In a voice session, the [host](src/coop.js) gives commands their order and step number. In the same step on every computer, the game processes commands, vehicle motion, devices, destruction and burning. Vehicle controls take six bits. Freeing the cab after a driver disconnects goes into the shared log, so that later replays of the history keep the same order.

The `breakwater.v7` protocol keeps **18 bytes per event** in its [binary form](src/codec.js). The coordinates of a tool ray's origin have a step of **1/384 m**, or 1/48 of a voxel's side. With a map 240 m wide, the X coordinate needs 17 bits. Its highest bit goes into a free place in the height field. The remaining 15 bits of the height field now store a signed number. Version 7 adds the name of the map to the record. The game also reads format 6, which belongs to the Mill District, format 5, which has the same coordinate system, and format 4, with non-negative height. When it reads older saves in formats 2 and 3, the game shifts positions 48 m east to match the position of the city relative to the park. A save holds what players did and not what fell, so an older one replays with the new physics and can leave different ruins.

Pedestrian movement and camera effects are local. In group play, the debris simulation does not use the local player's position when it settles pieces. After an impact, the game checks separately whether the character has to be freed from the debris. Network delays can lengthen the time between pressing a button and seeing the effect.

## What to check and how

In the game directory, run `pnpm test`. You can check the collapse mechanics alone with a shorter command.

```sh
node --test tests/load.test.js tests/fragmentation.test.js tests/rigid.test.js tests/structure.test.js tests/mole.test.js
```

| Suite | What it checks |
| --- | --- |
| [Load capacity](tests/load.test.js) | The same deck before and after a load is taken off, scattered and concentrated damage, undermining, the weight of rubble and the strength of char. |
| [Division into pieces](tests/fragmentation.test.js) | Blocks that cover a slab exactly and do not depend on where the analysis starts, lumps after a hard landing and tools on loose pieces. |
| [Collisions and rest](tests/rigid.test.js) | Momentum transfer in the air, flying through an opening, a slab turning over a post, masonry against steel, piles that come to rest and wake up, and equal results at different frame rates. |
| [Structures](tests/structure.test.js) | A building that survives a hole, one that comes down after losing a slice of its ground floor, two missing columns that take only their part of the front, and a restart. |

The [Copper Mole tests](tests/mole.test.js) also walk the streets of the small map, check that nothing on it floats and bring its buildings down. The [district tests](tests/district.test.js) check both panels and the restored grid after a restart. Separate trials cover [dust](tests/dust.test.js), [sound](tests/sound.test.js) and the [camera response](tests/motion.test.js).

## Limits of the model

The load model approximates the behaviour of buildings for the needs of the game. The relative masses, strengths and cracking thresholds are not meant for engineering calculations. Each block collides through its few largest boxes, so small protrusions can sometimes pass each other without touching.

A finished building starts out proven by the load it already carries. Pieces have no fatigue: a joint either holds or breaks. When there are more than **240 bodies**, the smallest ones at rest turn into loose rubble first, and only then the smallest ones in motion. The smallest chips have a separate pool and disappear over time. The player takes no damage.

The [land boundaries](src/geography.js) limit the movement of players and vehicles and the places where debris can settle. To the west, the boundary follows the irregular shoreline of the park. To the east, it takes in the protruding shipyard quay and the 13-metre strip of land with the road to the landing. The [route test](tests/coast.test.js) checks the outline of a car on the bends, at the entrances and in the open cargo area. Rays can cross the space above the water.

The [extra 20 m of surroundings](RENDERING.md#shoreline-and-distant-coast) has separate geometry. It has no collisions, supports or fuel for fire. The grip and pulses only work in the simulated world.

## Gravity grip and pulses

The [gravity grip](src/field-tools.js) can tear a piece out of a wall or take hold of a free body of up to 1,500 voxels. The game changes its velocity towards a point in front of the player and damps its rotation. Zorza still calculates collisions. Releasing the button, getting into a vehicle or an interrupted command stream lets go of the hold.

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
