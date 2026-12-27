# NH∞ Endless Highway

An endless 3D highway racer that runs in the browser. Weave through traffic, blast what is in your way with roof guns, dodge the red bombs, earn nitro by passing close, and keep the car in one piece for as long as you can.

It is plain HTML, CSS and JavaScript with Three.js. There is no build step, no server and no account. Every file the game needs is in this repository, so it works offline too.

![Kestrel RS on a forest highway below snowy mountains](assets/screens/day.jpg)

| | |
| --- | --- |
| ![A waterfall beside the road](assets/screens/waterfall.jpg) | ![A town at night in the rain](assets/screens/night-rain.jpg) |
| ![A cable bridge in heavy rain](assets/screens/bridge-storm.jpg) | ![Driving into the sunset](assets/screens/sunset.jpg) |

These pictures were taken on the Ultra level.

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

For this repository the address is <https://princekushw.github.io/Endless-Highway/>.

Good to know:

- To use another repository, upload everything here and keep the folders as they are. `index.html` has to be at the top level.
- All paths are relative, so the game also works from a subfolder and on any other static host.
- Keep the empty `.nojekyll` file. It tells GitHub to publish the files exactly as they are.
- When you change a file, also raise the number after `?v=` in `index.html` everywhere it appears (for example, every `?v=11` becomes `?v=12`). Without that, browsers may keep using the old copy for up to ten minutes. Then push, wait a minute and reload.

## Controls

| Action | Keyboard | Gamepad | Phone or tablet |
| --- | --- | --- | --- |
| Accelerate | W or Up | Right trigger | Go |
| Brake | S or Down | Left trigger | Brake |
| Steer | A and D, or Left and Right | Left stick | Arrow buttons |
| Nitro | Space | A | Nitro |
| Fire | F, J or left click | Right bumper | Fire |
| Change gun | Q or E, or 1 to 4 | X or left bumper | Tap the gun's name |
| Handbrake, to slide | Shift | B | |
| Change camera | C | Y | Camera button |
| Pause | Esc | Start | Pause button |
| Full screen | F11, or the button beside the camera button | | Button beside the camera button |
| Sound on or off | M | | Settings |

The game pauses by itself when you switch tabs. On a phone you can slide your thumb from one button to the next without lifting it, and Nitro and Fire also keep the car accelerating. If a phone does not show the full screen button (iPhones do not allow it), use **Share**, then **Add to Home Screen**, and start the game from there.

## How it works

- **Score** comes from distance, speed, overtakes, slides and, most of all, close passes and destroyed vehicles. Doing several in quick succession builds a multiplier up to 20.
- **Nitro** fills up when you pass close to traffic. Blue canisters on the road refill it.
- **Guns** aim by themselves at what is ahead of your bonnet; brackets show the target and its health. **Auto fire** in the settings pulls the trigger for you. Green ammo boxes on the road refill the guns that can run out.
- **Red bombs** lie on the road from 750 m on. A red sign and a red stripe show the lane from far away, and one lane is always free. Change lane, or shoot the bomb.
- **Red cars** attack from 1 km on. Rammers come up beside you, flash and swerve into you: brake or shoot ahead to make them miss. Gunners get in front and paint a red line on the road before they fire along it: get out of the line. Your gun turns to them by itself, and each has a health bar.
- **The boss truck** blocks the road at every third stage. It rolls bombs out of the back, with one lane always free, and fires along a red line. Below 40% health it attacks faster. Beat it for coins, ammo and repairs; after about two minutes it gets away.
- **Coins** lie on the road, and every run also pays out a share of its score. Spend them in the garage.
- **Damage** adds up with every hit and shows on the car. Green crosses on the road repair some of it. The body also mends itself slowly once nothing has hit you for four seconds (Auto heal in the settings). The run ends when the body is gone.
- **Stages** go up every 1.5 km, and traffic gets denser the further you go.
- **Weather and time of day** change while you drive. Rain cuts grip and lengthens braking. You can also fix both in the settings.

Traffic keeps left, as in India. Cars, vans, buses, trucks and motorcycles keep their distance, change lanes and brake for each other. Before one of them moves over, it flashes its indicator three times on that side, so watch for the amber lamp.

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

### Guns

| Gun | Good for | Ammo | Price |
| --- | --- | --- | --- |
| Machine gun | Everything. Overheats if you hold the trigger too long | No limit | Yours from the start |
| Scatter gun | Close range | 30 | 1,200 |
| Cannon | Long range and big vehicles | 32 | 3,500 |
| Rockets | Home in, and blow up what is nearby too | 8 | 8,000 |

You carry every gun you own. Each has five levels of extra damage, bought under **Guns** in the garage.

![The garage](assets/screens/garage.jpg)

## If it runs slowly

