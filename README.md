# Sandflykt (prototype)

A side-on night walk on the coast at Yngsjö, Hanöbukten, in pixel art. This is a test of one loop: rest, the sand moves, find a light, carry a drowned sailor to the kyrkogård. There is no combat and no health.

Play it at <https://a403.space/sandflykt/>. A push to `main` tests, builds and deploys it with GitHub Actions.

## Run

```
npm install
npm run dev      # development server
npm test         # plays the slice in Node, without a browser
npm run build    # writes dist/
npm run preview  # serves dist/
npm run shots    # photographs the built page into shots/ (needs Google Chrome)
npm run play     # plays the built page to the ending with key presses (needs Google Chrome)
npm run art      # fits and packs the art again (needs Python with Pillow, numpy, fontTools)
```

`dist/index.html` loads the game from one plain script tag with relative paths. The art and the font are inside the script.

## Controls

| | Keyboard | Touch |
|---|---|---|
| Walk | Left/Right or A/D | Arrow buttons |
| Run | Hold Shift, or press a direction twice and hold it | Tap an arrow twice and hold it |
| Jump | Space, Up or W | Up button |
| Interact | E | Hand button |
| Notebook | N or Tab | Page button, top corner |

The notebook pauses the game.

## The rooms

`index.html?rooms` opens a first loop in plain boxes: step 1 and the first part of step 2 of [ROADMAP.md](ROADMAP.md). Eight rooms, from the ålabod down through the bunker and back to the dune. They have walls, ceilings, crawl ways, ladders, a spear, a rope, hearts and one strandvaskare. The rest of this file is about the first version. The rooms need a keyboard for now.

| | Keyboard |
|---|---|
| Walk | Left/Right or A/D |
| Crawl, climb down | Down or S, held |
| Climb up | Up or W |
| Jump, heave yourself up on an edge | Space |
| Thrust | X or J |
| Throw the spear up, with the rope | Up and X, under the free end of a beam |
| Pull it back | X |
| Start again | R |

To let somebody try it, give them the address of the game and not this page: the rest of this section gives things away.

The rope lies in the cellar, in a pit that can only be left with it. Without it nobody reaches the stair on the dune or the beam in the shaft; the tests try. Nothing in the game says that they are places to go back to, because that is the question of this step. To see where somebody went after they found the rope, type `__game.runs` in the browser's console: one entry for each round since the page was opened, also after R. `trail` has the rooms and `throws` the places where they threw, with the time in seconds.

How he fights:

- When his arms go up he will throw himself forward about half a second later. The spear does not stop him then.
- Arms high: duck, or back off. Stooping low, which he does if you are crawling: stand up.
- After a miss he stumbles for a second. That is the time to thrust. After a hit he reaches for you at once.
- On your back he takes your breath. Left and right by turns shakes him off, also with no breath left. One grab costs one heart at most. He falls back the way he came, so it does not get you past him.
- He does not see into the crawl way under the floor. He goes to where he last saw you, looks about, and wanders. He sees well ahead of him but hardly at all behind, so come up at his back.

The rules are in `src/rooms/sim.js`, the numbers in `src/rooms/tuning.js`, and the rooms are drawn as text in `src/rooms/maps.js`. `test/rooms.js` plays them.

## Walkthrough

1. You start at the ålabod. Walk left to the window and turn on the radio. One line of the sea weather gives the rule.
2. Rest at the ålabod door. It is now night 2 and the sand has moved.
3. Walk left to the dune. The concrete door is clear of the sand. Go in and pick up the stone at the far end.
4. Rest again. On night 3 the ridge can be crossed.
5. Walk right into the surf and take the man on your back.
6. Carry him left, over the ridge and through the pines. The view closes in and the light weakens as your breath runs out. Stand still to get it back. Four pauses are normal.
7. Go through the kyrkogård gate and set him down.

The radio can be skipped by a player who already knows the rule.

## Rules worth knowing

- The sand changes every night, whether you rested or drowned. Odd nights are state 1 and even nights are state 2.
- He walks up out of the sea as the first evening gets dark (about 50 seconds). On later nights he is there from the start.
- Running costs breath. Walking gives it back slowly and standing still gives it back fast. A bar over your head shows it while some is missing.
- A run to the last breath leaves you walking slowly until some of it is back.
- You cannot run with him on your back, in the bunker, in water over the ankles or in the pines without a light.
- Sand slows you uphill and carries you downhill.
- A jump is a hop of half a metre that keeps your speed and costs a little breath. Hold the key for the whole height. Down a dune it carries much further. You cannot jump with him on your back, in the bunker, in water over the ankles or when out of breath, and steep sand stops a jump as it stops a walk.
- Breath at zero under his weight means a fall. He is then back in the surf, and you get up where you fell.
- Deep water drowns you. Your amber stays at that place until you fetch it or drown again.
- The beach amber is laid out again every night.

## Code

