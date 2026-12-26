# Godrej Meridien 4BHK walkthrough

An interactive 3D model of the empty 4BHK + utility flat (Sector 106, Gurugram). Runs in any modern browser, phone or computer. No build step and no server code.

## Controls

| | Phone | Computer |
|---|---|---|
| Walk | thumb stick, or tap the floor | W A S D or arrow keys, or click the floor (Shift = faster) |
| Look | drag | drag |
| Doors | tap | click |
| Jump to a spot | tap the small plan | click the small plan |

The toolbar has a room list and guided tour, morning / afternoon / evening light, wall colours, a wall-to-wall measuring tool and an overview from above.

## Publish on GitHub Pages

Repository **Settings > Pages > Build and deployment > Deploy from a branch**, choose `main` and `/ (root)`, then save. The site appears at `https://<username>.github.io/<repository>/` after a minute or two.

To try it on a computer, run `python3 -m http.server` in this folder and open `http://localhost:8000` (opening `index.html` directly will not work).

## What is exact and what is assumed

- **From the floor plan:** walls, doors, windows, balconies, ducts, counters and sanitary fittings, traced from the 4BHK + Utility plan. Expect the model to be within about 5% of the flat. Room labels show the plan's printed sizes. Measure on site before ordering anything.
- **From the project's RERA filing:** marble in living and dining, laminated wood in bedrooms, anti-skid tiles in toilets and balconies, 7 ft toilet tiling, granite counters, tiling 2 ft above the kitchen counter, metal balcony railings, no wardrobes.
- **Estimated:** 2.85 m ceilings. The project's environmental clearance letter gives a maximum height of 107.35 m for ground + 34 floors, about 3.07 m per storey including slab and flooring. No published ceiling height was found.
- **Assumed:** 2.1 m doors, 2.4 m toilet ceilings, colours and patterns, railing design, hob and chimney model, ceiling lights, and everything outside the flat. The view starts at the 6th floor.
- **Sun direction** follows the plan's north arrow: the big balconies face north-east.

## Changing the model

`tools/plan.py` holds every dimension. Edit it and run `tools/bake.sh` (needs Python with numpy and OpenCV, plus gcc) to rebuild the geometry and lighting. The website itself is `index.html`, `app.js`, `shaders.js` and `style.css`.

Unofficial. Not affiliated with Godrej Properties. 3D drawing uses [three.js](https://threejs.org) (MIT licence).
