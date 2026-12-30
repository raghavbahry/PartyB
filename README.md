# Umbra

Live projection mapping that listens. Point a projector at your walls, tell Umbra where they are, and play anything: Bollywood, techno, a slow song. It finds the beat, works out what kind of music it is, and runs the show by itself.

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
5. Leave it alone. It directs itself all night. Hit **Drop** when you feel like it.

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

**Uneven is fine.** 80% on one wall, 10% on the next and a sliver of floor is a normal setup. Umbra works out how much of each surface is really lit, as seen by the crowd. Things use whatever floor there is, however small, and jump back up off it. Dancers stand where a whole body fits, get smaller if they must, and are never folded round a corner.

**Leave parts dark.** Window, door, TV, painting: on the phone, open **Walls**, choose the wall and tap **Black out a part**. Drag it into place and pull its corners. Rectangle or round, up to six per wall. No light lands there. Things bounce off it and hop along its top, ink flows around it, and the dancers move over so it does not hide them.

- 1 to 6 surfaces: rectangles, triangles, hexagons, diamonds, arches, circles, curved walls
- Corners snap together, and the phone shows a 3D model of your room with the angle at every corner
- **Add the floor** works out where the floor must be from the walls you have mapped
- **Scan the room** does the marking for you. The projector flashes striped patterns, a phone camera watches, and the walls and floor are found, straightened and joined. The camera needs the online (https) version
- One world across everything, mirrored walls, or each wall on its own
- Set where the crowd stands, so the depth looks right from there

## What it does with your music

Two small neural networks listen on the device itself. One hears beats and bar lines, with or without drums. The other recognises the kind of music. Nothing is sent anywhere.

| It hears | It does |
| --- | --- |
| The beat, at any tempo, in three or in four | Every move, hop and cut lands on it |
| What kind of music it is | Bollywood brings the Indian dancers, jazz brings the fans, a slow song brings silk |
| How tender or fierce it is | Slower changes and softer worlds, or the opposite |
| Verse and chorus | The chorus opens everything up. The verse settles |
| The key | Picks colours. Related keys get related colours |
| A breakdown, even one that keeps its shakers | One enormous creature or one other planet carries it, all the way to the drop. The trip deepens |
| A build, or just the bars before a drop is due | Everything is pulled inwards: the camera, the echoes, the pattern |
| The silence before a drop | Goes black |
| The drop | Changes world, palette and lens on one frame, then folds the picture on every beat. If nothing announced it, it breaks over the room as a wave instead |

**How it finds a drop.** Not by waiting for a loud kick on every beat, because plenty of records never have one. It learns what the bottom of the room feels like when a track is full: how much weight, how much punch, how much floor against how much tune. Then it asks two things: has that gone, and is it back? So it works on deep and Afro house, where the kick is soft and nothing warns you, and on UK club music, where the drop is two-step, half-time or jungle. While the floor is out it holds the tempo, counts in eights, and leans in as each likely place comes round.

**Changes have a reason.** Every world knows what it starts and ends on. A ring of light collapses to a point and opens as a tunnel, silk is drawn across like a curtain, fire burns through the picture, glass shatters and falls. Dancers and worlds take turns.

**If it guesses wrong**, open **Scenes** and tell it what tonight is: Bollywood, club, romance and so on. If it settles between the beats, tap the tempo four times.

With a slow wireless projector it plays early by exactly the delay you set. It even calls the drop ahead of time, from the cut-out and the bar line, so the light still lands on the kick.

**Sound sources:** microphone or line-in, sound from a browser tab (Chrome and Edge on a computer), an audio file, or a built-in techno track that is itself written in maths.

## The scenes

![Every scene](docs/scenes.jpg)

52 worlds, called reels on the phone. Under **Scenes**, three switches say who comes out: **Indian dancers**, **Erotic dancers**, **Creatures and worlds**. For finer control, **Choose the mix** lets you tap any reel out, or a whole group. Whatever is out never comes up by itself.

Each has its own genes (cast, costume, fabric, material, species, twist and so on), and the director re-deals them all night along with palettes, cameras, trails and light along the walls.

**Indian:** Temple (Bharatanatyam), Kathak, Garba, Bhangra, Filmi

**Slow burn:** Tango, Velvet, Oasis, Strut, Duende, Silk, After hours

**Late show:** Chrome (solo pole), Twins (two poles), Halo (aerial hoop), Aerial (silks), Plumes (feather fans), Revue (kick line), Cabaret (chair), Heels, Fire, Masquerade

**Creatures:** Leviathan (one giant snake), The nest (nine of them), Dragon, Kraken, Star whale, Garden planet, Moths, Watchers, Medusa, The hunt

**Figures:** The crew, Colossus, Visage

**Architecture:** Ricochet, Collapse, Kinetic wall, Cathedral, Hyperloop

**Matter:** Swarm, Ink, Liquid metal, Growth, Storm, Singularity, Reliquary

