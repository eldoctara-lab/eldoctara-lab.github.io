# dusk-street build log

One line per landed, live-verified change. Written by the agent between runs so the daily digest can be
rebuilt from it. Newest last.

## 2026-12-16
- c348f64 bus doors slide open at the shelter; the person waiting walks over, boards, and comes back 9 s after the bus leaves. Trace: wait -> walk -> in (boarded 1) -> door 1 -> 0.
- 68b228b second job after the parcel: crate pickup at the DELI counter, carry it to the BARBER counter, OBJECTIVE COMPLETE. __objective() now returns step/steps (4 steps); __crate() added. Crate rides in the player's arms, then stands on the barber counter at (-15.51, 1.46, 15.04).
- 3976fac delivered crate moved to the far end of the barber counter, clear of the goods, and made a little bigger.
- 81f8c64 shop signs hum; 5 of 26 are failing tubes that stutter every few seconds. Driven from simTime, no seeded draws. __signs() added.
- 00cbb75 warm light spills from every walk-in shop doorway onto the pavement (two additive discs per door, no new lights). Frame mean 46.7, max 229.
