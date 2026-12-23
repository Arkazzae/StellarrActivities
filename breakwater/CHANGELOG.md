# Changelog

## 0.3.0

### Buildings that really come down

- Buildings now carry their own weight, joint by joint. Take out enough supports and the load moves on, the next joints fail and the collapse runs through the whole building. Before, a cut building often just settled on its own rubble.
- Falling sections break up when they land, crush the floors below them and leave a pile of chunks and rubble. You can walk on it, push it with a car or keep breaking it up.
- Material matters. Steel and concrete can hang over a gap. Brick and stone crack open once the pier under them is gone.
- Up to 240 pieces can move at once instead of 64.

### New map: Copper Mole

- A small island, 72 × 72 m, packed with things to bring down: a viaduct with a train, a three-deck car park, a chimney, a gasholder, a steel frame with a tower crane, a timber yard, a pub, flats and a lighthouse.
- Choose the map in the menu. In a voice channel the host chooses, and the game reloads for the whole crew.

### Fire

- New flames, smoke, sparks and dust. Flames rise out of the burning surface, light up the smoke and change colour as the fire dies down.
- Only wood, leaves and painted boards burn. Metal, brick and concrete do not, even when they are painted in the same colour.
- Burnt timber turns to char and loses its strength, so floors give way. Burning sections take their flames along when they fall.

### Performance

- A collapsing building runs several times smoother than before.
- When half the map burns at the same time, the frame rate can be lower than in 0.2.1, because far more pieces break off and fall.

### Playing with a crew

- Everyone in the crew needs version 0.3.0. A demolition history saved in the room by an earlier version still loads, but buildings follow the new physics and can end up in different ruins.

## 0.2.1

- New cover and loading screen: a crane splits a cargo ship at the North Shipyard.

## 0.2.0

### New tools

- **6** selects the hydraulic crusher. Its jaws tear a wide section out of a wall.
- **7** selects the tunnel borer. Hold the button to bore a passage up to 4 m into an obstacle.
- **8** selects the gravity grip. Lift debris or pull a piece of wall free, move it with the mouse and release the button to drop it.
- **9** selects the cutting laser. It cuts from up to 25 m away and can ignite the edge of the cut.
- **0** selects the pulse charge. Attach up to three to solid surfaces, then press **G** to trigger them in the order you placed them.
- The mouse wheel goes through all ten tools. The crusher, borer, laser and pulse also damage vehicles.

### Fire

- Fire can spread across the whole district. The limit rises from 110 burning cells to 24,576.
- During a very large fire, the picture of distant buildings may update with a delay.
- **Fire & smoke** in **Settings** adjusts flame detail and smoke density. It does not change how fire spreads.

### Beyond the shoreline

- The streets and tracks no longer end at the edge of the map. Look for a tram depot to the north, workshops and townhouses to the south, a container terminal to the east and islands with a lighthouse to the west.
- This 20 m strip replaces the distant coast and the **Distant scenery** setting. Players and tools cannot reach it.

### Playing with a crew

- You can see the moving parts of other players' tools and the beams of their grips and lasers.
- Everyone in the crew needs version 0.2.0. It cannot share a session with 0.1.1. A demolition history saved in the room by an earlier version still loads.

## 0.1.1

### Demolition

- Larger sections of walls and floors keep their shape while they fall. When a slab catches on an edge, it can pivot on it. In a hard impact, the material, the support point and the shape of the cross-section affect how the crack runs.
- After a crack, both parts keep moving. Supported pieces settle where they hit, and you can keep breaking them up. Detached sections can fall onto the floors below.
- The collapse of the tower and the winter garden is improved. An element waiting to detach can start moving when another body hits it. The previous shape stays visible until the game has prepared the geometry of the fragments.

### Graphics settings

- In **Settings**, choose **Low**, **Medium** or **High**, or adjust the quality by hand. Hold **H** or **Hold to preview** to see the scene without the menu. The FPS counter also shows the frame time.
- Set a fixed resolution scale from 50 to 100% or turn on dynamic resolution. You can adjust sharpening, shadows, reflections, water, the distant coast and particles separately.
- Added settings for exposure, tone mapping, TAA, ambient occlusion, bloom, film grain and vignette. The available options depend on your device.
- Preferences are saved locally if the browser allows it. **Reset graphics** restores the default graphics, weather and field of view, and keeps your mouse sensitivity, camera motion and sound.

