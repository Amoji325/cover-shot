# Cover Shot

Frame anything with your hands, and whatever is inside turns into an album cover, live.

**[Try it](https://amoji325.github.io/cover-shot/)** (you need a webcam)

![The start page, with a drifting frame and the five looks](docs/start.png)

## Using it

1. Turn on the camera. The video never leaves your device.
2. Make an L with each hand and hold them at opposite corners, like a film director. Two hands side by side works too.
3. Hold still for a second to save the cover.
4. Drop your hands and make a new frame to get the next look, or pick one look to keep.

You can type your own title and artist. Saved covers are 1200 by 1200 JPEGs.

## How it works

| Step | Where |
| --- | --- |
| [MediaPipe Hands](https://www.npmjs.com/package/@mediapipe/hands), a model from Google, finds 21 points on each hand. It runs in the browser. | `src/hands.ts` |
| Geometry turns two thumbs and two index fingers into four corners. It handles both poses, tilted hands and relaxed fingers. | `src/frame.ts` |
| A smoothing filter keeps the frame steady when your hands shake and quick when they move. | `follow` in `src/frame.ts` |
| A WebGL shader repaints every pixel inside the frame. Each look is its own function. | `src/looks.ts` |
| To save, the same shader runs through the reverse of the perspective transform, so a tilted frame comes out as a flat square. | `src/stage.ts` |

## The looks

- **2 AM**: teal shadows, coral glow, heavy grain
- **First Snow**: cold, pale and mostly empty
- **Cassette**: faded color, light leaks, a spine down the side
- **Two Ink**: halftone dots in two slightly misaligned colors
- **Contact Sheet**: nine frames from one roll of film

## Limits

- It needs both hands in view, and it has trouble when fingers point straight at the camera.
- Low light makes the hand tracker less reliable.

## Running it yourself

```sh
npm install
npm run dev
npm test
```

Built by Amogh Belur with Claude Code. MIT license.
