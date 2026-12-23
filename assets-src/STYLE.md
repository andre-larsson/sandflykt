# Style of Sandflykt

Reference: `mockups/01-gropahalet.png`. Every asset and every screenshot is held against it. Take its drawing style, detail and materials. The game takes the light away itself, so the art is made in plain daylight colours.

## Preamble

Every image request starts with this text. `tools/queue_add.py` puts it there.

<!-- preamble -->
Game asset for a side-view 2D game set on the Baltic coast of Skåne, Sweden. Late-1990s 32-bit console pixel art, drawn by hand pixel by pixel: every art pixel is one clean flat square block of about 8x8 image pixels on one consistent grid, hard edges, no anti-aliasing, no blur, no gradients, no glow. Shapes are built from small clusters of 3 to 5 flat tones per material, dark warm-black accents in the deepest shade, no uniform black outline. Strict side-on orthographic view, no perspective. Neutral overcast daylight with soft light from the upper left, no cast shadow on the ground. Muted natural colours: pine bark #423129 #634d43 #80706e with warm #a05934 #d0793d on the upper trunk, pine needles #18231d #24372b #2f5236 #55733a #737941, dune sand #928184 #b59874 #c9aa7e #dfb97f #ebcc91, marram grass #4b4227 #686334 #947b37 #c99a4f #f0c35d, reindeer lichen #73837a #a0a89a #c7d5ce, heather #5c2036 #97324a #d0505c, weathered wood #47434c #70605e #928184. No text, no letters, no frame, no border, no watermark.
<!-- /preamble -->

The model draws blocks of about 8 image pixels whatever the request says, so a portrait image holds about 128x192 art pixels and a landscape one 192x128. Ask for sizes that fit in that.

## Numbers

- Native picture: about 480x270 (see "Screen" in the README). 20 native pixels are one metre.
- Palette: `palette.hex`, 78 colours. Most come from the mockup by clustering. Sky, sea, lamp glass and fog have their own colours in `src/render/light.js`, since they change with the time of day.
- Light: from the upper left in the art, neutral. Dusk, night and lamps are done in the game.

| Asset | Size on screen, native px |
|---|---|
| Player | 36 high |
| Strandvaskare | 38 high |
| Pine in the playfield, whole tree | about 190 to 210 high, trunk 7 to 10 wide |
| Big pine in the playfield, runs out of the picture at the top | trunk 16 to 22 wide |
| Pine, middle distance | about 120 high |
| Pine row, far | about 50 high |
| Ålabod | 196 wide, about 100 high |
| Drying rack | 64 wide, 46 high |
| Cottage | 132 wide, about 95 high |
| Bunker front | about 100 wide, 62 high |
| Marram tuft | 24 to 60 wide |
| Ground tiles | 128x128 |