## 0.1.0

### Gameplay

- Choose **Free demolition** and take the Mill District apart solo or with a crew of up to four people in a Stellarr voice channel. New players join after replaying the history of the demolition. The host can rebuild the city for everyone with the **Restart** button.
- **E** opens and closes 131 doors and gates. Damage to the panels stays after they open, also when you play with a crew. Look into the new bedrooms above the shops and the upper containers by the work gallery.
- Select the jackhammer with **3** and dig down to the bedrock. Under the city you will find two pump rooms, a network of sewers and a mine with a crystal grotto. **Tab** shows the underground map, and **R** takes you to the surface.
- The menu, prompts, map names and signs in the game are in English.

### Demolition and physics

- Try five tools for free demolition. Building sections that lose their support fall, and you can keep breaking up the debris.
- The load capacity of a floor depends on the materials, the remaining supports and the weight of the higher storeys. Undermining a pillar or losing several neighbouring supports can cause a local collapse.
- Large slabs crack along irregular gaps. Window openings and steel reinforcement change the path of the cracks.
- Zorza Physics calculates the motion of falling sections and their collisions with each other 180 times a second. Bodies pass momentum to each other. A beam that hits a support with its edge can rotate and rebound.
- A heavy slab can break through a lower floor, and a tall wall can crack on impact. After a small fall, a shelf or a window frame can keep its shape.
- The material and speed of an impact affect dust, sound and camera shake. From a distance, you hear the boom with a delay.

### Mill District

- One map measuring 240 × 144 m contains the western park, the city and the North Shipyard. Follow the winding dirt road between the hills and go down to the seashore.
- From Hotel Square, drive east past the Fish Market. Beyond the PORT gate, look at the warehouse and the crane, turn off the lights in Hall 07 and sound the harbour horn in the Dock Office.
- From the PORT gate, turn onto the road to the Ferry Landing. Between the shipyard and the clinic you will pass a crane, a ticket office, a waterfront lamp and the ferry Tern.
- On the horizon you can see wooded islands, a lighthouse, a railway viaduct and a port across the water. This scenery beyond the edge of the map changes its level of detail with the distance from the camera. It does not take part in the physics simulation.
- Visit the power plant, the cinema, the market hall, the station and the workshop.
- In the old part of the city, play the organ in the church, look around the market square and the conservatory, or climb to the top of the windmill.
- In the docks, release a container from the crane and look at the trawler by the fish market. At the Arena 94 stadium, drop the scoreboard. Nearby you will find a fire station, a building supply yard and a clinic.
- Explore the hotel and the townhouses. Start the record player, brew coffee and use the yellow panels to set off the demolition of the winter garden and the water tower.
- In the hotel, look for the painter's room and a miniature railway. Play the piano in the reading room. Damaged keys stay silent.
- When its trunk is cut through, a tree falls together with its crown. Look into the conservatory too, onto the flower-filled balconies and under the cherry trees by the clinic.
- Turn off the lights in the turbine hall, switch off the projector, ring the tram bell or release the engine from the hoist.
- You can drive 13 vehicles. There are four hatchbacks, four pickups, three vans and two forklifts. Impacts, falling debris and tools damage vehicles. The state of the wheels, frame and engine affects driving. Wheels can cross narrow gaps, but at a deep excavation the vehicle stops at the edge.

### Picture, sound and controls

- See how the hammer rebounds from masonry, wood and glass. After a miss, the head keeps flying. The sound of the impact and the camera motion depend on the material.
- The blowtorch has a moving lever and a blue jet. Hold it in one place to cut through sheet metal or bodywork. On wood, flames travel along the planks and light the smoke from below.
- Phone booths connect three districts. Hold Tab and use the mouse wheel to zoom the map up to 4×. The map shows place names, switches, vehicles and player positions. In reflections you will see the vehicle you are driving, or the nearest one when you are on foot.
- In **Settings** you can change the weather, field of view, resolution and camera motion. The game runs on a computer with a keyboard and mouse, in a browser with WebGPU or WebGL 2.
- The game skips drawing covered parts of the terrain and buildings. After you break an opening in a wall, it checks visibility again.