- `src/sim/` holds all the rules, with no DOM. `tuning.js` has every number, `terrain.js` the height profiles, `sim.js` the game.
- `src/render/` reads the simulation state and draws it. `view.js` puts a picture together, `strip.js` describes the place, `land.js` the ground and its plants, `sea.js` the sky and water, `props.js` the buildings and finds, `motion.js` the poses, `figures.js` the two people, `light.js` the darkness and the lamps, `screen.js` the size of the picture.
- `src/art/` is the packed art. `tools/build_art.py` and `tools/build_font.py` write it, so do not edit it by hand.
- `src/strings.js` has all text.
- `src/rooms/` is the test rooms, with rules, picture and sound of their own. They share the figures, the light and the input with the first version.
- `test/run.js` checks the scripted playthrough, failure cases and character motion. `test/rooms.js` does the same for the rooms.
- `attic/render3d/` is the old three.js renderer. It is not built. To use it again, put it back in `src/render/` and install three.

In the browser console, `__game.state` is the live state. Helpers: `teleport(x, inside)`, `setSand(1 or 2)`, `setDark(0 to 1)`, `giveLight()`, `carry()`, `notebook()`, and the fields `timeScale`, `paused`, `view` and `screen`.

### How a picture is made

The scene is drawn in full colour as palette numbers, together with the layer each pixel belongs to. `light.js` then looks up the final colour of every pixel from its layer, how dark it is there and how much lamplight falls on it. There are 10 steps of dark and 6 of lamplight, dithered in a 4x4 pattern. One set of art serves dusk and night. The look of each hour is in `HOURS` in `light.js`.

20 native pixels are one metre.

### Screen

One native pixel is a whole number of device pixels, chosen so that the shorter side of the window shows about 270 native pixels. 1920x1080 gives 480x270 at four times the size.

- A wider window shows more coast, up to 640 pixels. Beyond that there are dark borders.
- A portrait window has the picture at the top, and the text and touch buttons under it.
- A phone held sideways has the buttons on the picture and the text between them.
- A window too small for two device pixels per native pixel is the one case with an uneven scale.

### A strip

`INLAND_TO_SEA` in `src/render/strip.js` describes what lies behind and in front of the playfield. The ground, the places and the rules come from the simulation. The renderer expects:

| Field | Meaning |
|---|---|
| `facing` | `'along'`: the sea is at the right-hand end. `'sea'`: the sea lies behind the trunks. |
| `nearSea` | `[from, to]` in metres: where sea mist and evening light grow from none to full |
| `sky` | number of clouds and stars |
| `island` | place, distance and lighthouse flashes |
| `sea` | `shore(factor)`: where the water begins at a depth. `beach` and `open` keep the sand clear of wood. |
| `land` | background layers from far to near: `factor` (size and speed next to the playfield), `from`, `to`, `cover`, and rows of `pines`, `tufts` and `props` |
| `front` | trunks and plants that pass before the player |
| `shelter` | where the wood shuts out the sky, and how dark it gets with and without the light |

For a strip parallel to the coast, use `facing: 'sea'` and `shore: () => -Infinity`, and leave out the far land. This has been tried in a test picture, but no such strip is in the game. The playfield trees, buildings and plants are still placed in `view.js`, `props.js` and `land.js` for this one strip, and would need lists of their own.

## Art

The target is `assets-src/mockups/01-gropahalet.png`, only darker. `assets-src/STYLE.md` has the style text that starts every image request and the size of each asset. `assets-src/palette.hex` has the 78 colours.

To add or replace a picture:

1. Add the request: `tools/queue_add.py NAME "what it shows" "note"`. It goes into `assets-src/wanted-images.tsv` with the style text in front. Ask for daylight colours and a flat magenta background.
2. Generate: `codex_image_queue.sh assets-src/wanted-images.tsv` (from the scripts folder of the game-iteration skill). The picture lands in `assets-src/raw/NAME.png`. To make an old one again, remove `# done <date>` and the tab after it from the start of its line.
3. Add or change its line in `tools/build_art.py`: the colours it may use and its size in native pixels.
4. Run `npm run art`, and look at `assets-src/fitted/NAME.png`.
5. Look at it in a scene: `node tools/shoot.mjs out.png "x=140 dark=0.3"`. The words are explained at the top of that file.

`assets-src/raw/` and `assets-src/fitted/` are not in git. Without the raw pictures `npm run art` changes nothing in `src/art/`, so keep a copy of `raw/`. With `python3 tools/build_art.py --boxes`, missing pictures become plain hatched boxes.

The game draws both figures in code, along with the sky, the sea, the island, the grass of the kyrkogård, the amber, the stone, the radio and the font.

Run `node tools/figures.mjs out.png 5` to see the figures side by side. The first six rows sample walking, sprinting and jumping in the simulation. The last two show the sailor, carrying and fatigue. To adjust a stride, edit the foot positions and hip heights in `src/render/motion.js`. The renderer bends the knees to reach the boots.

## Still placeholder

- Amber is only counted.
- Nothing is saved. Reload the page to start again, also after the ending.
- The cottage, the lighthouse, the boat and the stair are scenery.
- The figures are simple puppets, with less life than the one in the mockup.
- Sound is a surf noise and one low hum near the man in the surf.
