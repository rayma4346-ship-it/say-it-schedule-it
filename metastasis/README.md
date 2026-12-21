# Metastasis (prototype)

A 2D top-down roguelike for the browser. You steer a colony of cancer cells through the body while the immune system hunts you.

**Play:** open `index.html` in a browser. There is nothing to install or build.
**Controls:** WASD or arrow keys to move, 1/2/3 to choose a mutation, P or Esc to pause, M for sound. On a touch screen, drag to move.

This folder is separate from the scheduling app in the rest of the repository.

## Design

- **Colony.** Every cell has its own health and fires by itself. When the last cell dies, the run ends.
- **Glucose** pays for upkeep and division. At zero, cells starve. **XP** comes from glucose and dead immune cells.
- **Low oxygen** caps the colony at 10 cells. VEGF raises the cap.
- **Map.** The epidermis has UV light and little food. The dermis has blood vessels and more food, but 25% bigger immune waves. Crossing the basement membrane is slow.
- **Boss** at 4:00: a Langerhans cell. UV hurts it, so lure it into the light.

### Where fun beat accuracy

- Real Langerhans cells travel to a lymph node to activate T cells. Here they summon them on the spot.
- Birbeck granules are real and racket-shaped, but they are not thrown at anything.
- Cancer cells do acidify their surroundings, but they don't shoot acid.
- Mutations here come minutes apart. In a body, it takes years.

## Adding content

| To add | Edit |
|---|---|
| Enemy | `data/enemies.js`, with a behaviour in `src/behaviours.js` and a drawing in `src/sprites.js` |
| Boss | `data/bosses.js`, same as above |
| Mutation or synergy | `data/mutations.js`. Usually nothing else, if it changes existing stats (listed in `src/colony.js`) |
| Stage | `data/stages.js`, plus a map and hazards (see `src/stage-skin.js`) and a painter in `src/painters/` |

New script files also need a `<script>` line in `index.html`. `src/main.js` starts the skin stage directly, so a second stage also needs a way to move between stages.

## Checking balance

`node tools/sim.js [runs] [bot]` plays full runs without graphics and prints win rates, causes of death and results per mutation. `forager` plays carefully, `beginner` plays sloppily, and `idle` never moves.
