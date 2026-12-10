# Coil Puzzle Studio

Design interlocking jigsaw puzzles in the browser. Start from a preset or import an SVG, choose a tiling, then watch a network of growing springs shape the cuts. Compare runs and export the result as an SVG at the physical size you choose.

## Try it locally

The runnable app is in [docs](docs/). From the repository root, start a local HTTP server with Python 3.

```sh
python3 -m http.server 8000 --directory docs
```

Open [localhost on port 8000](http://localhost:8000/). The browser loads JavaScript modules, workers and artwork over HTTP. All required browser assets are included. You can skip the build step to try the app.

## Publish with GitHub Pages

Upload the contents of this project to the root of a GitHub repository. The app entry point should be `docs/index.html`. Under **Settings → Pages**, choose **Deploy from a branch**, select the branch you uploaded to and the **/docs** folder, then save. See the [GitHub Pages publishing guide](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site) for details.

## Design a puzzle

1. In **Layout**, choose a preset or upload an SVG. Filled shapes define the puzzle area. In your vector editor, use Subtract (evenodd) for holes. Strokes with no fill become fixed cuts. Choose Hexagon, Brick or Voronoi and set the piece size. To place lettering, choose **Add text** and click the puzzle. Drag a field to move it. Choose left, center or right alignment to align each line to the placement point. Letter spacing adds a gap between letters as a percentage of font size (default 0%). Line spacing sets the baseline distance in the same units (default 120%). Liberation Sans is the default. Liberation Serif, Liberation Mono, Carlito and Caladea support **Bold** and **Italic**. Choose **Arial Black** for extra-heavy lettering when installed. Arial, Courier New, Georgia, Times New Roman, Trebuchet MS and Verdana appear when the browser can render them from the device. The letters’ outer and inner outlines become fixed cuts wherever they fall inside the puzzle. **Tile inside letters** is on by default for each field. Turn it off to keep the strokes solid while the openings, such as the middle of an O, still receive tiles.
2. In **Physics**, choose Coil, Dendrite, Amoeba, Maze, Wave, Coral or Matrix. The **Settings** panel lets you change the growth target and forces. **Edit forces** opens the JavaScript.
3. Run the simulation. Use **Kept** to compare with the last completed puzzle. Lock a favorite to keep it through several runs.
4. In **Export**, set the height in millimetres and download the SVG.

The default octopus is generated from the source artwork, a warped brick grid and the Coil solver. At 500 mm tall it uses 20 mm pieces, 60% grid noise, 1.5× noise scale and seed 7. Each free seam grows exponentially at a seeded rate. Half the seams receive an initial bow on average. Rest lengths grow for the first 320 of 596 iterations. The remaining iterations settle the curves under bending, contact and piece-area forces. The reported final edge-length ratio measures the smoothed cuts that go into the SVG. Export height and cut colors can be changed on the finished puzzle.

The eye consists of two fixed pieces separated by the original curved cut. The curved insert in the left tentacle follows the original artwork. Its fixed outer edges enclose ordinary puzzle tiles, so changing the grid changes the cuts inside the insert.

In both **Layout** and **Physics**, type a value and press Enter or leave the field to apply it. Slider endpoints and increments only affect dragging. The numeric field shows the active value, including values outside the track. Iterations must be a positive integer. Extreme settings can take much longer to compute or produce invalid geometry.

## Geometry

- `art.js` reads plain SVG paths and primitive shapes, resolves group transforms, and flattens Béziers. A compound path with an even-odd fill rule can define holes. Use strokes with no fill for internal cuts. The info button next to Upload SVG opens a format guide with a copyable sample, supported elements and file limits. Expand masks, text and references before importing. The octopus preset uses the cleaned silhouette, eight openings, the two-piece eye and fixed interior strokes in `octopus.json`. Uploading the matching original SVG also selects the cleaned geometry.
- `layout.js` generates brick or Voronoi edges, with a triangular point lattice for hexagons. It splits intersections and builds directed edge rings. Tiny clipped fragments merge through movable edges. The target piece size is the square root of nominal area in millimetres. **Grid noise** sets distortion strength. **Noise scale** multiplies the warp wavelengths from 0.5× to 4×, keeping the random site jitter unchanged. A scale of 1× reproduces earlier layouts.
- `physics.js` evolves shared polylines in units of one nominal piece size. The solver grows rest lengths, biases initial bows, uses a signed-symmetric curvature preference and local curvature matching, repels nearby non-neighbors, protects the core of each piece, projects tight angles and rejects crossing moves. Locked vertices stay fixed.
- `worker.js` isolates the layout and simulation from the UI. `finalize.js` smooths shared paths and exports one copy per seam in millimetres. The SVG groups are seams, artwork, and outline. Heights set on the export page rescale the drawing without resimulating it.

All computation and SVG parsing happen in the tab. The most recent completed puzzle or a locked reference persists in this browser via IndexedDB. Open **Kept** to restore or clear it. If storage is unavailable the reference lives only for this tab. Clearance and piece thickness are soft constraints. Inspect the output for narrow necks and check kerf in the cutting software.

## Experimenting with rules

**Edit code** shows the three grid generators plus the shared warp in one JavaScript editor. **Edit forces** shows a full script for each cut style. The master `combine(forces, point, context)` receives each force as a two-component vector and returns a net force for the solver. Edit the weights or add helper functions in the same scope. The solver still rejects crossings and polishes junctions. Apply tests the active script before using it. Restore resets this script and the download icon saves it. Applied code and drafts are kept separately per style.

Coil is the original solver. Dendrite, Amoeba, Maze, Wave, Coral and Matrix interpret [Nervous System’s cuts](https://n-e-r-v-o-u-s.com/blog/?p=9738) using the same shared-edge simulation with different force laws, sampling rates and parameters. The scripts come from `docs/rules.js` and `docs/styles.js`. In Maze and Matrix, set **Body radius** to zero under **Settings** to disable core repulsion. Both presets start with a positive body radius.

Dendrite limits the force pulling branches into shape. Wave follows cubic B-splines and relaxes the final turns under bending and clearance forces.

Matrix uses the same growing springs, bends, curvature matching, body clearance and junction forces as Coil. Free junctions can move. In the last 40% of the run, an extra force gradually favors the horizontal and vertical axes of the canvas. Each segment with displacement `(x, y)` contributes energy `k x² y² / (2 (x² + y²))`, with zero energy at zero length. Its two endpoints receive opposite forces. This leaves the positions of the turns free. Late in the run the solver eases the bend resistance and spring tension to let corners settle. Repulsion and crossing checks stay active.

**Axis alignment** under **Physics → Settings** starts at 14 for Matrix and 0 for other presets. Try 6 for more rounded turns. Higher values also reduce final corner rounding. In **Edit forces**, change `alignmentStrength` to control the timing, `alignment` to change the potential gradient, and `combine` to change how it interacts with the other forces.

![The same patch of 48-piece hexagonal tiling under the previous Matrix preset and two strengths of axis alignment](images/matrix.png)

All three crops use the same 7 × 6 rectangle, 192 mm puzzle height, 32 mm pieces, hexagonal tiling, 20% grid noise, seed 42, 360 iterations and 1× density. The two new runs differ only in axis alignment.

Dendrite, Matrix and Wave reuse the point-to-segment contacts to spread compressed cuts before checking intersections. This correction leaves outlines and fixed artwork in place. It reduces pinching without guaranteeing a minimum width for arbitrary artwork, settings or edited scripts.

The default solver uses a module worker. For explicitly applied edits, `run-code.js` creates an opaque, sandboxed frame with a separate worker, a restrictive content security policy and a message timeout. The worker runs the same engine as the standard solver. Uploading an SVG never runs its scripts. The saved puzzle includes its scripts. Reloading does not run them. Restoring displays the exact stored geometry without recomputing it.

### Keep and compare

The first completed run becomes the reference. Start a second run to compare it with the previous one using linked zoom and pan. Leaving a completed result for a new run makes it the next reference unless the lock is on. A paused or interrupted simulation never replaces the reference. Restore swaps completed results when unlocked. Lock preserves the reference until explicitly unlocked. The preview palettes are Original, Lagoon, Birch and White. Export writes one copy of each cut, independent of the palette.

### Sampling and simulated annealing

The solver builds every movable cut at the requested density before the first iteration and keeps the same points throughout. The sidebar counts fixed and moving samples. Each rod retains at least one segment. For freely buckling Coil, Maze and Matrix cuts, the solver scales bending and curvature matching with the square of the subdivision factor to counteract shorter wavelengths. An implicit one-dimensional Laplacian smooths velocity along dense rods. Final path smoothing after the simulation may add output vertices.

**Simulated annealing** sets the initial temperature as a percentage. Zero is the default. The solver uses Langevin annealing with independent Gaussian force components of standard deviation `.105 * sqrt(T)`. The default schedule is `T = max(0, initialPercent/100) * max(0, 1 - progress/0.8)^2`. The last fifth of the run settles without thermal motion. The grid seed controls a separate random stream so the same settings replay in normal or fast mode. Fixed cuts never move.

In **Edit forces**, change `temperature(progress, initialPercent)` to customize cooling. The master `combine()` uses `forces.annealing` and can read `context.temperature`. In a saved script that predates annealing, add `add(forces.annealing)` inside `combine()` to include that term.

### Junctions

Amoeba uses a half-cosine transition into the first and last fingers. The spring gets the original distance from each segment midpoint to the nearest rod end, so it can reduce excess growth at the junctions. Dense Amoeba curves also ease off the target pattern while they settle.

The angle rule adds torque from a one-sided angular spring at the tangent and a short chord. Its onset is 13 degrees above the chosen target. After smoothing, `polish.js` spreads the three directions where feasible and blends the rotation down each movable cut. It retries with a shorter reach if the adjustment would cross another segment or pinch the branch. The target is soft. Fixed artwork can contain tighter angles.

## Tests and development

Run the geometry and solver tests with a recent version of Node.js. The included bundles let the tests run without installing dependencies.

```sh
node test.mjs
```

To rebuild the geometry utilities, CodeMirror editor and isolated worker after making changes, run these commands in a shell with Node.js and npm installed.

```sh
npm ci
npm run build
npm test
```

The source modules live alongside the browser assets in `docs/`. The build script [scripts/build.sh](scripts/build.sh) generates `docs/vendor.js`, `docs/code-editor.js` and `docs/engine.txt`. Commit the updated bundles with the sources so that GitHub Pages serves the same solver for ordinary runs and custom scripts.

Third-party notices for bundled libraries, icons and fonts are in [docs/licenses.txt](docs/licenses.txt).
