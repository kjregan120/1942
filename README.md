# Coral Squadron

An original arcade vertical-scrolling shooter in plain HTML, CSS and JavaScript. It has no build tools and no dependencies.

Take off from an aircraft carrier, shoot down enemy squadrons, gunboats and heavy bombers over a bright tropical sea, beat the giant bomber boss, then land back on the carrier. You can play with a keyboard, mouse, gamepad or touch, on desktop or phone, in a window or full screen.

## Play it

- **One file:** `dist/coral-squadron.html` is the whole game in a single self-contained file. Open it in a browser, or embed it in a site, for example in an `<iframe>` with `allow="fullscreen"`.
- **From source:** serve the folder with any static web server and open `index.html`:

  ```
  python -m http.server 8000
  ```

  Then go to http://localhost:8000. The source uses JavaScript modules, which browsers won't load straight from disk, so `index.html` needs a server. The single file doesn't.

## Controls

| Action | Keyboard | Touch | Gamepad |
| --- | --- | --- | --- |
| Fly | Arrows or WASD | Drag anywhere | Left stick or D-pad |
| Fire | Space or Z (hold) | Automatic | A or right trigger |
| Roll (dodge) | Shift or X | Roll button | B or right bumper |
| Bomb | C | Bomb button | X or left bumper |
| Pause | P or Esc | Pause button | Start |
| Sound / full screen | M / F | Corner buttons | |

With a mouse, hold the button and drag to fly and fire.

Shoot down a whole gold squadron to make a power-up drop: **P** stronger guns, **W** wingmen, **S** shield, **B** extra bomb.

## How the code is organised

The game logic never draws anything, so the 2D renderer can be swapped for a 3D one later without touching the rules.

```
index.html, css/style.css   page, HUD and menus
js/main.js                  wires everything together; fixed 60 Hz simulation, interpolated drawing
js/core/                    game rules and simulation (world units, x/y plus altitude z)
js/levels/stage1.js         the stage as data: a timeline of enemy waves
js/render2d/                Canvas 2D renderer and sprites drawn in code
js/input/                   keyboard, mouse, touch and gamepad turned into one set of intentions
js/audio/                   sound effects and music made with the Web Audio API (no audio files)
tools/bundle.mjs            builds dist/coral-squadron.html
```

After editing the source, rebuild the single file with Node (no npm packages needed):

```
node tools/bundle.mjs
```

## License

MIT. See [LICENSE](LICENSE).
