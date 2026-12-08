# Round 3 merge of Thornwood Edge (`proto/r3-merge`) — in progress

Status (kept current as the work goes; the final report replaces this):

- STEP 1 done: merged `proto/r2-verify-a`, `proto/r2-verify-b`, `proto/r2-sound`, `proto/r3-3d`
  with merge commits. Conflicts: `ledger/index.js` (A's `page()` and B's `view()`: both kept),
  `people/index.js` `sayAloud` (polish's pop-up group and sound's `person:speak`: both kept),
  DESIGN §14 / §17.2 / §17.3 / §18 and README (all kept; verifier B's section is §17.3). The 3D
  merge was clean. `npm test` 1740/1740 on the plain merge.
- STEP 2 in progress: Settings → Camera (sensitivity, invert-Y), Controls rows for the 3D keys,
  O and M on the pause card; footfalls from the 3D bodies' planted feet (player and others),
  swings at the clip's swing, a lock-on click (`tests/proto_r3_merge.test.mjs`).
- STEP 2: joins coded with `tests/proto_r3_merge.test.mjs` (12 tests) and
  `scripts/proto_r3_merge_check.mjs`; DESIGN §5a.2, §17.4, §18, README updated. Duel targets in
  Node on the merged build (`tests/proto_duel_sim.mjs`, typical build seeds 1–8): masher 0.08 /
  0.00 from round 4; habit 0.83 rounds 1–3, 0.21 rounds 7–12; clicker 0.13 rounds 7–12; varied
  1.00; patient 1.00; changer 0.91. All targets hold (also seeds 9–16, level 1, chapter build).
- `npm run build` + `node scripts/smoke.mjs`: SMOKE PASSED; nothing under `src/` changed since b840b2ac.
- Browser so far: `proto_check` 58/58 (free mouse), `proto_3d_check` 80/80 (captured mouse).
  `proto_sound_check` (captured) needed two check fixes on the merged build (it counted the
  villagers' new footfalls as yours; it walked where the old camera looked; a waiting level-up
  pick took its Esc). `proto_r3_merge_check`: the mouse scene passes at 720; runs were cut by the
  machine running out of memory while the two testers' browsers ran, so the rest waits for them.
- Repo hygiene: this branch descends from origin/main (b840b2ac). No sk-ant string with key
  characters in the tree, the history since b840b2ac or dist/proto (only test stand-ins and the
  bare prefix). No model identifier added since b840b2ac (the one in the bundle is Hearthlight's
  own default in src/core/settings.js, unchanged).
- STEP 3: two independent testers running (A the fight, B the chapter) on proto/r3-verify-a and
  proto/r3-verify-b.
