# Chapter navigation

Nine chapters walk through the transit hub. Users step with the rail, arrows, keyboard, scrolling or a deep link.

## Sub-features

- `chapter-next` / `chapter-prev` step with arrows.
- `chapter-rail` jumps from the rail.
- `chapter-deeplink` opens `?chapter=N`.

## How to get to it (user POV)

- Click next/previous chapter.
- Click a chapter in the rail.
- Open `?chapter=N`.

## Driving it with verify-browser

Preconditions:

- The instance passed `doctor.sh`, and `verify-browser.mjs start` has run.

- **Next.** `node $B goto "$URL/"`, wait about 6 s, `node $B shot 01.png`, `node $B click '#btn-next'`, wait 3 s, `node $B shot 02.png`.
- **Deep link.** `node $B goto "$URL/?chapter=3"`.
- **Proof.** screenshots, `node $B aria`, `node $B log`.

## Gotchas

- Wait for camera flights and the loader.
- SwiftShader is slower than a GPU.
