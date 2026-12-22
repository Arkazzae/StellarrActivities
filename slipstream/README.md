# Slipstream · Orbital 07

Car football in the browser. The menu sits on the pitch, where you can look over your car and the ball. In a Stellarr voice channel you play in teams from 1v1 to 4v4. You can also take on Viper, beat your own shooting record or practise manoeuvres on an empty pitch.

[All activities](../README.md) · [Changelog](CHANGELOG.md) · [Licences](public/licenses/)

## Running the game

Development needs Node.js 26 and pnpm 12. In the `slipstream` folder run `pnpm install --frozen-lockfile` and `pnpm run dev`, then open [the game](http://localhost:5186). It uses Zorza.js 0.7.1 and picks WebGPU or WebGL 2 automatically. Add `?backend=webgpu` or `?backend=webgl2` to check either one. Choose **Play → Classic → Start match**. The clock starts when you first accelerate, steer, jump or boost. In solo play you attack the orange goal whatever the colour of your car.

`pnpm run portable` creates a self-contained `dist/Slipstream.html`. You can move it and open it directly, with no server or internet connection. `pnpm run build` creates the regular version to serve over HTTP.

## Stellarr

| Blue · host | Orange · second player |
| --- | --- |
| ![Pulsar accelerating towards the ball](../docs/slipstream/blue.webp) | ![Atlas attacking the blue goal](../docs/slipstream/orange.webp) |

In a voice channel choose **Play online**. The host sets the team size from 1v1 to 4v4, the match length (2, 3, 5 or 10 minutes) and, optionally, unlimited boost. You need at least two people. Once every driver has chosen **Ready up**, bots fill the teams to the chosen size. The label under the clock shows which team you are on. If the match is tied, the next goal wins.

After a goal, Space, A on Xbox, ✕ on PS4 or the **Skip** button ends the replay on your screen. When every driver has skipped, the game moves on straight away. A shared 3, 2, 1 countdown comes before the next kick-off. Replays and countdowns do not use up match time. You can also turn replays off in the settings.

Esc opens the menu without stopping an online match. If a driver leaves, the match ends. To hand your place to someone else, choose **Leave seat** in the lobby. If the host changes, start a new match. Everyone else in the channel can play solo. Your career profile, garage and settings are saved to your account. The Stellarr slider controls the whole mix. **Settings → Auto** follows the Stellarr language, or you can fix it to PL or EN. Outside Stellarr the default language is Polish.

- `pnpm run sdk:dev` starts the local simulator. Use **New player** in the Stellarr tools and open the lobby in each window.
- `pnpm run test:duel` checks two game sessions over the SDK, the return to the lobby, reading the profile after a reload and personal mode. `TEAMS=1 pnpm run test:duel` puts three players and a bot in a 2v2 match. `REPLAY=1 pnpm run test:duel` checks a goal, skipping the replay and the countdown for both players. These tests need Chrome.
- `pnpm run sdk:validate` checks the manifest and game files, and `pnpm run sdk:pack` creates a package in `.stellarr-release`.

In an online match the host simulates the physics 120 times a second. The client predicts movement between snapshots and accepts the host's result. Controls and snapshots use Stellarr messages with the `latest` option. Jump commands carry a counter and the direction of the manoeuvre. Short gaps in packet delivery pause the game, and a longer disconnection ends the match. The replay plays locally from a buffer of positions.

## Menu and garage

Use the mouse, touch, the arrow keys and Enter, or the D-pad or left stick and A / ✕ on a controller. Esc, or B / ○ on a controller, goes back one screen. To rotate the car, drag it or use Q and E, LB and RB, or L1 and R1. **Esc**, **Menu** on Xbox or **Options** on PS4 opens the match menu, which shows the current teams, score and clock. In solo play the simulation waits until you resume. In an online match the clock keeps running and your controls are released. You can change settings, language and the control layout without leaving the pitch. In training you also pick a drill here. Esc goes back to the list first, then to the game. **Main menu** ends the current game.

The **Garage** has three bodies. Pulsar has wide arches and a rear wing, Vector a low wedge nose, and Atlas roof lights and a spare wheel. All of them share the same collision dimensions and physics. You can choose from four liveries, ten colours and four effect sets. The boost preview shows the jets at the back of the car. The goal preview moves the camera to the goal and shows the chosen explosion.

**Career** counts goals, finished matches, wins and Striker records. Finishing a match or challenge earns 50 XP, each goal 15 XP and a win another 50 XP. You gain a level every 500 XP. Training and abandoned matches do not count. Everything in the garage is available from the start.

Outside Stellarr, your equipment, settings and statistics are saved in the browser under the `slipstream.profile.v1` key. The save is local to the address you play at. The offline file may use a separate save. If the browser blocks storage, progress lasts only for the open session. In **Settings** you can turn replays off, reduce menu motion or enable performance mode, which lowers the resolution and turns off dynamic shadows.

## Modes

| Mode | Rules |
|---|---|
| Classic | A 1v1–4v4 match lasting 2, 3, 5 or 10 minutes, with optional unlimited boost. If it is tied, the first goal in overtime ends the match. |
| Turbo | A 90-second match with unlimited boost for both sides and overtime if it is tied. |
| Golden Goal | A 1v1–4v4 match with no clock, played to the first goal. |
| Striker | You have a minute to score as many goals as you can. The pass changes every six seconds or after a goal. The bar under the clock shows how long you have to shoot. |
| Training | Choose free driving, dribbling, passing or a lob. You are alone on the pitch with full boost. |

In Classic, Turbo and Golden Goal you can set the team size and bot difficulty. On easy, Viper does not use boost. On hard, it reacts earlier to the path of the ball and reaches it faster.

## Controls

| Action | Keyboard and mouse | Xbox | PS4 |
|---|---|---|---|
| Accelerate, and brake or reverse | W / S or ↑ / ↓ | RT / LT | R2 / L2 |
| Steer | A / D or ← / → | Left stick | Left stick |
| Jump or skip the replay | Space or right mouse button | A | ✕ |
| Boost | B or left mouse button | B | ○ |
| Drift | Shift | X | □ |
| Pitch in the air | S raises the nose, W lowers it | Left stick | Left stick |
| Roll | Q / E | LB / RB | L1 / R1 |
| Switch camera | C | Y | △ |
| Look back | Hold R | Press the right stick | R3 |
| Reset the ball and car in training | T | View | Share |
| Dribbling / passing / lob | 1 / 2 / 3 | D-pad ← / ↑ / → | D-pad ← / ↑ / → |
| Pause and choose a mode | Esc or P | Menu | Options |

The game uses the browser's Gamepad API. After connecting a controller, press a button so the game can detect it. The **Controls** menu shows either button layout, even with no controller connected.

Hold jump to go higher. A second jump with a direction performs a flip. To fly, raise the nose and use boost. You can drive onto a wall without jumping. In Classic and Golden Goal you start with a third of a tank. Small pads add 12 units of boost and come back after 4 seconds. Large pads fill the tank and come back after 10 seconds. A short press fires the boost for at least 0.1 s, as long as there is enough fuel.

At about 79 km/h trails appear behind the car. Hitting an opponent with your front bumper at that speed takes their car out of the game for 3 seconds. It then returns to its own half with a third of a tank.

H opens the controls and M toggles sound. Touch devices get on-screen buttons.

## Sound

After your first interaction the menu plays **Euphoric Ascent** (3:21.56). The next track, **Where the Colors Change** (3:29.88), also plays on the results screen and carries on smoothly into the menu. **We Come Alive** (4:06.00) is third, and then the album starts again. **Music during matches** is off by default. Turn it on to hear the music quietly under the match sounds. All three tracks are Ogg Opus, 48 kHz stereo, VBR 96 kb/s, and take up 8.45 MB together.

**Settings** has separate volumes for master, engines, effects, crowd and music. Moving a slider plays a short sample. Muting with **M** keeps the mixer levels. Levels and mute are saved in your profile.

Click a body in the **Garage** to hear its engine. Pulsar has four cylinders, Vector six and Atlas eight. The revs respond to load, gear changes and wheels leaving the ground. The effect set changes the sound of the jets and the goal explosion. You can hear both in the preview.

In a match you hear the ball and Viper in stereo relative to the camera. After a hard hit close to the car, the engine drops out for a moment. A bounce off the turf is short, while hitting the post or crossbar rings with a metallic echo. The rolling sound stops when the ball leaves the grass. The crowd reacts to hard shots, play in front of goal and goals. In training the crowd is silent.

Two short falling notes mean you are out of boost. Separate signals mark the start of play, the last five seconds on the clock, overtime and the move to a replay. Replays play contacts back in slow motion.

Sound starts locally after your first key press, click or tap. The most common impacts (hard shots, soft touches, bounces off the turf and car collisions) play small samples bundled with the game, and Web Audio synthesises everything else. The game does not download sound from the network.

## Manoeuvres

Choose **Esc → Training**. The **1**, **2** and **3** shortcuts set the play up again and wait for your first move. In dribbling the ball rests above the bonnet. In passing it rolls towards the car, and in the lob it comes in on a high arc. **T** returns to the standard setup.

- **Turn and slide**. Hold Shift while turning. When you release the handbrake, the wheels gradually regain grip. In the air, Shift with A or D rolls the car around its long axis.
- **Flip**. After the first jump, release Space. Press it again with a direction. W with D gives a diagonal flip. Once the first jump is no longer being held up, you have 1.25 s for the second jump unless the car lands sooner. When the ball supports at least three wheels, you get the flip back. In a side flip, the extra speed depends on how fast you are moving along the car's long axis.
- **Half flip**. Reverse, jump, then make a second jump with S. Halfway through the flip, switch from S to W to stop the rotation. Use Q or E to turn the wheels down.
- **Wavedash**. While driving forward, tap jump and gently raise the nose with S. Just before touchdown press W and jump. When the wheels catch the surface, the car keeps the flip's horizontal impulse.
- **Aerial**. On setup 3, start with boost. Jump with S and release the direction before the second jump. Correct the angle with a short press of W. If you end up on the roof, a jump helps you get back on your wheels.

### Landing and recovery

After a flip the car keeps part of its rotation speed. After a brief pitch lock, holding W or S changes the angle in the air again. To land flat, release the direction or correct the rotation the other way.

Touching the turf with one side first does not restore the jump. When the car is tilted, its rotation, sideways speed and friction decide what happens next. Shift reduces sideways grip on landing. If the car stays on its side or roof, press Space to turn it back onto its wheels.

While sliding on the side or roof you can keep holding Shift and the accelerator. Short bounces off the surface do not switch on air control. Back on the wheels, the accelerator works at once, even if the car is still sliding sideways.

## Pitch and camera proportions

**Esc → Settings → Camera comfort** is on by default. During play it keeps a constant field of view, removes shake on contact and limits rotation when the ball passes over the roof. The **Turn speed** slider changes how fast the camera follows the ball, from 60 to 100% (85% by default). At a slower setting a ball passing quickly may leave the frame for a moment. Use C, Y or △ to switch to the view behind the car. Turning the option off brings back faster tracking with a dynamic field of view.

The full pitch is 116 × 146 units and the goal is 25.6 units wide. The car's collision body is 1.69 units long and 1.2 wide. The ball is 2.63 across. At the top speed of 32.775 units per second, driving from goal line to goal line takes 4.45 s. At kick-off the car is 54 units from the centre. Reaching the ball takes about 2.44 s when you hold only boost in a match, and 2.34 s when you also hold the accelerator.

For comparison, the [pitch dimensions and physics values from RLBot](https://wiki.rlbot.org/v4/botmaking/useful-game-values/) and the [dimensions of the Octane collision body](https://liquipedia.net/rocketleague/Cars/Octane) give about 86.8 car lengths between the goals. In Slipstream the ratio is 86.4. The size of the car on screen also depends on the field of view, the angle of the body and the aspect ratio of the screen.

## Physics in JavaScript

The simulation uses code ported to JavaScript from [RocketSim, version c2baacb](https://github.com/ZealanL/RocketSim/tree/c2baacb8f4b441dd8505e63c2aeb5a1679b60b02) by ZealanL. The equations come from `RLConst.h`, `Car.cpp`, `btVehicleRL.cpp`, `Arena.cpp`, `Ball.cpp` and `BoostPad.cpp`. The project's [MIT licence](public/licenses/RocketSim.txt) is also included in the offline version. The simulation runs in JavaScript with a step of 1/120 s. The game loads no WebAssembly, native libraries or collision files from another game.

The port covers the mechanics of a standard match with one ball. Slipstream keeps its own car and arena geometry, boost pad layout, controls, camera, training and match rules. A distance function to the surface determines contact with the pitch. On take-off and landing the simulation works out the reach, pressure and contact point of each wheel. Loaded wheels can still transfer drive at the start of a jump. When the car returns to its wheels, the springs stop the rotation, and only then does the ride height settle on the surface.

When the car falls nose first it may still roll onto its roof. The driver keeps control of the rotation during the bounce. Once the body stops rotating, holding the accelerator and Shift should not start the flip again. Getting back onto the wheels from the roof or side takes a jump, unless the car rolls over by itself.

## Comparison with RocketSim

With the server running, open the [3D comparison](http://localhost:5186/benchmarks/) (in Polish). `pnpm run compare` also creates a self-contained `dist/Porownanie.html`. If you want both offline versions in `dist`, run `pnpm run portable` first and then `pnpm run compare`. A regular build clears that folder.

In each of eight manoeuvres, the same control inputs go into three simulations. The two recorded runs are native RocketSim and Slipstream 7. The third is produced in the browser by the current driving and ball code. The view uses one car model and a shared camera. Space stops playback and the arrow keys move time by 1/120 s. Click the chart, or the maximum of a version, to set the comparison time.

The position chart shows the distance from the reference in 3D. It refers to the ball in the shot test and to the car in the others. The angle measures the full difference in body orientation. Speed is the absolute difference in the car's speed. The maxima for each whole test are below.

| Manoeuvre | Position in version 7 | Position now | Angle in version 7 | Angle now |
|---|---:|---:|---:|---:|
| Boosted start | 113.25 cm | < 0.01 cm | 13.27° | < 0.01° |
| Front flip | 2.23 cm | 0.02 cm | 2.71° | 0.05° |
| Side flip | 4.58 cm | 0.02 cm | 3.49° | 0.04° |
| Half flip | 30.01 cm | 0.43 cm | 6.72° | 0.36° |
| Nose landing | 35.29 cm | 0.28 cm | 41.03° | 0.73° |
| Drift | 13.29 cm | < 0.01 cm | 1.05° | < 0.01° |
| Driving onto a wall | 288.48 cm | 14.17 cm | 22.95° | 4.11° |
| Shot | 42.49 cm | < 0.01 cm | 0.46° | 0.81° |

The reference was made in C++ at 120 Hz, with body dimensions of 1.69 × 1.20 × 0.55, a ball radius of 1.315 and Slipstream's wheel geometry. The flat section used the engine's ground plane. The wall test used a custom arc with a radius of 3.85, approximated by planes every 3.75°. In the game the arc is smooth. Some of the difference also comes from the simplified way contacts at several points are solved at once. In a head-on shot the body may flex left and right in a different direction than in the reference. The results apply to these specific tests.

`benchmarks/traces.json` holds a pair of recordings for each manoeuvre. Each row gives the XYZ position in scene units, an XYZW quaternion, the car's speed in cm/s and a ground contact flag. The shot test adds the position and quaternion of the ball. The first row is the state after the first step. `benchmarks/probes.js` defines the manoeuvres and calculates the differences. `tests/reference.test.js` checks the whole run and the moment of landing.

## Code and checks

- `src/stellarr.js`, `src/duel.js` and `src/net-match.js` handle the session, account saves, controls and match synchronisation.
- `src/ball-model.js` builds the ball from metal panels, `src/pickups.js` the lighting and charge indicators, and `src/orbit.js` the station and ships in orbit.
- `src/pause.js` runs the match menu and results screen. `src/interpolate.js` interpolates the cars and ball between physics steps for display.
- `src/main.js` connects the menu, controls, gameplay, results and replays.
- `src/menu.js` and `src/profile.js` handle the menu, settings and the local career save.
- `src/hangar.js`, `src/models.js` and `src/liveries.js` draw the platform, bodies, wheels and paint patterns.
- `src/afterburner.js` and `src/effects.js` create the boost, trails, particles and goal explosions.
- `src/audio.js` connects the mixer to the game and garage. `src/music.js` plays the track queue. `src/engine-audio.js`, `src/motion-audio.js` and `src/crowd-audio.js` create the driving and crowd sounds. `src/cues.js` and `src/sound-kit.js` handle short effects and reverb, and `src/sfx.js` plays the impact, interface and boost samples. `src/signals.js` synchronises signals with the clock and match state.
- `src/game.js`, `src/teams.js` and `src/modes.js` control the 120 Hz simulation, bot decisions and mode rules.
- `src/field.js` defines the world scale and collision surfaces.
- `src/drive.js` and `src/rocketPhysics.js` handle the accelerator, boost, jumps, flips and air rotation.
- `src/wheels.js` and `src/suspension.js` calculate steering torque, friction, spring forces, damping and tyre contact with the ball.
- `src/ramps.js` works out the car's tilt, speed loss on the arc and rotation speed when leaving a wall.
- `src/bumps.js` calculates car collisions, and `src/pads.js` boost pickups and pad recovery.
- `src/pitch.js` creates the mowing pattern, lines and worn patches. `src/turf.js` draws tufts of grass near the camera that bend under the cars and ball.
- `src/ball.js` calculates the ball's movement, spin, friction, contact with a rotating car and simultaneous hits by both players.
- `src/replay.js` keeps the last 3.1 seconds of car and ball movement, with sound events, in a ring buffer.
- `src/camera.js` handles framing, rotation smoothing, lob tracking and limits near walls.
- `src/view.js` lays out the scene, and `src/renderer.js` prepares models, lights and shadows for Zorza.js. The planets, satellite and rings have their own geometry. The space texture in `public/solstice.webp` was made with ImageGen.
- `pnpm test` checks proportions, the starting frame, the camera on lobs and walls, physics, rules, replays and a simulated full match.
- `pnpm run test:browser` builds the game and runs tests in local Chrome through Playwright. Screenshots go to `.cache/shots`. The controller and touch tests use emulation.
- `pnpm run test:pause` checks navigation, settings, changing the language and resuming from the Esc menu on a computer and a touch screen.
- `pnpm run test:playback` checks the music queue, the results screen, skipping the replay with a controller and the countdown after a goal.
- `pnpm run test:audio` renders stereo sound in Chrome without using the speakers. It checks panning after the camera turns, engine levels, effects, the crowd and muting.

## Reference material

To tune the mix I compared driving, jumps and ball contacts with a [2v2 match without commentary on the Orbital Gameplay channel](https://www.youtube.com/watch?v=jA7JMHt9R6o&t=56s). I used the recording to listen and to measure the balance between bands and the stereo width. All the effects in the game are synthesised independently.

For camera movement and ball behaviour I used recordings [from driving onto a wall to scoring](https://tenor.com/view/rocket-league-car-goal-gaming-video-game-gif-17289392) and of [carrying the ball in the air](https://tenor.com/view/rocket-league-air-dribble-potato-gif-19053605). The scale of the arena was based on [shots of Starbase ARC](https://www.rocketleague.com/news/starbase-arc-blasts-off-december-7). The models, team marks and stadium geometry are original. Recordings and graphics from the reference material are not part of the game.

While refining flips and landings I also compared [getting back on the wheels after a shot](https://tenor.com/view/rocket-league-gif-18865249) and [manoeuvres in the air](https://tenor.com/view/rocket-league-flip-reset-gif-21671391). The simulation parameters take into account [driving measurements](https://www.smish.dev/rocket_league/ground_control/), a [description of the jump](https://wiki.rlbot.org/v5/botmaking/jumping-physics/), [air control data](https://www.smish.dev/rocket_league/aerial_control/) and [flip timings](https://rlgym.org/Cheatsheets/game_values/).

The project uses [Zorza.js](public/licenses/zorzajs.txt) under the MIT licence, and the [Barlow](public/licenses/barlow.txt) and [Barlow Condensed](public/licenses/barlow-condensed.txt) typefaces under the SIL OFL.

The slow-motion comparison used [a half flip by Paullyy](https://tenor.com/view/rocket-league-car-goal-gaming-video-game-gif-17289392), [a side wavedash by a11en](https://tenor.com/view/wavedash-rocket-league-wavedash-rocket-league-gif-26187847) and [a wall jump with a flip after regaining the jump, from a clip by hermence](https://tenor.com/view/rocket-league-flip-reset-gif-21671391). The clips are synchronised on the visible take-off or contact. They do not show the exact inputs or camera settings. The test scenes for both Slipstream versions used the same starting conditions and inputs.
