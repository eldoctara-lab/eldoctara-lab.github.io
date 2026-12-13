# Dusk Street — 30 second slice

A one-street vertical slice built to test one thing: does it *feel* right?
Walk to the car, get in, drive, get out.

## Run it
Any static file server (ES modules do not load from file://):

    cd gta-slice && python3 -m http.server 8080
    open http://localhost:8080/

## Controls
- Desktop: W A S D / arrows, Shift run, Space handbrake, E get in / out, drag to look.
- Phone: left stick to move or steer, drag the right side to look, buttons for ENTER / RUN / BRAKE.

## What is in it
- `src/world.js` — dusk sky shader, procedural asphalt / concrete / facade textures, buildings with
  lit windows and shopfronts, street lamps (4 real point lights re-homed to the nearest lamps),
  props, a side street, traffic light. Geometry merged into a few draw calls.
- `src/car.js` — extruded-profile coupe, arcade physics with speed-dependent steering, lateral slip,
  body roll / pitch, brake lights, headlight beam, collision against buildings.
- `src/player.js` — humanoid with a knee-bending walk cycle, camera-relative movement.
- `src/camera.js` — spring chase camera in the car, orbit camera on foot, camera collision.
- `src/input.js` — keyboard + multitouch (stick, buttons, look drag).
- `src/audio.js` — engine, wind, tyre squeal, footsteps, door: all synthesised, no audio files.
- `vendor/three.module.js` + `vendor/three.core.js` — three.js r180, MIT licence.

Everything is generated in code: no third-party models, textures or audio, so there is nothing to
license beyond three.js itself (MIT, see vendor/).
