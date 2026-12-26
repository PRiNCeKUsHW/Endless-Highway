# NH∞ Endless Highway

An endless 3D highway racer that runs in the browser. Weave through traffic, earn nitro by passing close, and keep the car in one piece for as long as you can.

It is plain HTML, CSS and JavaScript with Three.js. There is no build step, no server and no account. Every file the game needs is in this repository, so it works offline too.

## Play it

**On your computer:** download this repository (green **Code** button, then **Download ZIP**), unzip it and double-click `index.html`.

**With a local server**, if you prefer one:

```
python -m http.server 8000
```

Then open <http://localhost:8000>.

## Put it online with GitHub Pages

1. Open the repository on GitHub and go to **Settings**, then **Pages**.
2. Under **Build and deployment**, set **Source** to **Deploy from a branch**.
3. Choose the branch **main** and the folder **/ (root)**, then press **Save**.
4. Wait a minute or two and reload that page. GitHub shows the address of your game there.

For this repository the address is <https://princekushw.github.io/Endless-Race/>.

Good to know:

- To use another repository, upload everything here and keep the folders as they are. `index.html` has to be at the top level.
- All paths are relative, so the game also works from a subfolder and on any other static host.
- Keep the empty `.nojekyll` file. It tells GitHub to publish the files exactly as they are.
- After you push a change, wait a minute and reload with Ctrl + F5.

## Controls

| Action | Keyboard | Gamepad | Phone or tablet |
| --- | --- | --- | --- |
| Accelerate | W or Up | Right trigger | Go |
| Brake | S or Down | Left trigger | Brake |
| Steer | A and D, or Left and Right | Left stick | Arrow buttons |
| Nitro | Space | A | Nitro |
| Handbrake, to slide | Shift | B | |
| Change camera | C | Y | Camera button |
| Pause | Esc | Start | Pause button |
| Sound on or off | M | | Settings |

The game pauses by itself when you switch tabs.

## How it works

- **Score** comes from distance, speed, overtakes, slides and, most of all, close passes. Passes in quick succession build a multiplier up to 20.
- **Nitro** fills up when you pass close to traffic. Blue canisters on the road refill it.
- **Coins** lie on the road, and every run also pays out a share of its score. Spend them in the garage.
- **Damage** adds up with every hit and shows on the car. Green crosses on the road repair some of it. The run ends when the body is gone.
- **Stages** go up every 1.5 km, and traffic gets denser the further you go.
- **Weather and time of day** change while you drive. Rain cuts grip and lengthens braking. You can also fix both in the settings.

Traffic keeps left, as in India. Cars, vans, buses, trucks and motorcycles keep their distance, indicate, change lanes and brake for each other.

### Cars

| Car | Class | Power | Top speed | Drive | Price |
| --- | --- | --- | --- | --- | --- |
| Kestrel RS | Sports | 355 hp | 262 km/h | Rear | Yours from the start |
| Brute 427 | Muscle | 516 hp | 284 km/h | Rear | 2,500 |
| Summit GX | SUV | 577 hp | 262 km/h | All | 4,200 |
| Monsoon GT | Sports | 630 hp | 316 km/h | Rear | 8,000 |
| Vesper V10 | Supercar | 691 hp | 334 km/h | All | 16,000 |
| Zenith W16 | Hypercar | 1,502 hp | 412 km/h | All | 36,000 |

Each car has five upgrades with five levels: engine, tyres, brakes, nitro and body.

## If it runs slowly

The game picks a graphics level for your device and then adjusts the resolution to keep the frame rate up. You can choose a level yourself in **Settings**: Low, Medium, High or Ultra.

Many laptops have two graphics chips, and Windows often gives the browser the weaker one. To change that, open Windows **Settings**, **System**, **Display**, **Graphics**, add your browser, set it to **High performance** and restart the browser.

The game needs WebGL 2, which every current version of Chrome, Edge, Firefox and Safari has.

## Files

```
index.html            page, menus and HUD
style.css             all styling
game.js               game loop, controls, cameras, weather, scoring
js/core.js            helpers and saved progress (localStorage)
js/path.js            the endless road, hills, towns, tunnels, bridges
js/physics.js         car data, tyres, engine, gearbox, suspension
js/traffic.js         traffic drivers and collisions
js/shaders.js         sky, fog and lighting shared by every material
js/textures.js        textures, drawn by code while the game loads
js/world.js           land, road, trees, buildings, water
js/cars.js            car bodies, paint, damage, traffic models
js/effects.js         smoke, sparks, rain, skid marks, pickups
js/render.js          reflections, bloom, motion blur, adaptive quality
js/audio.js           engine, tyres, wind, rain and crash sounds
js/ui.js              menus, garage and HUD logic
assets/lib/           Three.js
assets/fonts/         Overpass
assets/music.js       the two music loops
tests/                checks for physics, road and traffic
tools/                the music composer, only needed to change the music
```

### Changing things

- **Cars:** names, prices and performance are in `G.CARS` in `js/physics.js`. Body shapes are in `SHAPES` in `js/cars.js`.
- **Weather:** see `WEATHER` at the top of `game.js`.
- **Music:** open `tools/compose-music.html` in a browser.
- **Tests:** run `node --test "tests/*.test.js"` with Node 20 or newer. The game itself does not need Node.

Progress is saved in the browser with localStorage. **Settings** has a button to erase it.

## Credits

- [Three.js](https://threejs.org) r180, MIT licence (`assets/lib/THREE-LICENSE.txt`)
- [Overpass](https://github.com/RedHatOfficial/Overpass) typeface, SIL Open Font Licence (`assets/fonts/OFL.txt`)

Everything else, including the cars, textures, sounds and music, is made by the code in this repository. The cars are original designs and are not based on any real brand.