**Light:** Laser cage, Optic, Signal, Seismograph, Rose window

### The creatures

![Snakes, an octopus, a dragon, a whale and another planet, crossing three walls and a floor](docs/wild.jpg)

They do not live on a wall, they live in the room. Each one follows a road that visits every surface you mapped, however small, and swings in front of some and deep behind others, so it crosses the corners without noticing them and leaves its reflection in the floor. The dragon chases its pearl from wall to wall. The octopus always has an arm on every surface and moves one on each beat. The wall of eyes follows a firefly round the room. Before a drop the snakes pull their knot tight. Every scale, sucker and wing is drawn, live, from formulas.

### The trip

Everything that is not a dancer is seen through it. Walls breathe and melt, whatever moves drags a rainbow behind it, colour slides over light like oil, the picture folds into its own reflection, and the dark fills with honeycombs, feathers with eyes in them, marbling and mandalas that never stop arriving. It comes on slowly, deepens when the floor drops out of the music, and breaks over you at the drop. The **Trip** slider on the phone goes from sober to gone. Dancers get about a fifth of it, so you can always see them. It drifts and never flashes.

### The dancers

![Hoop, silks, kick line, twin poles and fire](docs/late.jpg)

Six people with real anatomy, skin, eyes and hair, all adults, always clothed. They move the way real dancers moved: Temple is danced from recordings of a trained Bharatanatyam dancer, and the two in Tango were recorded together. Nobody has recorded a pole, hoop, silk, chair, fan or kick-line routine we could use, so those are written by hand, pose by pose: hands stay locked to what they hold, and a spin speeds up when the body tucks in. Umbra finds the beat inside every recording and bends it to yours, so the foot that hit the studio floor hits it on your kick. Joints move one after the other, never all at once, and slow wandering turns are unwound so they dance to the room.

On top of that, live and in code: hand gestures, eyes that find the room, hips, spins that speed up as a build climbs, thousands of strands of hair, skirts and silks with real weight and air under them, jewellery that swings, one real lamp with real shadows, coloured footlights that throw them three times life size onto the back wall and change sides on the beat, and reflections in the floor. The costumes are cut to each body and their patterns are woven by formula, so no two nights are dressed the same.

## Keys on the stage computer

`C` controls, `F` full screen, `B` blackout, `Space` next scene, `D` drop, `M` reshape, `1` this is the one, `V` see the room as the crowd does (handy with no projector plugged in).

## Look after your guests

Flashing light can trigger seizures in some people. **Guest-safe flashing** is on by default and keeps strobes to three flashes a second or fewer. It limits the strobe and flash effects. It does not measure every pixel of every scene, so tell people there will be flashing light.

## Phase 2

- **Spotify.** Its Web API no longer gives new apps the audio analysis (beats, sections) that visualisers used, and its player audio is protected. So Umbra will keep listening for itself, and Spotify will add track names, cover-art colours and playback control from the remote.
- **Android app.** The project is plain web code with no build step, so it can be wrapped with Capacitor. The native part worth adding is a real second-screen output, so the phone shows controls while the projector shows the show.

## For developers

```
npm test               unit tests: music in 11 styles, drops nobody announces, geometry, 13 uneven rooms, physics, dancers, camera scan, director, server
npm run test:browser   the whole product in Chrome (needs playwright and peer)
npm run build          refresh sw.js after changing any file
```

```
js/audio/   nets.js (the two networks), meter.js (beats into tempo and bars), palate.js (what kind of music), arc.js (where the floor is: breakdown and drop), brain.js (key, sections, build), input.js, demo.js (the track)
nets/       the networks' weights, ready to load (about 5 MB)
js/map/     geometry.js (corners to 3D room), sight.js (what the crowd can really see), physics.js (what bounces off it), scan.js (camera calibration)
js/render/  engine.js (frame, trails, bloom, warp), gl.js, lib.glsl.js
js/people/  the dancers: rig, motion, flow, cloth, hair, wardrobe, styles, sets, skin and light
js/scenes/  the 52 worlds; flesh.js grows the creatures and plans their way through the room
people/     bodies, textures and movement, ready to load (about 8 MB)
tools/people/  how those files were made
js/show/    director.js, sense.js (what goes with what), trip.js (how far gone the room is), signal.js (sound to light), palette.js, state.js
js/core/    link.js (phone to stage), math.js
```

A scene is one object: a GLSL function that returns light for a ray, the moods it suits, and its genes. Copy the shortest one in `js/scenes/lines.js`, add it to `js/scenes/index.js`, and the director starts using it.

When the app is hosted online, the phone and the stage are introduced by the public PeerJS broker and then talk to each other directly. With `server.mjs`, everything stays on your own Wi-Fi.

MIT licence for the code. Bodies, movement, fonts and libraries by others are listed in [CREDITS.md](CREDITS.md).
