# dusk-street build log

One line per landed, live-verified change. Written by the agent between runs so the daily digest can be
rebuilt from it. Newest last.

## 2026-12-16
- c348f64 bus doors slide open at the shelter; the person waiting walks over, boards, and comes back 9 s after the bus leaves. Trace: wait -> walk -> in (boarded 1) -> door 1 -> 0.
- 68b228b second job after the parcel: crate pickup at the DELI counter, carry it to the BARBER counter, OBJECTIVE COMPLETE. __objective() now returns step/steps (4 steps); __crate() added. Crate rides in the player's arms, then stands on the barber counter at (-15.51, 1.46, 15.04).
- 3976fac delivered crate moved to the far end of the barber counter, clear of the goods, and made a little bigger.
- 81f8c64 shop signs hum; 5 of 26 are failing tubes that stutter every few seconds. Driven from simTime, no seeded draws. __signs() added.
- 00cbb75 warm light spills from every walk-in shop doorway onto the pavement (two additive discs per door, no new lights). Frame mean 46.7, max 229.
- 261a09e a shopper on the pavement outside the DELI now walks in, stands at the counter for 4 s, and comes back out with a bag (f588604 first try broke the page for ~1 min: the body was spawned outside the peds-ready callback where krng is not in scope; fixed in 261a09e). Verified live: home (-8.04,-13.9) -> toCounter -> served with bag=true -> backHome. __shopper() added. Regression: objective 4 steps, signs 26/5, bus walk with door 0.72.
- df7da3b + cb348f0 three people wait on the kerb by the zebra outside the barber and cross when the lane is clear; cars now brake for any pedestrian in their lane, not just the player (traffic blockers + clearAt gate). They step off one at a time. Verified live: wait -> cross at x -3.98 -> mid-road spread (1.4 / -0.41 / -2.22), __crossers() added. Regression: objective 4 steps, signs 26/5, bus walk door 0.5, shopper home.
- 3488305 + 9cd30ea the BARBER has a spinning red/white/blue pole on the wall by the door (diagonal stripe canvas texture on a cylinder, brass caps, emissive 0.62 so it reads under the awning at night). __pole() added. Frame bk1-pole.png. Regression: objective 4 steps, signs 26/5, pole spinning, shopper home, crossers waiting.
- 9ba6d88 the arcade cabinets' screens breathe: the four screen colour groups pulse on their own beat from simTime (brightness 0.62-1.0), so the room reads as switched on from the doorway. __arcade() added (4 groups). Frame bn1-arcade.png.
- ff7fbe4 each of the three walk-in shops hangs an OPEN sign in its doorway on a short cord, and it swings a little from simTime. Canvas texture, no light, visible from across the road. __openSigns() added (3, swing 0.023). Frames ca1-open.png / ca2-open.png. Regression in the same run: objective 4 steps, pole 1.
- 51cf081 the BARBER counter now has bottles under the mirror (four glass cylinders on a shelf) and folded towels stacked at the end, so the room reads as in use from the doorway. (Applied by the release agent from my patch; the shipped file is live.)
- 8d0a05c a delivery scooter rides in lane 4: deck, shield, bars, two wheels with bright hubs, rider in a helmet with thighs and shins, tan box on the back with a red tail light, dim headlight. It weaves gently (sin on simTime, +-0.5 m) and is a normal traffic body, so cars keep their spacing. makeScooter() in fleet.js, __vehicles() added for debugging. LOCAL ONLY at the time of writing (push blocked, token rejected): frames de4-scooter-side.png / de5-scooter-back.png are local preview captures. Frame mean 37.6 / 52.1.
