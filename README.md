# Cover Shot

Frame anything with your hands and it becomes a live window with its own look. Pinch the windows to move, resize or throw them away, then save the collage as a picture or a short clip.

**[Try it](https://amoji325.github.io/cover-shot/)** (you need a webcam)

![The start page: a drawn person waving, surrounded by windows with different looks](docs/start.png)

## Using it

| Do this | To |
| --- | --- |
| Hold two Ls at opposite corners, or side by side, and keep still | Make a window |
| Pinch a window and drag | Move it |
| Pinch it with both hands | Resize or turn it |
| Let go while your hand is moving fast | Throw it away |

A mouse, a finger and the keyboard work too. The video never leaves your device.

## How it works

1. **Three trackers find you.** [MediaPipe](https://github.com/google-ai-edge/mediapipe) models from Google mark 21 points on each hand, 33 on your body and 468 on your face. Hands are checked on every pass. The body and face trackers load only when a look needs them, and take turns, so the picture stays smooth. See `src/trackers.ts`.
2. **Geometry turns points into gestures.** Two Ls make a rectangle. Two close fingertips make a pinch, measured against the size of your palm so it works at any distance. The point where a pinch starts is tighter than the point where it ends, which stops it flickering. See `src/frame.ts` and `src/gestures.ts`.
3. **The collage keeps track of the windows.** Order, grips, throws and undo live in one place that knows nothing about cameras or hands, so it can be tested on its own. See `src/collage.ts`.
4. **A shader repaints each window.** Every pixel goes through that window's look on the graphics chip. Diagram and Normal Map find edges with the Sobel operator, the same one OpenCV uses. See `src/looks.ts` and `src/stage.ts`.
5. **Some looks draw on top.** Motion Capture draws a skeleton, Wireframe joins the face points into lit 3D triangles, and Diagram places labels so they never overlap. See `src/drawings.ts`.

## The looks

Dark Grain, Motion Capture, Diagram, Normal Map, Wireframe, 2 AM, Two Ink, Cassette, First Snow and Contact Sheet.

## Tests

```sh
npm install
npm test
npm run dev
```

The tests feed made-up hands through the real gesture code: slow pinches, shaky pinches, fists, hands that vanish mid-throw, and a tracker that only manages 6 looks a second.

## Limits

- It needs a fairly recent laptop. More windows, and looks that track your body or face, need more power.
- Dim light and fingers pointing straight at the camera make the hand tracker less reliable.
- It follows one person at a time.

## Credits

Built by Amogh Belur with Claude Code. The idea of stacking live, hand-made windows comes from the TouchDesigner work of [wxll.hx](https://www.instagram.com/wxll.hx/). The code and looks here are original. MIT license.
