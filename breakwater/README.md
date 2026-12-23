# Breakwater

![Breakwater · a crane splits a cargo ship at the North Shipyard](public/cover.webp)

In the Mill District, you start in **Hotel Square**. To the west, a dirt road winds through the hills of the park. To the east, past the **Fish Market**, the PORT gate leads to the [North Shipyard](#north-shipyard).

The park, city and shipyard form the **Mill District**. The second map, [**Copper Mole**](#copper-mole), is a small island packed with things to bring down. Pick a map in the menu, choose **Free demolition** and play at your own pace, alone or with a crew of up to four people in a Stellarr voice channel.

[All activities](../README.md) · [Changelog](CHANGELOG.md) · [Rendering](RENDERING.md) · [Building physics](PHYSICS.md) · [Licences](public/licenses/)

**[Play the public solo demo](https://breakwater-zorza-solo.vercel.app/)**

## Getting started

You need Node.js 26, pnpm 12 and a browser with WebGPU or WebGL 2. In the `breakwater` directory, run

```sh
pnpm install --frozen-lockfile
pnpm run dev
```

Open the [game on localhost](http://localhost:5189/). The game interface is in English. The menu footer shows which graphics API the engine is using. You can also force [WebGL 2](http://localhost:5189/?backend=webgl2) or [WebGPU](http://localhost:5189/?backend=webgpu). If the frame rate drops, turn on **Settings → Dynamic resolution** or try **Graphics preset → Medium**.

| How you run it | Number of players |
| --- | --- |
| Vite or a personal Stellarr activity | 1 person |
| Stellarr voice channel | 1 to 4 people in a shared world |

### Playing with a crew

Start the activity in a voice channel. The **Free demolition** button becomes available once you have a seat and the city has synchronised. If the crew is full, the game waits for a seat to open. Hold **Tab** to see the vehicles and the positions of the other players. The arrow colours match the vests and the markers in the crew list.

Everyone sees the effects of tools, fires, devices and vehicles. Pausing only stops your own controls. Other players can keep demolishing the city while you look through the settings. Only the host (**Host**) can choose **Restart**, which rebuilds the world for the whole crew, or another map in the menu. The game then reloads for everyone and opens the new map.

To try several players locally, run `pnpm run sdk:dev` in the game directory. The command builds the app and starts the voice channel simulator from the `@stellarr/sdk` package. Add a second player in the simulator and join the game in both windows.

## Graphics settings

Open **Settings** from the main menu or after pausing the game. Hold **H** or the **Hold to preview** button to judge your changes without the menu covering the picture. The readout next to the renderer name shows frames per second and frame time. Turn on **FPS counter** to see it during play as well.

![Graphics settings panel in version 0.1.1](../docs/breakwater/settings.webp)

| Section | What you can change |
| --- | --- |
| Display | Choose **Low**, **Medium** or **High**. If you change the quality by hand, you will see **Custom**. You can set a fixed resolution scale from 50 to 100% or turn on automatic adjustment between 75 and 100%. Sharpening is available when the image is scaled. |
| World detail | Change the weather, sun and flashlight shadows, reflections in glass and puddles, water, fire and smoke quality, and the number of visible particles. These options do not affect the outcome of a demolition. |
| Image | Choose ACES, AgX or Neutral, and adjust the exposure and its automatic control. You can toggle ambient occlusion, bloom, depth of field, film grain and vignette. |
| Camera & sound | Set the field of view, mouse sensitivity, camera motion and sound. |

TAA, depth of field, automatic exposure and bloom are available only if your device supports them. **Reset graphics** restores the default quality, weather and field of view. It keeps your mouse sensitivity, camera motion and sound.

## Mill District

Walk up to the yellow panel in front of you. When you see **Retract winter garden supports**, press **E** and look at the winter garden under the hotel sign. The second panel, on the right side of the square, controls the water tower (**Retract water tower supports**). Hold **Tab** to find both devices.

First you will hear the structure crack, then the boom of the impact. Watch the falling sections collide, rotate and break through lower floors. If you want to watch the collapse without camera shake, turn off **Settings → Camera motion**.

The main counter shows the voxels you removed directly. In larger collapses, **voxels displaced** counts the voxels in detached sections and in breaches made by falling debris. To restore the buildings, put out the fires and return the vehicles to their places, press **Esc** and choose **Restart**.

### Doors and gates

Walk up to a door from either side and press **E**. In the hotel, the glass panels slide apart, while the room doors swing on hinges. Step away from the threshold and press **E** again to close them. You can still open a door after breaking its glass. The hole stays in the panel.

The city has 131 moving doors and gates. Each of the three fire station gates works separately. Open one on foot before you drive in. If there is also a switch by the entrance, aim at the switch or at the door itself and check the prompt next to the crosshair.

| Hotel entrance | Fire station gates |
| --- | --- |
| ![Glass doors to the lobby](../docs/breakwater/doors.webp) | ![Three red gates with bay numbers](../docs/breakwater/fire-station-gates.webp) |

### Townhouses and hotel

| Townhouses by the tram tracks | Hotel lobby |
| --- | --- |
| ![A café, a bakery and a record shop](../docs/breakwater/townhouses.webp) | ![Stairs, keys and the reception desk](../docs/breakwater/reception.webp) |

The hotel stairs take you to the roof, and the shops on the ground floor lead up to flats. Press **E** to turn off the hotel lights, brew coffee under the CAFE sign and start the record player in the VINYL shop. Yellow diamonds on the map mark devices. When a switch is destroyed, its marker disappears too.

In the hotel reading room, walk up to the piano and press **E**. Knock out a few keys and play it again. You will hear gaps in the melody where the notes are missing. Upstairs, look into the six guest rooms. In one of them, a painter has left an unfinished picture of the water tower on an easel.

| Balconies facing the square | The painter's room |
| --- | --- |
| ![Awnings and flower boxes on the hotel façade](../docs/breakwater/hotel.webp) | ![A painting of the tower and paint cans by the window](../docs/breakwater/painter-room.webp) |

| City map | Market Square |
| --- | --- |
| ![Map with vehicle and device markers](../docs/breakwater/city-map.webp) | ![Tables, lamps and the row of houses by the market square](../docs/breakwater/market-square.webp) |
| **Church nave** | **Dry dock** |
| ![Organ and stained glass](../docs/breakwater/organ.webp) | ![A trawler on supports by the assembly hall](../docs/breakwater/docks.webp) |

| Name on the map | What you can do |
| --- | --- |
| Power Plant | Walk between the turbines, turn off the lights at the panel by the entrance and take the stairs to the two galleries. |
| Cinema | Look behind the popcorn counter. From the lobby, climb the stairs to the projection booth, where you can turn off the projector. |
| Market Hall and Fountain Square | Walk between the stalls to the stairs up to the mezzanine café. Across the street you will find a fountain with a sail. |
| PHONE | In the booths by Hotel Square, Arena 94 and Clinic, press **E** to call the next booth. If someone has damaged the button in the other booth, you will hear a busy signal. |
| Station and Tram | Step into the parked tram and ring the bell at the driver's position. |
| Park and Auto Shop | Look around the kiosk and the pavilion in the park. In the workshop, release the hoist to drop the hanging engine. |
| [Church and Market Square](src/oldtown.js) | Walk down the main nave of the church and press **E** at the organ keyboard. Across the street you will find a market square with a bakery and tables under parasols. |
| Windmill and Conservatory | Climb two flights of stairs to the floor with the windmill's gears. You can walk right through each of the conservatory's three aisles. |
| [Dock 5 and Fish Market](src/shipyard.js) | Look at the boat's ribs in the assembly hall. Across the street you will find a trawler on supports (**Trawler**) and the yellow crane panel (**Crane**), which releases the container. |
| [Arena 94 and Fire Station](src/campus.js) | You can see the scoreboard from the stand. Walk up to it from the street and use the yellow panel to release both supports. In the fire station, look into the garage and the crew's bedroom upstairs. |
| Supply Yard and Clinic | Walk from the checkouts between the shelves to the loading yard. In the clinic, stairs connect three floors. |

### Trees and gardens

On the western edge of the map, look for the **Hilltop Shelter** and the pine-covered **Pine Ridge**. Leave the dirt road and walk between the hills to the seashore. On the map you will find **Birch Bay** and the **Dunes**. In the park by the water tower, spruces, lindens and maples grow among the benches. Cherry trees blossom by the clinic, and clumps of grass, ferns and daisies grow between the pines and birches on the waterfront. In the conservatory, walk along the beds of strelitzias and prickly pears.

![Hills in the park on the western edge of the district](../docs/breakwater/hills.webp)

| Park by the water tower | Cherry trees in front of the clinic |
| --- | --- |
| ![Spruces and maples by the benches](../docs/breakwater/park.webp) | ![Pink cherry crowns above the pavement](../docs/breakwater/cherry-trees.webp) |
| **Spruces on the waterfront** | **Conservatory** |
| ![Spruces by the water and flowers under the branches](../docs/breakwater/spruces.webp) | ![Strelitzias under the glass roof](../docs/breakwater/conservatory.webp) |

To [fell a tree](PHYSICS.md#trees), hit the trunk with the hammer below the lowest branches. Once you cut through the whole cross-section, the crown pulls the trunk down with it. You can keep breaking up the fallen wood and branches.

### Mine and sewers

Select the **Jackhammer** with **3**. Look down and hold the left mouse button to break through the pavement. Under the paving you will find gravel, clay, stone and shale. The lowest layer of rock, **Bedrock**, stops the tool at a depth of 7.875 m. **R** takes you from underground to the surface near Hotel Square and keeps every change to the world.

| Hole in the road | View from the bottom of the shaft |
| --- | --- |
| ![Excavation next to a parked car](../docs/breakwater/excavation.webp) | ![Light falling into the shaft through the hole in the road](../docs/breakwater/shaft.webp) |

1. By the stop east of the hotel, find the **Sewer Steps** with the DOWN sign. Go 4.5 m below the street and walk to the first chamber.
2. Turn west at the **GROTTO** sign. In the **Crystal Grotto**, walk past the blue crystals and the mine tracks to the **Mine Entrance** by the dirt road.
3. To the east, the sewer leads to the **East Drain** exit by the harbour. At **Central Junction** you can also turn towards one of the two pump rooms.

| Entrance on the hillside | Crystal grotto |
| --- | --- |
| ![Wooden portal at the mine entrance](../docs/breakwater/mine.webp) | ![Stone vault and glowing crystals](../docs/breakwater/crystals.webp) |
| Sewer under the city | Underground map |
| ![Main sewer with arches and a pipeline](../docs/breakwater/sewers.webp) | ![Route from the mine to the pump rooms and exits](../docs/breakwater/underground-map.webp) |

Below a depth of 1 m, **Tab** shows the underground map. Turquoise marks corridors, amber marks openings to the surface and grey-blue marks places with a low ceiling. The map also includes your own excavations.

### Vehicles

You can drive **13 vehicles**. Choose from four hatchbacks (**Hatchback**), four pickups (**Pickup**), three vans (**Van**) and two forklifts (**Forklift**). One forklift is in the city, the other in the shipyard. Walk up to an empty cab, press **E** and leave yourself room to get out. Each vehicle has one player seat. The tram and the car on the lift are part of the buildings.

Among the cars you will find a taxi, a hatchback with a roof rack and pickups carrying loads. You can also destroy the shelves in the vans and the crates and planks in the pickup beds.

While you drive, the mouse turns the camera around the vehicle. After a moment it returns to its place behind the moving car. The lights fade when you smash the headlights. A damaged engine starts to smoke.

The hatchback is the fastest, and the forklift steers differently from the cars. Collisions with buildings and other cars, falling debris and tools can all damage a vehicle. With a damaged wheel, it loses power and may pull to one side. Two damaged wheels, or severe damage to the chassis or engine, stop the vehicle. A restart restores the whole fleet.

| Pickup by the workshop | The same pickup with its front wrecked |
| --- | --- |
| ![A pickup and its reflection on the road](../docs/breakwater/pickup.webp) | ![The damaged engine smokes, and the reflection shows the missing bodywork](../docs/breakwater/wrecked-pickup.webp) |

[View while driving](../docs/breakwater/driving.webp) · [How buildings collapse, with pictures and tests](PHYSICS.md)

## North Shipyard

From **Hotel Square**, follow the tracks north. At the junction, turn east towards **Dock 5**. Past the **Fish Market**, the road narrows and leads through the **PORT** gate. You can cover the whole route on foot or by car. Hold **Tab** to check the way.

| Entrance from the market side | Hall 07 |
| --- | --- |
| ![The PORT gate at the entrance to North Shipyard](../docs/breakwater/port-gate.webp) | ![View of Hall 07 from the shipyard](../docs/breakwater/shipyard.webp) |

Past the gate, look into the **Warehouse** and walk under the crane. On the left pillar by the lifting gate of **Hall 07** you will find a green light switch. When you see **Turn off Hall 07 lights**, press **E** to turn off the lamps, then switch on your flashlight with **F**. By the boat, try breaking a way through the side wall. When the crosshair changes to a ring, the tool can reach the obstacle.

At the other end of the yard, enter the harbour master's office, **Dock Office**. Press **E** at the harbour horn panel (**Sound the harbor horn**) to give two long blasts. On the map, the two switches are marked **HALL LIGHTS** and **HARBOR HORN**.

## Ferry Landing

Past the PORT gate, turn right. The road narrows between the warehouse and the shipyard. It then runs along the water past the crane, the **Ferry Landing** and the fire station. Beyond the clinic, a bend brings you back to the city. Three streets connect to the coast road. On one of them, by the station, there is a flower cart under a striped awning.

Across the pedestrian crossing you will find the **TICKETS** office, a covered waiting area and benches. You can dismantle the shelter, lamps, railings and cargo equipment. The ferry **ISLE** waits on the water, out of the player's reach.

| Road along the waterfront | Ferry landing |
| --- | --- |
| ![View from above of the coast road and the ferry](../docs/breakwater/coast-road.webp) | ![The pier and the ferry ISLE](../docs/breakwater/ferry.webp) |

## Copper Mole

A walled island of **72 × 72 m**, about a tenth of the Mill District. A viaduct with a goods train cuts it in half, and everything stands close enough to fall on something else. The game remembers the map you chose last. You can also open it directly with [`?map=mole`](http://localhost:5189/?map=mole).

| Bridge Street and the viaduct | Map |
| --- | --- |
| ![A pickup by the lamp in front of the viaduct](../docs/breakwater/copper-mole.webp) | ![Streets, buildings and devices on the island](../docs/breakwater/copper-mole-map.webp) |
| **Car park** | **Steel frame and crane** |
| ![The open decks of the car park](../docs/breakwater/copper-mole-garage.webp) | ![The tower crane above the timber yard, with the lighthouse behind it](../docs/breakwater/copper-mole-crane.webp) |

| Name on the map | What you can do |
| --- | --- |
| Viaduct | Take the piers out one by one. The train comes down with the arches. |
| Car Park | Drive up the ramps to the top deck, or cut the columns and let the three decks fold. **DECK LIGHTS** turns off the lamps. |
| Bridge Street Flats and Anchor Pub | A brick front with timber partitions behind it. The piano in the pub plays for as long as it has keys. |
| Chimney and Boiler House | Cut a notch on the side where the chimney should fall. |
| Gasholder | The yellow panel releases the four shoes under the tank. |
| Timber Yard and Rope Loft | Both burn well. The steel around them does not. |
| Steel Frame and Crane | The panel **CRANE LOAD** drops girders and a concrete slab on the frame. |
| Lighthouse | Sound the harbour horn at its foot. |

Five vehicles are parked on the island: a forklift, two hatchbacks, a van and a pickup.

## Controls

| Action | Key or button |
| --- | --- |
| Move and sprint | W, A, S, D and Shift |
| Look around | Mouse or arrow keys |
| Jump and crouch | Space and C or Ctrl |
| Select a tool | 1–9, 0 or the mouse wheel |
| Use a tool | Left mouse button, hold for continuous work |
| Open and close doors or gates, operate devices, get in and out of vehicles | E |
| Drive | W and S to drive, A and D to steer, Shift to accelerate, Space to brake |
| Flashlight | F |
| Return from underground to the surface | R |
| Map | Hold Tab. The mouse wheel changes the zoom and the arrow keys move the map. |
| Sound | M |
| Pause | Esc or P |

If your browser blocks pointer capture, hold the right mouse button and drag to look around.

| Key | Tool in the game | Use |
| --- | --- | --- |
| 1 | Sledgehammer | Knock passages through light walls. |
| 2 | Circular saw | Removes a narrow strip of material. |
| 3 | Jackhammer | Breaks up concrete and lets you dig under the street. |
| 4 | Blowtorch | Ignites wood, leaves and painted boards. Metal and masonry do not burn. Hold it in one place for a moment to cut through sheet metal or bodywork. |
| 5 | Extinguisher | Puts out fire and briefly protects the spot from catching fire again. |
| 6 | Hydraulic crusher | Its jaws tear a wide section out of a wall. |
| 7 | Tunnel borer | Hold the button to bore a passage. The borer reaches up to 4 m into an obstacle. |
| 8 | Gravity grip | Grab debris or tear off a piece of wall, move it with the mouse and release the button. |
| 9 | Cutting laser | Drag the beam across a surface. The laser reaches up to 25 m and can ignite the edge of the cut. |
| 0 | Pulse charge | Click to attach a marker to a solid surface. You can place three. **G** triggers your pulses in the order you placed them. |

| Hammer strike on the hall gate | Blowtorch at the edge of a breach |
| --- | --- |
| ![Wood splinters and the hammer head at the moment of rebound](../docs/breakwater/sledgehammer.webp) | ![The torch's blue jet, sparks and fire on the planks](../docs/breakwater/blowtorch.webp) |

| Crusher at the gate | Pulse in the hall |
| --- | --- |
| ![The crusher's jaws after tearing out planks](../docs/breakwater/crusher.webp) | ![Pulse wave and debris in the hall](../docs/breakwater/pulse.webp) |

## Beyond the shoreline

A [20 m wide strip](RENDERING.md#shoreline-and-distant-coast) continues beyond the playable area. At the northern boundary, the tracks lead to a tram depot. To the south, workshops and townhouses stand across the street. To the west you can see islands with a lighthouse. To the east, a container terminal adjoins the shipyard. Objects in this strip are out of reach of players and tools.

| Island with the lighthouse | Terminal beyond the shipyard |
| --- | --- |
| ![The lighthouse and its steps seen from the sea](../docs/breakwater/lighthouse.webp) | ![A gantry crane above the terminal tracks](../docs/breakwater/container-terminal.webp) |

| Depot to the north | Buildings to the south |
| --- | --- |
| ![A tram by the depot](../docs/breakwater/depot.webp) | ![Workshops and townhouses along the street](../docs/breakwater/southern-edge.webp) |

## Scope of the simulation

The Mill District covers **240 × 144 m**. At its centre is a city measuring **144 × 144 m**. To the west it borders a hilly park with an irregular shoreline, and to the east a shipyard measuring **48 × 48 m** juts out. South of the shipyard, a 13 m wide waterfront runs along the city. The sea fills the rest. The grid reaches 20 m above street level and 8 m below it. A voxel has a side of 12.5 cm.

When you cut an opening or undermine a pillar, the game works out where the weight of the building goes now. A joint that carries too much breaks and passes its load on, so a collapse runs through a building until what is left can stand. The material, the size of the remaining joints and the weight above them all matter.

Up to **240 bodies** can move at once. Falling sections break up on impact, crush what they land on and leave a pile of chunks and rubble. You can walk on it, push it with a car and keep breaking it up. The smallest chips disappear. The [physics notes](PHYSICS.md) explain how the game divides structures and which simplifications it uses.

Graphics, weather, mouse and sound settings are saved locally if the browser allows it. In solo play, returning to the menu or reloading the page ends the game. In a voice session, returning to the menu leaves the shared city running.

### Synchronisation and session limits

The [manifest](public/stellarr.json) assigns four seats and names the host as the person who manages the session. The [game embedded in Stellarr](src/main.js) connects to the `/_stellarr/sdk/v1.js` module provided by the app. It uses the participant list, seats, clock, messages and room state. It also respects the activity volume and the size of the bottom panel. In an ordinary browser tab, it runs on its own.

The [host](src/coop.js) sets the order of commands and the simulation step in which they take effect. Every computer replays the same history. Character positions and view directions are sent separately. Joining later means replaying all earlier events, so synchronisation can take a while in a long session. If the connection to the host is lost, the game waits for the transmission to resume or for Stellarr to choose a successor.

About every 5 seconds, the host tries to save the [encoded log](src/codec.js) in the room state. In the `breakwater.v7` protocol, one event takes 18 bytes in binary form, and the record names the map. The coordinates of a tool ray's origin have a step of 1/384 m.

The log holds up to 10,500 events, as long as the save is smaller than 260,000 bytes and covers at most 256 different player IDs across its whole history. Beyond that limit, a running session still exchanges the full history in parts. If no current copy is left after a disconnection, the game may return to an earlier save. The city is not saved permanently between rooms.

### Engine and simulation

[Zorza.js 0.8.2](https://github.com/Arkazzae/zorza.js) handles rendering, particles and the game clock. [Zorza Physics](src/rigid.js) calculates the motion of loose pieces and their collisions with each other and with the city in a fixed step of 1/45 s. Breakwater works out the [loads in every building](src/structure.js), decides [what breaks on impact](src/world.js) and where the [cracks run](src/lattice.js).

The [rendering notes](RENDERING.md) explain how geometry changes affect the picture. [Juan Diego Montoya's renderer analysis](https://juandiegomontoya.github.io/teardown_breakdown.html) and the [official Teardown trailer](https://www.youtube.com/watch?v=ttwBelIlLv8) served as reference points for the effects. The street layout, buildings, models and sounds were made for Breakwater.

## Tests and release

| Command in the `breakwater` directory | Result |
| --- | --- |
| `pnpm run build:demo` | Solo version in `.cache/demo`. It also runs without an SDK connection when embedded in a frame. |
| `pnpm test` | Tests of the world, [structural fracture and collisions](PHYSICS.md#what-to-check-and-how), passages, fires, vehicles, the map and synchronisation |
| `pnpm run build` | Production build in `dist/` |
| `pnpm run preview` | Preview of the production build on [port 4189](http://localhost:4189/) |
| `pnpm run test:browser` | Test through the game interface in an installed Google Chrome, after building `dist/` |
| `BACKEND=webgl2 pnpm run test:browser` | The same scenario with WebGL 2 forced |
| `CHROME_ARGS=--use-angle=gl-egl BACKEND=webgl2 pnpm run test:browser` | WebGL 2 on the graphics card. Without it, headless Chrome on Linux may fall back to a software renderer that takes many seconds per frame. |
| `node tests/fire-load.mjs` | Comparison of smoothness before a fire, while fire spreads and buildings collapse, and after a restart |
| `pnpm run sdk:dev` | Builds the game and starts the local Stellarr simulator in voice mode |
| `pnpm run test:coop` | Builds the game and runs a two-player scenario in the Stellarr simulator and Chrome |
| `pnpm run sdk:validate` | Checks the manifest and the finished package in `dist/` with the Stellarr SDK tool |

The load test in Chrome places the camera above the same street and ignites exposed surfaces across a 120 m wide strip of the map. It prints the average frames per second, the 95th percentile frame time in milliseconds, the number of burning half-metre bricks, the number of loose pieces and the length of the picture update queue. By default it uses WebGPU and the High preset. For comparison you can run `PRESET=low node tests/fire-load.mjs` or `BACKEND=webgl2 node tests/fire-load.mjs`. The screenshot from the test is saved in `.cache/fire-load/`.

The browser test saves screenshots in `.cache/shots/`. Among other things, it checks the loading screen, the menu, the choice of map, settings after a refresh, map zoom, driving, getting out of a vehicle, pausing, the winter garden collapse and restarting. To run the full Stellarr package check, use `bash scripts/check-activity.sh breakwater` from the repository root after running `pnpm install --frozen-lockfile` there.
