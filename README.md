# Umbra

Live projection mapping that listens. Point a projector at your walls, tell Umbra where they are, play techno. It finds the beat, feels the build, and tears the room open on the drop.

Every frame is drawn as it plays. There are no video files anywhere in this project.

![Dancers, a crew, and faces as big as the wall](docs/dancers.jpg)

## Start a show

**Online.** Turn on GitHub Pages for this repository (Settings, Pages, Deploy from a branch, `main`, `/ (root)`). Then open the address on the computer that feeds the projector.

**On your own computer, no internet needed.** Install [Node](https://nodejs.org) 20 or newer, then:

```
node server.mjs
```

and open `http://localhost:8080` in Chrome.

Then:

1. Put the window on the projector and choose how it hears the music.
2. Scan the code on the screen with your phone. The phone is now the remote.
3. On the phone, open **Walls** and tap **Scan the room**, or drag the corners by hand.
4. Open **Sound**, turn on the test flash, and slide **Delay** until light and kick land together.
5. Leave it alone. It directs itself. Hit **Drop** when you feel like it.

### Which computer should run it

| Setup | Good for | Watch out for |
| --- | --- | --- |
| Laptop and HDMI | The best result. Almost no delay | Cable length |
| Mac and AirPlay | No cable. In Screen Mirroring, extend the desktop instead of mirroring it, so the projector gets its own clean window | Delay. Use the slider |
| iPad and AirPlay | Smallest kit, no cable | The iPad is mirrored in its own shape, so a wide projector shows bars at the sides |
| iPad and a cable | USB-C to HDMI. On an iPad Pro with an M1 or newer, turn on Stage Manager and move Umbra to the projector: it fills the whole picture, with the least delay | Cable length |

**On an iPad**, use the online version: Safari only lets a page hear the microphone over https. Open the address, tap Share, **Add to Home Screen**, and start Umbra from that icon so nothing but the show is on screen. Play the music from another device or your speakers, not the iPad itself. Set Auto-Lock to Never for the night and keep it plugged in. Umbra keeps the picture at a size AirPlay can carry and turns its own quality up and down to stay smooth.

AirPlay sends a picture of a screen, not a video feed the app can address. So the app runs on the device that is mirroring, and the phone controls it. Android has no built-in AirPlay sending.

## What it does with your walls

![The show across two walls that meet in a corner](docs/corner.jpg)

You mark four corners per surface. From those Umbra works out the real room: the projector's lens, the angle and distance of each wall, which ones touch, and which way is down. Then it draws one 3D world and lets you look into it through all of the surfaces at once.

![Three walls and a floor, as the crowd sees them](docs/room.jpg)

**The room is solid.** Walls, floors, ceilings and table tops each get a role, and things obey it:

- Objects burst out of one wall, land on your real floor, bounce off each wall at its true angle, and jump back into another
- Every hop is timed to come down on a beat. Faster music means shorter, quicker hops
- Hits have weight. Things give a little when they land, friction turns a slide into a spin, bodies knock each other about in mid-air, and the biggest cubes shatter on the drop
- Dancers and animals leap out onto the floor and back. When the walls shatter, the rubble lands and piles up on the ground
- Light, shadows, reflections and glow carry on round every corner
- Changes of scene travel through the room: a dome growing off the floor, a front rolling down the wall and out over the ground, or surface by surface. They last a set number of beats, and get shorter as the energy and speed go up

**Leave parts dark.** Window, door, TV, painting: on the phone, open **Walls**, choose the wall and tap **Black out a part**. Drag it into place and pull its corners. Rectangle or round, up to six per wall. No light lands there. Things bounce off it and hop along its top, ink flows around it, and the dancers move over so it does not hide them.

- 1 to 6 surfaces: rectangles, triangles, hexagons, diamonds, arches, circles, curved walls
- Corners snap together, and the phone shows a 3D model of your room with the angle at every corner
- **Add the floor** works out where the floor must be from the walls you have mapped
- **Scan the room** does the marking for you. The projector flashes striped patterns, a phone camera watches, and the walls and floor are found, straightened and joined. The camera needs the online (https) version
- One world across everything, mirrored walls, or each wall on its own
- Set where the crowd stands, so the depth looks right from there

## What it does with your music

| It hears | It does |
| --- | --- |
| The kick | Drives a beat clock that knows when the next one lands |
| Bars and phrases | Changes scenes on musical lines, never at random |
| The key | Picks colours. Related keys get related colours |
| A breakdown | Takes light away. Big slow figures, few colours |
| A build | Drains the colour, pushes the camera in, doubles the motion |
| The silence before a drop | Goes black |
| The drop | Changes world, palette and lens on one frame |

With a slow wireless projector it plays early by exactly the delay you set. It even calls the drop ahead of time, from the cut-out and the bar line, so the light still lands on the kick.

**Sound sources:** microphone or line-in, sound from a browser tab (Chrome and Edge on a computer), an audio file, or a built-in techno track that is itself written in maths.

## The scenes

![Every scene](docs/scenes.jpg)

45 worlds. Each has its own genes (cast, costume, fabric, material, species, twist and so on), and the director re-deals them all night along with palettes, cameras, trails and light along the walls.

**Indian:** Temple (Bharatanatyam), Kathak, Garba, Bhangra, Filmi

**Slow burn:** Tango, Velvet, Oasis, Strut, Duende, Silk, After hours

**Late show:** Chrome (solo pole), Twins (two poles), Halo (aerial hoop), Aerial (silks), Plumes (feather fans), Revue (kick line), Cabaret (chair), Heels, Fire, Masquerade

**Figures:** The crew, Colossus, Visage, The hunt, Leviathan, Medusa

**Architecture:** Ricochet, Collapse, Kinetic wall, Cathedral, Hyperloop

**Matter:** Swarm, Ink, Liquid metal, Growth, Storm, Singularity, Reliquary

**Light:** Laser cage, Optic, Signal, Seismograph, Rose window

### The dancers

![Hoop, silks, pole, kick line, twin poles and fire](docs/late.jpg)

Six people with real anatomy, skin, eyes and hair, all adults, always clothed. They move the way real dancers moved: Temple is danced from recordings of a trained Bharatanatyam dancer, and the two in Tango were recorded together. Nobody has recorded a pole, hoop, silk, chair, fan or kick-line routine we could use, so those are written by hand, pose by pose: hands stay locked to what they hold, and a spin speeds up when the body tucks in. Umbra finds the beat inside every recording and bends it to yours, so the foot that hit the studio floor hits it on your kick.

On top of that, live and in code: hand gestures, eyes that find the room, hips, spins that speed up as a build climbs, cloth and braids with weight, jewellery that swings, one real lamp with real shadows, and reflections in the floor. The costumes are cut to each body and their patterns are woven by formula, so no two nights are dressed the same.

## Keys on the stage computer

`C` controls, `F` full screen, `B` blackout, `Space` next scene, `D` drop, `M` reshape, `1` this is the one, `V` see the room as the crowd does (handy with no projector plugged in).

## Look after your guests

Flashing light can trigger seizures in some people. **Guest-safe flashing** is on by default and keeps strobes to three flashes a second or fewer. It limits the strobe and flash effects. It does not measure every pixel of every scene, so tell people there will be flashing light.

## Phase 2

- **Spotify.** Its Web API no longer gives new apps the audio analysis (beats, sections) that visualisers used, and its player audio is protected. So Umbra will keep listening for itself, and Spotify will add track names, cover-art colours and playback control from the remote.
- **Android app.** The project is plain web code with no build step, so it can be wrapped with Capacitor. The native part worth adding is a real second-screen output, so the phone shows controls while the projector shows the show.

## For developers

```
npm test               unit tests: music, geometry, physics, dancers, camera scan, director, server
npm run test:browser   the whole product in Chrome (needs playwright and peer)
npm run build          refresh sw.js after changing any file
```

```
js/audio/   brain.js (beat, bars, key, build, drop), input.js, demo.js (the track)
js/map/     geometry.js (corners to 3D room), physics.js (what bounces off it), scan.js (camera calibration)
js/render/  engine.js (frame, trails, bloom, warp), gl.js, lib.glsl.js
js/people/  the dancers: rig, motion, cloth, wardrobe, styles, sets, skin and light
js/scenes/  the 35 worlds
people/     bodies, textures and movement, ready to load (about 8 MB)
tools/people/  how those files were made
js/show/    director.js, signal.js (sound to light), palette.js, state.js
js/core/    link.js (phone to stage), math.js
```

A scene is one object: a GLSL function that returns light for a ray, the moods it suits, and its genes. Copy the shortest one in `js/scenes/lines.js`, add it to `js/scenes/index.js`, and the director starts using it.

When the app is hosted online, the phone and the stage are introduced by the public PeerJS broker and then talk to each other directly. With `server.mjs`, everything stays on your own Wi-Fi.

MIT licence for the code. Bodies, movement, fonts and libraries by others are listed in [CREDITS.md](CREDITS.md).
