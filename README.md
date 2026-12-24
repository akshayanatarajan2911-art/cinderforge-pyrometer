# Cinderforge Pyrometer

An arcade forge-balancing game built with **HTML5 Canvas**, **CSS3**, **vanilla JavaScript**, and a procedural **Web Audio API** sound engine.

## How to Play
Keep the molten ingot inside the glowing **target zone** on the pyrometer bar to fill its **Temper Gauge**.
- **Pump Bellows (Heat):** Hold `W`, `↑`, `Space`, or left-click on the canvas.
- **Steam Vent (Cool):** Hold `S`, `↓`, or right-click on the canvas.
- **Anvil Strike (Bonus):** Press `F` or `Enter` once Temper reaches **80%+** for a **PERFECT!** bonus multiplier.
- **Pause / Mute:** `P` (or `Esc`) and `M`.

Don't let the ingot freeze at `0°C` or melt down at `1200°C` — shattering all 3 crucibles ends the run!

## Project Structure
```text
cinderforge pyrometer/
├── index.html              # Main page, HUD, overlays, canvas host
├── styles/
│   └── main.css            # Responsive dark-forge styling & controls
├── scripts/
│   ├── audio.js            # Procedural Web Audio synthesizer (no external deps)
│   ├── entities.js         # Particles, shockwaves, and floating text
│   ├── game.js             # Physics, alloys, heat loop, and Canvas renderer
│   └── main.js             # Input bindings, HUD sync, and game startup
├── assets/
│   ├── images/
│   │   ├── favicon.svg     # Browser tab flame icon
│   │   └── forge-crest.svg # Cinderforge emblem
│   └── sounds/
│       └── README.md       # Audio engine notes & custom SFX guide
└── README.md
```

## Running the Game
Open `index.html` directly in any modern browser — no build step or server required!
