# Tech notes — things that bit us

1. **Borrowing mocap clips between Mixamo rigs.** Soldier.glb and Michelle.glb both use
   `mixamorig:` bone names, so clips transfer — but only the **rotation** tracks.
   Keep tracks ending in `.quaternion` and drop the `.position` tracks, otherwise the
   borrowed rig's root scale flings the character out of frame.
2. **Embedded lights in downloaded models.** Michelle.glb ships a light; adding it to the
   scene blows out the whole street. Strip every `isLight` node after load.
3. **Skinned meshes and frustum culling.** Set `frustumCulled = false` on the character's
   meshes, or a skinned model can vanish when its bind-pose bounds leave the frustum.
4. **Model facing.** Both models face -Z, the game's forward is +Z, so the model root gets
   `rotation.y = Math.PI`.
5. **Shadow map size on mobile.** 512 blew out the frame on a mobile-class renderer; 1024
   is the floor.
6. **GitHub web editor** chokes on files over ~90 KB (fill times out). Push with git instead.
7. **Compressed glTF.** The Kenney sedan uses EXT_meshopt_compression; GLTFLoader needs
   `loader.setMeshoptDecoder(MeshoptDecoder)` or it fails with "setMeshoptDecoder must be called".

## Night bloom (post-processing)
- Bloom needs the addon files vendored under `vendor/addons/postprocessing/` + `vendor/addons/shaders/`
  (EffectComposer, Pass, ShaderPass, MaskPass, RenderPass, UnrealBloomPass, OutputPass, CopyShader,
  LuminosityHighPassShader, OutputShader) from three@0.180.0. They import `three` bare, so the existing
  importmap resolves them.
- With a composer the renderer stops tone mapping into the drawing buffer (three only tone maps when
  rendering to the screen), so `OutputPass` must be the last pass or the image stays washed out.
- Bloom threshold is the thing to tune, not strength. Anything at/above threshold blooms, and the sky
  shader is bright: threshold 0.6-0.85 made the whole frame milky and blew the sun disc into a white blob.
  1.8 with strength 0.85 / radius 0.40 keeps the sun as a warm glare and only blooms real emitters
  (street lamps, neon shopfronts, brake bars at emissiveIntensity 4.2).
- Bloom is switched off with quality=low, since it costs a second full-screen chain on phones.
- Tuning shortcut: `?bloom=<strength>,<radius>,<threshold>` overrides the pass for a single load.

## Car paint reflections
- The CC0 Kenney sedan ships one matte atlas material (`colormap`, metallicFactor 0) for body and wheels.
  Metalness on the material is the only thing that makes the sky/lamps reflect, so the body meshes are
  re-materialised to MeshPhysicalMaterial (metalness 0.5, roughness 0.28, clearcoat 1.0) keeping the
  atlas as `map`; wheel meshes are skipped by name so the rubber stays matte.
- `scene.environment` is a PMREM of the sky shader itself (world.js), so reflections cost no extra asset.

## Headlights and specular glare
- The headlight `SpotLight` used to hang under the procedural body group. Hiding that group once the sedan
  loaded also killed the light, so the road ahead went dark. It now hangs off the car group.
- Bright specular on glossy paint plus bloom blows out into a white blob (it survives with the beam off,
  so check that before blaming the light). Metalness 0.42 / roughness 0.36 / clearcoat 0.55 /
  envMapIntensity 0.95 keeps the reflection without the glare.
- Debug query params kept for tuning: `?bloom=s,r,t`, `?beam=<intensity>`, `?nobeam=1`.

## Graphics pass (props, shadows, presets)
- Traffic lights and street signs are merged geometry with one emissive lens each (emissiveIntensity 3.4
  so bloom picks them up). They sit near the spawn (z = 18 and 30..-6) so they are in frame immediately.
- Shadow map resolution now follows the quality preset (high 2048 / medium 1024 / low off). Resizing a
  shadow map at runtime needs the old map disposed and set to null or three keeps the old resolution.
- Raising the sun much past 2.6 washes the glossy car paint with a warm specular from behind; 2.6 with
  hemi 0.8 / fill 0.45 keeps the contrast without the bloom-out.

## Pedestrians and contact shadows
- `src/peds.js` clones the rigged civilian with `SkeletonUtils.clone`, tints each clone's materials, normalises
  height to 1.75 m, and plays the borrowed `Walk` clip (quaternion tracks only). They walk four sidewalk lanes
  and wrap at z = ±130. Mobile gets 4, desktop 7.
- `makeContactShadow` is a canvas radial-gradient plane under the car, the player and each ped: it grounds
  things without another shadow map and costs one transparent quad.
- A clamp ShaderPass sits between the scene and the bloom pass: a stray NaN/Inf HDR pixel used to smear the
  whole frame white once bloom blurred it. NaN fails `<= uMax`, so it is zeroed before the blur.

## Known issue: intermittent dark/white captures
- In the headless capture browser roughly 1 in 3-5 loads renders with no lighting at all (only emissive
  surfaces), and toggling the sun, hemi and env map in that state changes nothing, so the light uniforms are
  dead for the whole session. Same code, same light state on good runs. Not reproduced deterministically and
  not yet diagnosed; suspect the software GL (swiftshader) program cache rather than the scene graph.
  Check the live page in a real browser before blaming the build.

## The "sun went out" / white-flash bug (fixed)
- Symptom: on roughly 1 load in 3-4 the whole scene rendered with no lighting at all (only emissive
  surfaces), and toggling the sun, hemi and env map in that state changed nothing. The other failure shape
  was a fully white frame. `renderer.render(scene, camera)` bypassing the composer was always correct, so
  the scene graph and lights were fine and the post chain was amplifying a poisoned buffer.
