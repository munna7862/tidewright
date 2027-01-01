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
28. **Lanterns and torches.** A lantern for your hand, and torches, hanging lanterns, lamp posts and fire bowls to set down. They come on by themselves at dusk, one after another. A light in a room stays in that room. The lamps of the mill and the causeway burn once their machines are mended.
29. **Friends with minds of their own.** Juno, Tam, Tori, Kira and Lyra remember what happens and who saw it, have wishes that you can grant, grow fond of you, plan their days, help and visit each other, walk off alone and come back with something, and talk with you about all of it. Rules and written lines only.
30. **A festival on the beach.** A ring of stones by the landing stage becomes a festival ground for 12 logs and 2 ropes. Light the fire in the evening and everybody comes: Lyra fiddles, Kira drums, and the others dance. You can dance with each of them by stepping on the beat, fill a pot with three kinds of food or more, and let paper lanterns go. Three tunes were written for it. If you have built on the place, the festival moves along the beach.
31. **Closer than friends.** As Tam you can court Juno, Tori, Kira or Lyra, once you are friends. It grows by kind words, gifts, dances, granted wishes and sunsets on a bench by Gannet Mill, where time goes by faster while the light lasts. Each of them wants something else first, says no for as long as she is not sure, and notices when he courts somebody else; each may be the first to ask; and you can go back to being friends. All are grown women, and nothing goes further than an embrace, told in a line.

### Next: ten things to add

Chosen with the owner on 1 January 2027. Number 2 comes first and then number 1; the others are ideas until they are picked. Each one keeps to the three rules above and to the steps below it: built, reviewed once, fixed, merged, played, and only then the next.

| | What | What it means here | Stands |
| --- | --- | --- | --- |
| 2 | **Lanterns and torches** | A light for your hand, and lights to set down in rooms, on paths and by the water. They come on by themselves at dusk. Rooms without a fire stop being black at night | Done |
| 1 | **Friends with minds of their own** | Juno, Tori, Kira and Lyra remember what happened, want things, make plans for the day, help each other, and talk with you about all of it. Plain rules in the game, with nothing to pay for and nothing sent anywhere | Done |
| 3 | **Underwater diving** | Coral, sunken treasure, and a cave that only low tide opens | Idea |
| 4 | **A volcano island** | A large new island to sail to, with its own rock, weather and machine to mend | Idea |
| 5 | **Seasons** | Autumn leaves, a little snow, and crops that follow the year | Idea |
| 6 | **Festivals** | Music, dancing and cooking round a fire on the beach | Done |
| 7 | **A dog** | It follows you, digs up buried things and rides in the boat | Idea |
| 8 | **A mystery** | Who lived on Skerrow before, told by letters that you find | Idea |
| 9 | **Dolphins and whales** | They swim beside your boat on calm days | Idea |
| 10 | **Play together** | A friend joins your island online. It needs a server, so it comes last | Idea |
| 11 | **Closer relationships** | Added by the owner the same day. Friendship can grow into courtship with one of the four women, through talks, gifts, shared days and dances. All of them are grown women with minds of their own: each can say yes or no | Done |

How they lean on each other: lights make festivals and the cave worth seeing; minds come before festivals, so that the friends have a reason to dance; the mystery can lead to the volcano island. Agents that live their own lives, the older idea below, begin with number 1: the rules already run without graphics, so the same minds could one day be stepped by a server.

### Later: a village that grows

Planned with the owner on 1 January 2027, and not to be built before it is asked for.

- **Who lives here.** For now four women, Juno, Tori, Kira and Lyra, and one man, Tam. Nobody new arrives by boat or any other way.
- **Couples marry.** A courtship that both want can lead to a wedding on the beach, with the festival's fire, music and bunting.
- **Families.** Some time later a family may have a child, if both wish for one. The game tells it as news one morning and shows nothing else. Children grow up slowly, play, learn from everybody and help a little. They are only ever children, with no part in any romance.
- **Room for them.** A family wants a house with a bed for each of its people, food in the larder, and light in the evening. That gives the free house building, the farm and the lanterns something to be for.
- **Never a number.** Nobody is there to make the village bigger. There is no target and no counter, and someone who would rather not marry or have children is just as happy and as useful.

### Further off

- **More machines and islands.** The ground is made from a seed and a layout, so a second large island is a second layout that loads when you sail near it: a tidal mill, a rope railway, an orrery, a foghorn, a salt works.
- **More life.** Gulls that land and nest, and seals.
- **Agents.** The friends are the doorway to Munna's idea of AI characters living in an open world, each deciding what to do every few seconds. Simple learning agents come first, so it costs nothing to run.

### Not decided here

Where the game is hosted, its licence, and any release are for the owner of this repository.
