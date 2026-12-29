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
| Esc | Free the mouse |

If it runs slowly, add `?quality=medium` or `?quality=low` to the address. `?quality=ultra` is for strong graphics cards. The game also draws fewer pixels by itself when frames come late.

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
