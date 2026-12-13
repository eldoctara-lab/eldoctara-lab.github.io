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

## Assets and licences

- **three.js r180** — MIT (vendored in `vendor/`).
- **Character models and mocap clips** — `assets/civilian.glb` and `assets/character.glb` come from
  the three.js example assets (originally Mixamo characters: Michelle and the Soldier), taken from
  the mrdoob/three.js repository. Mixamo assets are free to use in games; the copies here come from
  that MIT-licensed repository.
- **Street, car, city, UI** — built in code for this prototype. No third-party models or textures.
- **Audio** — synthesised in the browser with WebAudio. No audio files.
- **Sedan** — `assets/sedan.glb` from the CC0 "Car Kit" (Kenney), licence CC0 1.0, embedded in the file.
