# Roadmap

## Direction

Sandflykt is a claustrophobic exploration game, a small metroidvania set at night along Hanöbukten. You go from the river at Yngsjö to the hill at Stenshuvud, above and below ground, with a small light and a fish spear. The places are real. What lives in them comes from local folklore.

## What holds it together

1. **Tight, also outdoors.** Under ground: low ceilings, crawl ways, shafts. Above ground: reeds over your head, dense wood, ravines, sea mist. Open heath and beach are short breathing spaces between.
2. **A fixed world.** Resting saves and does not move anything. What you open stays open.
3. **Tools change how you move.** You see a place you cannot reach, find the tool somewhere else, and come back. A good tool also makes the rooms you know feel different.
4. **Few enemies, each with one clear habit.** One is enough to fill a low corridor. You can always see an attack coming, and there is always a way out of it.
5. **Hearts and breath.** Hearts are for being hurt. Breath is for running and diving. Walking, crawling and using the spear cost nothing.

## The map

A loop, not a line. Every area has more than one way in, above or below ground.

```
Helge å ──── Yngsjö ──── Ålakusten ──── Haväng ──── Stenshuvud
   │            │                          │             │
   │         bunkers                    Verkeån          │
   │            │                          │             │
   └──── under the sand ──────── Brösarps backar ────────┘
```

| Place | What is really there | What it gives the game |
|---|---|---|
| Yngsjö | Dunes, pines, ålabod | The start. Most of it is drawn already. |
| Helge å | Farmers dug a ditch in the 1700s, and the river broke through it to the sea at Gropahålet | Reeds, black water, flooded ditches, diving |
| Ålakusten | Eel huts from Åhus to Stenshuvud, the oldest partly dug into the slope | The coast that joins the areas. The huts are where you rest and save. |
| Haväng | A stone-age tomb that a storm uncovered from the sand in 1843 | Open heath, and a way down |
| Brösarps backar | Sand hills left by the ice, in places 45 metres deep. Verkeån runs through ravines to the sea at Haväng. | Ravines above, the deepest tunnels below |
| Stenshuvud | A steep hill by the sea, hornbeam wood, a ruined hill fort, and a cave said to lead to a giant's home inside the hill | The end of the game |

These are candidates. Step 2 decides how many the game can carry.

## First ideas for spear, tool and enemy

- **Spear.** A ljuster. It thrusts and does not swing, so it works in a low corridor.
- **First tool.** A rope for the spear. Throw it into wood above you and climb. There is wood everywhere on this coast: pines, stairs, beams, jetties.
- **First enemy.** The strandvaskare. If he catches you he climbs on your back, slows you and takes your breath until you throw him off. This is what the carry becomes. Taking one of them to the kyrkogård can be a small quest later.

## What changes from the first version

- The sand stays in state 2: the bunker door is clear and the ridge is too steep. The way inland goes through the bunker, under the dune.
- The nights are no longer counted, and resting only saves.
- The long carry is no longer the main path.

## Steps

Each step ends with a question. If the answer is no, change the plan before going on.

### 1. One enemy in a low corridor

Built, at `index.html?rooms`. The question below is still open: it takes people playing.

Three rooms in plain boxes, no new art. Real walls and ceilings, crawling, climbing, the spear, hearts, and the strandvaskare. The rules today know one ground height for each x, so this is the largest change to the code.

**Question:** Is it tense and fair? Can you see the grab coming, and get free even with no breath left?

### 2. A first loop at Yngsjö

Begun, at `index.html?rooms`: the beach, the stair on the dune, the rope and two ways back. Still to do: the pines, a second enemy, saving and the map.

Eight to ten rooms in plain boxes, over and under the dune. Outdoors you see a ledge you cannot reach. The rope is under ground. With it you reach the ledge, and open a short way back to the ålabod. A second enemy, saving, and a map in the notebook. A test walks the map with and without each tool, and fails if the player can get stuck.

**Question:** Do three people who have not seen the game go back to the ledge without being told?

### 3. Yngsjö finished

Final art, light and sound for that loop. Sound matters most here: drips, sand running, your own breath, something moving in the next room.

**Question:** Is this the game we want more of? How many more areas can we make this well?

### 4. More areas, one at a time

Ålakusten and Haväng first, since they lie next on the way. Stenshuvud last. Each area can be played when it is done.

### 5. Finish

Ending, balance, phones, release.

## Decide later

- Do enemies come back when you rest? Try both in step 2.
- What is amber for?
- The full list of tools and enemies.

## Sources for the places

[Gropahålet](https://www.lansstyrelsen.se/skane/besoksmal/naturreservat/kristianstad/gropahalet.html),
[Ålakusten](https://www.lansstyrelsen.se/skane/besoksmal/kulturmiljoprogram/kulturmiljoprogram-omraden/kulturmiljostrak/kulturmiljoprogram-alakusten.html),
[Haväng](https://www.lansstyrelsen.se/skane/besoksmal/naturreservat/simrishamn/havang-och-vitemolla-strandbackar.html),
[Brösarps backar and Verkeån](https://www.lansstyrelsen.se/skane/besoksmal/naturreservat/simrishamn-tomelilla/verkean-delomrade-1.html),
[Stenshuvud](https://www.lansstyrelsen.se/skane/besoksmal/kulturmiljoprogram/kulturmiljoprogram-omraden/kulturmiljoprogram-stenshuvud.html)
