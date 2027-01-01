# The plan for Tidewright

## The game

You land on Skerrow, an island about 1.9 km² in size, at low water. The people who kept its machines have gone, and the machines have stopped. You walk, look, listen, find what is missing and set things going again. Nothing hunts you and nothing can be lost. The reward for mending a machine is that the island visibly changes: sails turn, a beam sweeps the sea at night, water moves again.

Three rules for every idea that gets added:

1. **The machine is the puzzle.** Gears, water and light behave as they would. There are no codes on notes and no arbitrary locks.
2. **You can see it from far away.** Each machine is a landmark first, and its repair can be seen from across the island.
3. **The world has its own clock.** Sun, moon, tide, wind and rain carry on without you, and they matter. The way to the lighthouse is only dry at low water, and the mill needs wind.

## The island

| Place | What is there |
| --- | --- |
| Landing Bay | Where you begin: a wide sandy beach in the south |
| Gannet Mill | A windmill on the south-west headland |
| The Skerry Light | A lighthouse on an islet, reached by a causeway that the tide covers |
| Harrow Lock | A canal lock near the river mouth, beside the quay, with a barge stranded above it |
| Harrow Quay | A stone quay at the river mouth |
| Lantern Tarn | A deep round lake under the mountain |
| Old Skerrow | The summit, with a view of everything |
| The Reckoners | A ring of standing stones on the north-west moor |
| Hollin Wood | Pines on the eastern shoulder |

## How it is built

- TypeScript, [three.js](https://threejs.org) for talking to the graphics card, Vite to bundle it. Nothing else ships in the game.
- The ground is made from one seed: layered noise, then simulated rain that cuts gullies, then the river, paths and building plots. Up to the finished ground it uses only maths that every browser rounds the same way, so it is the same island on every computer.
- The rules (ground, tide, gears, water levels, saved games) are plain functions with no graphics in them, so tests can run them without a browser.
- Shading is written for this game: one shared set of light, shadow, haze and weather functions that every surface uses, so they always agree with each other.

## Steps

Each step is one pull request: built, looked at in a real browser, reviewed once by someone who did not write it, fixed, merged.

### The first night

1. The island's shape, this plan, and checks.
2. Ground, sky, sun, moon, stars, shadows and haze. Walking.
3. The sea and its tide, the tarn and the river.
4. Grass, flowers, trees, rocks.
5. Gannet Mill, and mending it. Saved games.
6. Clouds, rain, wind and sound.
7. The Skerry Light, its stair and its beams; the quay.
8. Gulls, sheep, butterflies and fireflies.
9. Harrow Lock: the canal, its gates and water, and the barge.
10. Touch controls.
11. A way to every place the story sends you, proved by a scripted player who finishes the game.
12. A small sailing boat, with a landing stage in the bay and a berth at the quay.
13. Merrow Rock, a small island to sail to, with a dial that tells the tide.
14. Trees to fell, vines to twist into rope, and houses built from both.
15. Juno, who works beside you, and changing places with her.
16. Gardens, hens, a goat, a cat, and cooking.
17. Fields, a mill for flour, a cow and her calf.
18. Boats built on the beach: a rowing boat and a cutter.
19. Fishing.
20. A bed for two, and trees to plant.
21. Coconut palms, bamboo, bananas and mangoes, each with a use of its own.
22. Running water: the Long Fall above the tarn, a stream with a fall near Landing Bay, and pebbles in every bed.
23. A deep forest of nine kinds of trees, with ferns, taro, hibiscus and reeds below, and deer, rabbits and parrots in it.
24. **A cycle for two.** An old bicycle at the bay with a seat behind. It follows slopes, slides past trunks, and comes when you whistle.
25. **The wreck.** A ship broken on the sand, with four crates of supplies and three people shut in behind a fallen mast. Tori, Kira and Lyra camp there until you have a house, walk home with you, sleep in its loft, work round it by day, and lay something by every morning.
26. **What you have.** A row along the top with a small picture, a name and a count for every thing you carry or have laid by.
27. **Houses of your own drawing.** Floors, walls, windows, doors, railings, stairs, roofs and furniture, one piece at a time, up to three storeys and in any shape, on open ground or on to a house that stands. Roofs shape themselves, floors dig into a slope, and a piece you cannot pay for is marked out for Juno and you to put up later. Any house with walls, a roof, a door and a bed is a home.

### Growing it into a bigger open world

- **More islands.** The ground is made from a seed and a layout, so a second island is a second layout. Each one loads when you sail near it. Each has its own weather, rock and machine: a tidal mill, a rope railway, an orrery, a foghorn, a salt works.
- **More life.** Gulls that land and nest, deer in the wood, seals, and seasons.
- **People.** Mending a machine brings someone back: a miller, a keeper, a lock-keeper. They have a home, a daily round and work to do.
- **Agents.** Those people are the doorway to Munna's idea of AI characters living in an open world. The rules already run without graphics, so the same island can be stepped by a server, with each resident deciding what to do every few seconds. Simple learning agents come first, so it costs nothing to run.
- **Together.** Two players on one island, once the world runs on a server.

### Not decided here

Where the game is hosted, its licence, and any release are for the owner of this repository.
