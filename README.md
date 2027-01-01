# Tidewright

An open-world island to explore on foot, in your browser. Skerrow has hills, a mountain tarn, a river, pine woods and cliffs, and three great machines that have stopped: a windmill, a lighthouse and a canal lock. You are the new tidewright. Get them working again.

Everything in it is made in code: the land, the trees, the sea, the sky and the sound. There are no downloaded models, pictures or recordings.

**Status:** being built. The plan, and what is done so far, is in [docs/PLAN.md](docs/PLAN.md).

## Play it on your computer

You need [Node](https://nodejs.org) 22.18 or newer, and a browser with WebGL 2 (any current Chrome, Edge or Firefox).

```
git clone https://github.com/munna7862/tidewright.git
cd tidewright
npm ci
npm run dev
```

Then open the address it prints, normally http://localhost:5173.

| Key | |
| --- | --- |
| W A S D or arrows | Walk |
| Mouse | Look (or drag, if the page cannot hide the mouse) |
| Shift | Run |
| Space | Jump |
| E | Do the thing you are looking at; hold it for winches, gates and the barge |
| Q | Change which wheel, seed or dish is in your hand |
| B | Peg out something to build; B again changes what, Q turns it |
| H | Draw a house of your own, piece by piece; 1 to 0, Q or the wheel choose the piece, E puts it up, X takes one away |
| L | Light your lantern, or put it out; with it in hand Q chooses torches, lanterns, lamp posts and fire bowls to set down |
| F | Take out the fishing rod, or put it away |
| I | Names, small or hidden: the row of everything you have along the top |
| V | Whistle for your cycle, or ring its bell |
| C | Change between Tam and Juno |
| Tab | Map and journal |
| Esc | Menu |
| F3 | Frames per second |

On a touch screen your left thumb walks, your right thumb looks around, and you tap the words that appear. It starts on Low there.

If it runs slowly, choose a lower picture quality in the menu; Ultra is for strong graphics cards. The game also draws fewer pixels by itself when frames come late. It saves on its own, in your browser.

A small sailing boat lies at the landing stage in the bay. Look at her and press E to climb in, then W to fill the sail, A and D to steer, and S to slow down. She cannot sail straight into the wind; the oars come out for that. Come alongside and press E to step ashore. The bells at the bay and the quay call her to you. If the tide leaves her dry, hold S to shove her back to the water. There is something to find on the rock out to the south-east.

An axe stands in a chopping block on the beach. With it you can fell any oak, pine or birch: look at the trunk and hold E, then pick up the logs. Vines with yellow flowers climb many of the trees. Pull them down, and twist them into rope at the post by the block. Trees and vines grow back in a day or two, while you are away or asleep.

Every tree you fell leaves two seedlings, which come up with its logs. Press T to take them out, look where the tree should stand and hold E to plant it; Q changes the kind. A young tree that is watered once a day is ready to fell after a day and a half on the island, which is about 36 minutes. Left dry it takes twice as long, and rain waters it. Until it is grown you can dig it up and plant it somewhere else. Whoever comes along with you plants one beside each of yours, and waters those that go dry.

Water runs down from the hills. The Long Fall drops 27 metres into a pool above Lantern Tarn. A smaller stream reaches the sea west of Landing Bay: follow it up from the path to the mill to find Kettle Fall. You can wade both streams, swim in the pools under their falls, and fish in them. In a game saved before they came, they keep clear of everything you had built or planted.

Most of Skerrow is forest: pines on the hill, oaks and birches below them, palms by the sea, tree ferns along the water and scarlet flame trees in the south. Ferns, taro and hibiscus grow under them. Deer and rabbits keep their distance, so walk up slowly. The Picture setting thins the forest on slower computers. In an older save, whatever you had built or planted keeps its clearing.

Four kinds of trees are worth more than their logs. Coconut palms lean over the beaches: knock down the coconuts to eat, and their husks give fibre for rope. Bamboo, bananas and mangoes stand a short walk east of Landing Bay, by the path to the quay, and again along the river. Bamboo goes down in two strokes, grows back in half a day, and its canes do as well as wood for fences, rafters, roofs and fishing rods. Bananas and mangoes can be picked every day without an axe, and the stem of a banana plant is fibre for rope. A piece of fresh fruit makes you quick for a while, and five dishes use them. All four can be planted.

Press B to peg out a house on level ground; Q turns it and E sets the pegs. Until the first piece stands, B can take them up again. It goes up in fourteen pieces, from the ground beams to the bed and hearth, and takes 36 logs and 7 ropes. Stand near it and hold E to put up the next piece. In a finished house you can sleep through a night or a storm. When it is done you can build another somewhere else.

The bed is wide enough for two. When you lie down, whoever comes along with you, or waits in the same house, does too: you see the two of them asleep for a moment, and then it is morning. E hurries it on.

Once a house stands, B also offers a garden, a hen yard, a field and a cow paddock. A garden has eight beds: hold E at a bed to sow it, with Q to choose carrots, cabbages, strawberries or sunflowers. Water it and it grows three times as fast; rain does the same. Hens lay a few eggs a day. After your first picking a wild goat comes to look over the fence, and a carrot or a cabbage wins her over, so that you can milk her. A cat moves in once you have slept in a house. A field has eight long strips for wheat, potatoes and pumpkins. Two sheaves of wheat make a bag of flour at the quern by its gate, and Gannet Mill, once it turns, makes one from every sheaf. The cow gives three jugs of milk a day, and her calf follows her about. Cook any of sixteen dishes at the hearth: a hot meal makes you quicker on your feet for nine island hours.

Boats can be built too, once you have a house. Stand on a beach and press B: a rowing boat takes 10 logs and a rope, and a cutter 28 logs and 8 ropes. When the last piece is in she slides down to the water by herself. The rowing boat needs no wind, turns quickly and fits under the canal bridge. The cutter has two sails and is the fastest. The bells call any of your boats, with Q to choose which.

An old cycle with a second seat stands beside the path at Landing Bay. Press E to climb on: forward pedals, back brakes, left and right steer, and Shift stands on the pedals. Whoever comes along with you sits behind. It rolls fastest on the footpaths, wades shallow streams, and stops at deep water, doors and edges. V whistles for it, wherever you left it.

Smoke stands over the sands east of Landing Bay: a ship lies there, broken in two. Open her crates, and hold E to lift the fallen mast off the door in her hold. Tori, Kira and Lyra come out. Without a house they camp on the beach, and once you have one they walk home with you. They sleep in the loft, and every morning there are logs, a rope and fish by the door, and the garden has been watered.

Juno, Tam, Tori, Kira and Lyra have minds of their own. Each of them remembers what happened and who was there, and tells the others. Each has wishes: something to be given, a place to be taken to, or something to see done. Each makes a plan for the day: to water the garden, mend fences, go down to the shore, help a friend, or walk to the tarn or the mill alone, where you may meet them. In the evening they stand together outside, by a fire bowl if you have set one down. Look at one of them and press E, or Q where E asks for something else, and talk: the number keys, or Q and E, choose what you say. You can ask any of the three to come along for a while. Granted wishes and shared days make them friends. All of this is plain rules and written lines inside the game: no service is asked, and nothing leaves your computer. The lines are in `src/game/voices.ts`.

Two logs and a rope make a pair of fishing rods at any rope post. Press F by open water, look where the float should go and press E to cast. When the float goes under, press E at once and hold it to reel in. Let go whenever the fish runs, or the line parts. Twelve kinds live around Skerrow. Some come only at night, at sunrise and sunset, at low tide or in the rain, and the deep water needs a boat. The journal keeps count and says where to look next. Fish goes into the larder, and cooks well.

Press L for a lantern in your hand. With it lit, Q goes on to lights that you can set down with E: a torch for one piece of wood, a lantern that hangs on a wall or a tree or stands on a floor, a lamp post, and a fire bowl. They come on by themselves at dusk. Look at one of yours with your lantern in hand to take it down again, and you get back what it was made of. Lamps already stand at the landing stage and the quay, the mill's door lamps burn once it is mended, and the posts along the causeway once the great light turns. Candles stand on the tables of your own houses, and the cycle has a lamp.

A ring of stones on the sand near the landing stage is the place for a festival. Hold E there to put up the ground, for 12 logs and 2 ropes. Between six and eleven in the evening you can light the fire, and everybody comes. Look at somebody and press E to dance: step with W A S D or the arrow keys as each sign reaches the ring. Put three kinds of food or more in the pot and fill the bowls, and take paper lanterns from the basket. The fire burns until one in the morning, or for three hours if you light it late. It goes out sooner if you go far away or lie down to sleep. The next one takes 6 logs.

Friendship can grow into more. As Tam you can talk about the two of you with Juno, Tori, Kira or Lyra once you are friends: say something kind, give her what she loves, dance with her at the festival, or sit down together on the bench by Gannet Mill and watch the sun go down. All four are grown women and make up their own minds. Each wants to have shared something with you first, says no for as long as she is not sure, and does not care to be one of two. Any of them may ask you before you ask her, and you can go back to being friends. It never goes further than an embrace.

You are not alone. Juno waves at you when you land. Walk up to her and she comes along: she measures and fells trees, carries logs, pulls down vines, twists rope and hammers on whatever you have begun, so it goes up faster with two. In the garden and the field she waters and picks, and she sows what you leave empty for a while. She brings in the eggs and milks the cow. Look at her and press E to ask her to wait or to come along. Press C to see the island through her eyes, while Tam, the other one, works on beside you. She sails with you too, and fishes beside you when you cast a line. Their names are set in one place, `NAMES` in `src/game/crew.ts`.

A day lasts 24 minutes, and the weather changes every four or so: fair skies, grey ones, rain, fog, and now and then a storm. The journal tells you what is coming.

## Working on it

```
npm test            # checks the island and the rules of the game
npm run typecheck
npm run build       # makes dist/, a folder any web server can serve
npm run smoke       # plays the built game in Chrome for a moment (build first)
npm run shoot       # takes pictures from fixed spots into shots/
npm run map         # draws the island from above into shots/map.png
```

`smoke` and `shoot` need Chrome installed, or `CHROME` set to the path of a Chromium.
