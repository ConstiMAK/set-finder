# Set Finder

Small private web app: take a photo of 12 cards from the card game *Set*, find all Sets and highlight them in the photo. For the owner and friends via link. Keep it small.

Status: version 1 is done and live at https://set-finder.schafkopf.workers.dev (confirmed by the owner on their phone, 2026-12-26).

Code: Set logic in `src/set.ts`, card detection in `src/detect.ts` (runs in `src/detect.worker.ts`), card correction in `src/card-editor.ts`, drawn symbols in `src/card-symbol.ts`, page in `src/main.ts`.

Commands: `npm run dev`, `npm test`, `npm run build` (includes type check).

## Game rules

- 81 unique cards, one for each combination of four features with three values each:
  - Number: 1, 2, 3
  - Shape: diamond, oval, squiggle
  - Color: red, green, purple
  - Shading: solid, striped, open
- Three cards form a Set if **each** feature is either the same on all three or different on all three. If exactly two cards share a value, it is not a Set.
- 12 cards are laid out. If they contain no Set, 3 more are added, repeatedly if needed.
- A card can belong to several Sets. 12 cards have 220 possible triples, so brute force is fine.

## Version 1

1. A large photo button (camera or file upload) that says 12 cards are expected.
2. Detection runs in the browser. The photo never leaves the device.
3. The result shows the photo, the number of cards detected and the total number of Sets, but not yet which cards form them, so that the user can keep searching. After tapping "Sets anzeigen", the user steps through the Sets one at a time, with the current one highlighted.
4. A small badge on every card shows what was detected: the number and one symbol with its shape, color and shading. Mistakes stand out without tapping anything.
5. Tapping a card lets the user correct its features or remove a false detection. Sets are then recalculated.

Behavior at the edges:

- Always take the 12 best card candidates. Keep the 12 in a single constant so that a 12/15/18 choice can be added later.
- Fewer than 12 found: still show the Sets among them, with a clear notice ("Nur 11 von 12 Karten erkannt") and a button for a new photo. Missing cards cannot be added by hand.
- Known limitation: with 15 cards on the table, 3 are ignored, so "no Set" can be wrong.

Supported photos: classic edition, cards fully visible and not overlapping, on a darker, mostly plain surface. Slightly angled photos and rotated cards must work. The reference setup is the owner's wooden table under lamp light, including soft shadows; daylight, other surfaces and glare are only tested with artificially changed photos.

Out of scope: video, other editions, more than 12 cards, offline mode/PWA, accounts, database, backend.

## Tech

- TypeScript and Vite, no UI framework. Vitest for tests.
- OpenCV.js (e.g. `@techstark/opencv-js`) with classical image processing: find card outlines, correct perspective, then measure number, shape, color and shading. The library is large, so load it without blocking the UI.
- If one step proves unreliable on the test photos, replace only that step with a small model.
- Keep Set logic, detection and UI separate. Set logic must not depend on OpenCV or the DOM.
- Hosting: Cloudflare Workers with static assets only (`wrangler.jsonc`), connected to the public GitHub repo `ConstiMAK/set-finder`. Every push to `main` deploys.

## Conventions

- UI text in German; code, comments and commits in English.
- Mobile first (Safari and Chrome). Desktop should work but is not optimized.
- Simple, plain design.
- The repo is public: no secrets, and test photos show only cards and table.

## Test photos and definition of done

- 14 phone photos of the owner's wooden table under lamp light, covering all 81 cards. No further photos are planned.
- They live in `test-photos/` with `labels.txt` (drafted by Claude, spot-checked by the owner). The folder is git-ignored because the originals may contain location data.
- `src/detect.test.ts` reads scaled copies from `test-photos/prepared/` and is skipped without the photos. It also changes some photos (grayish table, glare, cards at the photo edge) to imitate other phones. Create a copy with `sips -s format png -Z 1600 IMG_1234.HEIC --out prepared/IMG_1234.png`.
- Criteria for version 1 (met; keep them met when changing detection), on supported photos:
  - at least 9 of 10 test photos have all cards right without correction, and
  - the result appears in under 3 seconds on the owner's phone, not counting the first load.