- Cause: a single non-finite light value (intensity/position/target) poisons the entire lighting sum in the
  shader, so every lit surface comes out NaN. The bloom pass then smeared it over the frame (white), and the
  HDR clamp pass turned it into black - which is why it looked like "no lights".
- Fix: `sanitizeLights()` in `world.update` rewrites any non-finite intensity/position/target back to the
  intended value every frame, and the clamp pass now maps NaN to a neutral value instead of 0.
- Verified with 7 consecutive cold loads, all identical (mean ~67/52/40), before that it failed about 1 in 4.

## Lighting could go dark or white on ~1 in 3 cold loads (fixed)
Symptom: the whole scene rendered black, or blown white, on a random cold load; the canvas and the renderer were fine.
Cause: one non-finite light value (a NaN/Infinity reaching a light uniform) poisoned the whole lighting sum for that frame. Bloom spread the white across the frame, and the clamp pass turned the overflow to black.
Fix: `sanitizeLights()` in `world.update()` rewrites every light's intensity/color/distance to a finite value each frame, and the clamp pass maps NaN to a neutral pixel instead of black.
Check: 7 consecutive cold loads came out identical (before: 1 in 4 bad); 3 consecutive live loads identical.

## Street materials
- Sidewalk paver joints are baked into `makeConcrete()` (joints in both directions plus damp stains); the texture repeat is `[2, 40]`, so keep the aspect in mind if you change the sidewalk length.
- Road patches, manhole covers and the curb gutter are merged meshes in `world.js` placed just above the road plane (y 0.008-0.02). Raising them any higher makes them float at grazing camera angles.
- Awnings are merged per colour (3 materials) and AC boxes into one mesh, so the extra detail costs 4 draw calls, not one per building.

## Shop signboards
Canvas-text signs (`makeShopSign` in util.js) are planes with `side: THREE.FrontSide` and `rotation.y = -side * Math.PI / 2`. With `DoubleSide` or the opposite sign, the text renders mirrored on one side of the street.
One texture per shop: fine up to ~20 shops, but if the count grows, atlas the names into a single canvas.

## Pedestrian model variety (work in progress, not shipped)
The extra adults come from models.codelove.in (`/models/male-adult-0N.glb`, `female-adult-0N.glb`, 3ds Max Biped rigs, meshopt-compressed, no clips). They need `loader.setMeshoptDecoder(MeshoptDecoder)` from `vendor/addons/libs/meshopt_decoder.module.js`, otherwise the load fails with "setMeshoptDecoder must be called".
Renaming the Mixamo walk clip onto Bip01 bones works mechanically (see the BIP_MAP idea in git history), but a plain rest-pose correction leaves the arms in a T-pose. A real retarget (per-bone world-space rest correction, or a Biped-authored walk clip) is still needed. Do not ship the naive version.

## Parked cars
`src/fleet.js` swaps the procedural parked cars for Kenney bodies (`assets/sedan|van|suv|truck.glb`, CC0). Height/length normalisation is `4.35 / max(size.z, size.x)`; keep it or cars come out at wildly different scales.

## Capture-camera gotcha
`__cam()` + `__camShot()` frames come back mostly white when the free camera sits low and close to the player car or the kerb: the composer draws only a slice of the canvas at that position. The gameplay capture path (`__shotAt`) is unaffected. For proof shots use the sidewalk camera at y≈0.85-1.75 aimed along the street, or just use `__shotAt`.

## 2026-12-13 - moving traffic
- `src/traffic.js` spawns a few CC0 Kenney car bodies (same glbs as the parked fleet) that loop along
  the two lanes and swap ends at z = +-150. Count is 2 on the mobile viewport, 3 on desktop.
- `window.__traffic()` returns each car's z/lane/direction; `window.__trafficBring(i, dz)` moves one
  relative to the player's car for screenshots. `?nopeds=1` turns traffic off with the pedestrians.
- `window.__shotAt(t)` rebuilds the sim from t=0, so any placement done before it is wiped. For proof
  frames with a placed car use `__cam(px,py,pz, tx,ty,tz, fov)` + `__camShot()` instead.
- Traffic cars are visual only: no collision with the player, so you can drive through them.

## 2026-12-13 (later) - pedestrians that walk, and a small objective
- Pedestrians are Mixamo rigs only (assets/civilian.glb, assets/xbot.glb, assets/character.glb). The
  Kenney "Q Animated Characters" meshes load but never draw in this renderer, so they are unused.
- Size: every Mixamo export carries a different internal unit scale (Xbot's rig sits under a 0.01 node,
  Michelle does not). Box3.setFromObject on a SkinnedMesh reports the unskinned geometry, so using it to
  normalise made people either 2 cm tall or 100x giants. The working rule is the one player.js already
  used: keep the export's own scale, only correct when the factor lands between 0.4 and 2.5, and measure
  with the bones (Head minus lowest Foot) when a real number is needed.
- Variety is per-person: three bodies, an HSL tint, a 0.93-1.09 height scale, a 1.0-1.85 m/s walk speed
  and a random clip phase. One person spawns beside the opening camera (index 2) so the street reads busy.
- src/objective.js: a parcel pickup at (8.2, 0, 30) and a drop-off at (8.2, 0, -6), a pulsing beam +
  ring marker in the world and an OBJECTIVE panel in the HUD with a live distance. Walk within 2.4 m to
  advance. window.__objective() reports the stage; window.__objWarp() moves the marker onto the player
  so a test can step through the stages.
- window.__pedNear(i, x, z), __pedInfo(i), __pedFeet(i), __pedAdvance(i, dt) are debug hooks.
- Capturing: __shotAt / __capture in a page that has already rendered can hand back a stale canvas,
  and the free camera blows out to white. A fresh domshot/shot run per frame is the reliable path, and
  domshot is the only one that includes the HUD.
