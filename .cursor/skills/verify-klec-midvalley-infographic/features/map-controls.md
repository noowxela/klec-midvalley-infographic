# Map-only mode, trains and theme

Controls hide panels, toggle trains and switch theme.

## Sub-features

- `map-only` hides panels.
- `trains-toggle` toggles trains.
- `theme-toggle` switches theme.

## How to get to it (user POV)

- Click map only or press `M`.
- Click the trains icon.
- Click dark/light.

## Driving it with verify-browser

Preconditions:

- The instance passed `doctor.sh`, and `verify-browser.mjs start` has run.

- **Map only.** `node $B click '#btn-maponly'`; `aria-pressed` becomes `true`.
- **Proof.** `node $B aria` and screenshots.

## Gotchas

- On narrow viewports controls move into a more menu.
