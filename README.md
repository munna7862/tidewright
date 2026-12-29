# Tidewright

An open-world island to explore on foot, in your browser. Skerrow has hills, a mountain tarn, a river, pine woods and cliffs, and three great machines that have stopped: a windmill, a lighthouse and a canal lock. You are the new tidewright. Get them working again.

Everything in it is made in code: the land, the trees, the sea, the sky and the sound. There are no downloaded models, pictures or recordings.

**Status:** being built. The plan, and what is done so far, is in [docs/PLAN.md](docs/PLAN.md).

## Working on it

You need Node 22.18 or newer.

```
npm ci
npm test            # checks the island and the rules of the game
npm run typecheck
npm run map         # draws the island from above into shots/map.png
```