The game picks a graphics level for your device and aims for 60 frames per second. When the computer cannot keep up, it lowers the resolution first and then switches off the most expensive effects. Both come back when there is power to spare. You can also choose a level yourself in **Settings**: Low, Medium, High or Ultra.

A laptop on battery is much slower than one that is plugged in, so connect the charger.

Many laptops have two graphics chips, and Windows often gives the browser the weaker one. To change that, open Windows **Settings**, **System**, **Display**, **Graphics**, add your browser, set it to **High performance** and restart the browser.

The game needs WebGL 2, which every current version of Chrome, Edge, Firefox and Safari has. So far it has been tested in Edge on Windows, including at phone sizes with simulated touch. It has not been tried on Firefox, Safari or a real phone yet.

## Files

```
index.html            page, menus and HUD
style.css             all styling
game.js               game loop, controls, cameras, weather, scoring
js/core.js            helpers and saved progress (localStorage)
js/path.js            the endless road, hills, towns, tunnels, bridges
js/physics.js         car data, tyres, engine, gearbox, suspension
js/traffic.js         traffic drivers and collisions
js/combat.js          guns, bombs and explosions: the rules
js/rivals.js          the red cars: how they chase, ram and shoot
js/shaders.js         sky, fog and lighting shared by every material
js/textures.js        textures, drawn by code while the game loads
js/world.js           land, road, trees, buildings, water
js/cars.js            car bodies, paint, damage, traffic models
js/arms.js            guns, bullets and bombs: how they look
js/effects.js         fire, smoke, sparks, rain, skid marks, pickups
js/render.js          reflections, bloom, motion blur, adaptive quality
js/audio.js           engine, tyres, wind, rain, gun and crash sounds
js/ui.js              menus, garage and HUD logic
assets/lib/           Three.js
assets/fonts/         Overpass
assets/menu/          ten menu songs; a different one plays each time the game opens
assets/music.js       the driving music, and a spare menu tune
assets/sounds.js      recorded guns, explosion and bullet hits
assets/screens/       the pictures on this page
tests/                checks for physics, road, traffic, guns, red cars and automatic quality
tools/                the music composer, only needed to change the music
```

### Changing things

- **Cars:** names, prices and performance are in `G.CARS` in `js/physics.js`. Body shapes are in `SHAPES` in `js/cars.js`.
- **Guns:** prices, damage and range are in `G.GUNS` in `js/combat.js`. How much each vehicle takes is `hp` in `js/traffic.js`.
- **Weather:** see `WEATHER` at the top of `game.js`.
- **Music:** the menu songs are listed in `G.SONGS` in `js/audio.js`. For the driving music, open `tools/compose-music.html` in a browser.
- **Tests:** run `node --test "tests/*.test.js"` with Node 20 or newer. The game itself does not need Node.

Progress is saved in the browser with localStorage. **Settings** has a button to erase it.

## Credits

- [Three.js](https://threejs.org) r180, MIT licence (`assets/lib/THREE-LICENSE.txt`)
- [Overpass](https://github.com/RedHatOfficial/Overpass) typeface, SIL Open Font Licence (`assets/fonts/OFL.txt`)
- Guns, explosion and bullet hits (`assets/sounds.js`): CC0 recordings from freesound.org, trimmed: [machine gun](https://freesound.org/s/212601/) by pgi, [shotgun](https://freesound.org/s/473846/) by LilMati, [tank](https://freesound.org/s/239135/) by qubodup, [RPG](https://freesound.org/s/249298/) by klangfabrik, [explosion](https://freesound.org/s/563010/) by florianreichelt, [bullet hit](https://freesound.org/s/267893/) by coolguy244e

- Menu songs (`assets/menu/`): CC0, some shortened to a loop: [Goth/Emo Type Beat](https://freesound.org/s/437522/) by YellowTree, [Phonk Song](https://freesound.org/s/704410/) by Seth_Makes_Sounds, [Vintage Trap Beat](https://freesound.org/s/519491/) by Teacoma, [Cyberpunk Beat](https://freesound.org/s/525290/) by Disquantic, [Trance / trap / electronic](https://opengameart.org/content/trance-trap-electronic-237) by Dizzy Crow, [Anti Matter Magic and Currents](https://opengameart.org/content/t-t-free-cyberpunk-pack) by tricksntraps, [Cyberpunk Moonlight Sonata](https://opengameart.org/content/cyberpunk-moonlight-sonata) by Joth, [Chase](https://opengameart.org/content/chase-2) by Adiutorium, [Hunter-class Lifeform](https://opengameart.org/content/hunter-class-lifeform) by vitalezzz

Everything else, including the cars, textures, other sounds and driving music, is made by the code in this repository. The cars are original designs and are not based on any real brand.
