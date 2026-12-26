# Language switching

UI text is available in English, Chinese and Malay.

## Sub-features

- `lang-deeplink` `?lang=zh` / `?lang=ms`.

## How to get to it (user POV)

- Open `?lang=zh` or `?lang=ms`.
- Use the language control.

## Driving it with verify-browser

Preconditions:

- The instance passed `doctor.sh`, and `verify-browser.mjs start` has run.

- **Chinese.** `node $B goto "$URL/?lang=zh"`, wait 6 s, read `document.documentElement.lang`.
- **Proof.** screenshot and `lang`.

## Gotchas

- Saved language in localStorage can override defaults; pass `?lang=`.
