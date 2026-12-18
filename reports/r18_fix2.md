# Round 18, fix round 2: the call to the stones, and sizing up a great one

Branch `r18/god-fix2`, from `main` (`b86409d`). Not pushed to `main` or `integration`, and no pull
request: the coordinating session checks it and moves it. DESIGN §55 is the contract (it overrides
§51.4 where they differ).

(Work in progress: this report is finished at the end of the round.)

## The measured fights

`node scripts/r18_fix1_fights.mjs --fix2 2`: one follower against each great one, with no help, and
with the god casting the healing touch whenever they fall below half health (100 might, so up to 20
touches). Each cell: wins out of 2, the great one's health left after each loss, and the touches cast
(t) on average. A bold cell is a fight they win at least half the time.

| Great one | Level | 50% lightning, alone | 50% lightning, healed | 50% L + 50% ward, alone | 50% L + 50% ward, healed | 100% lightning, alone | 100% lightning, healed |
|---|---|---|---|---|---|---|---|
| Varek One-Eye | 3 | 0/2 (100%, 99%) | 0/2 (92%, 88%) · 18 t | 0/2 (100%, 100%) | 0/2 (60%, 59%) · 6 t | 0/2 (95%, 94%) | **1/2 (10%) · 17 t** |
| Varek One-Eye | 5 | 0/2 (98%, 100%) | 0/2 (90%, 92%) · 20 t | 0/2 (99%, 99%) | 0/2 (69%, 90%) · 19 t | 0/2 (92%, 90%) | **2/2 · 14 t** |
| Varek One-Eye | 8 | 0/2 (99%, 100%) | 0/2 (62%, 60%) · 8 t | 0/2 (97%, 98%) | 0/2 (61%, 53%) · 14 t | 0/2 (93%, 90%) | **2/2 · 8 t** |
| Greyjaw | 3 | 0/2 (100%, 99%) | 0/2 (81%, 97%) · 18 t | 0/2 (99%, 99%) | 0/2 (79%, 81%) · 10 t | 0/2 (96%, 94%) | **1/2 (13%) · 20 t** |
| Greyjaw | 5 | 0/2 (100%, 100%) | 0/2 (81%, 89%) · 20 t | 0/2 (99%, 99%) | 0/2 (79%, 81%) · 7 t | 0/2 (98%, 81%) | **2/2 · 16 t** |
| Greyjaw | 8 | 0/2 (99%, 94%) | 0/2 (88%, 99%) · 10 t | 0/2 (99%, 100%) | 0/2 (100%, 74%) · 8 t | 0/2 (85%, 87%) | **1/2 (23%) · 9 t** |
| The Mother of Slimes | 3 | 0/2 (99%, 99%) | 0/2 (93%, 91%) · 20 t | 0/2 (99%, 99%) | 0/2 (90%, 92%) · 20 t | 0/2 (96%, 95%) | 0/2 (72%, 52%) · 20 t |
| The Mother of Slimes | 5 | 0/2 (99%, 99%) | 0/2 (91%, 91%) · 20 t | 0/2 (99%, 99%) | 0/2 (87%, 86%) · 20 t | 0/2 (98%, 96%) | 0/2 (43%, 40%) · 20 t |
| The Mother of Slimes | 8 | 0/2 (99%, 99%) | 0/2 (89%, 86%) · 20 t | 0/2 (97%, 98%) | 0/2 (86%, 85%) · 20 t | 0/2 (92%, 95%) | 0/2 (8%, 12%) · 20 t |
| The Lake's Hum | 3 | 0/2 (99%, 99%) | 0/2 (78%, 100%) · 12 t | 0/2 (98%, 99%) | 0/2 (75%, 69%) · 20 t | 0/2 (92%, 88%) | **2/2 · 14 t** |
| The Lake's Hum | 5 | 0/2 (99%, 99%) | 0/2 (66%, 66%) · 20 t | 0/2 (99%, 98%) | 0/2 (68%, 68%) · 20 t | 0/2 (81%, 79%) | **2/2 · 12 t** |
| The Lake's Hum | 8 | 0/2 (98%, 97%) | 0/2 (63%, 56%) · 17 t | 0/2 (95%, 96%) | 0/2 (65%, 59%) · 14 t | 0/2 (55%, 79%) | **2/2 · 8 t** |
| The Bone Warden | 3 | 0/2 (100%, 99%) | 0/2 (93%, 100%) · 14 t | 0/2 (100%, 100%) | 0/2 (78%, 85%) · 19 t | 0/2 (94%, 99%) | **1/2 (20%) · 20 t** |
| The Bone Warden | 5 | 0/2 (100%, 99%) | 0/2 (90%, 78%) · 20 t | 0/2 (100%, 99%) | 0/2 (97%, 83%) · 16 t | 0/2 (98%, 99%) | **1/2 (53%) · 18 t** |
| The Bone Warden | 8 | 0/2 (100%, 100%) | 0/2 (79%, 81%) · 20 t | 0/2 (100%, 100%) | 0/2 (76%, 98%) · 12 t | 0/2 (97%, 93%) | **2/2 · 14 t** |
| The Hollow Stag | 3 | 0/2 (100%, 99%) | 0/2 (87%, 83%) · 20 t | 0/2 (100%, 99%) | 0/2 (73%, 89%) · 14 t | 0/2 (97%, 92%) | **1/2 (75%) · 10 t** |
| The Hollow Stag | 5 | 0/2 (100%, 100%) | 0/2 (95%, 100%) · 8 t | 0/2 (100%, 97%) | 0/2 (76%, 90%) · 12 t | 0/2 (98%, 94%) | **1/2 (34%) · 12 t** |
| The Hollow Stag | 8 | 0/2 (99%, 99%) | 0/2 (99%, 99%) · 3 t | 0/2 (99%, 99%) | 0/2 (90%, 69%) · 8 t | 0/2 (88%, 87%) | **2/2 · 12 t** |
| The Thundercrown | 3 | 0/2 (100%, 100%) | 0/2 (99%, 100%) · 14 t | 0/2 (100%, 100%) | 0/2 (97%, 97%) · 17 t | 0/2 (99%, 99%) | 0/2 (84%, 81%) · 20 t |
| The Thundercrown | 5 | 0/2 (100%, 100%) | 0/2 (97%, 97%) · 20 t | 0/2 (100%, 100%) | 0/2 (97%, 97%) · 14 t | 0/2 (100%, 100%) | 0/2 (94%, 81%) · 13 t |
| The Thundercrown | 8 | 0/2 (100%, 100%) | 0/2 (99%, 99%) · 8 t | 0/2 (100%, 100%) | 0/2 (97%, 97%) · 6 t | 0/2 (99%, 100%) | 0/2 (83%, 81%) · 14 t |
| The Iron Shepherd | 3 | 0/2 (99%, 100%) | 0/2 (99%, 87%) · 14 t | 0/2 (100%, 99%) | 0/2 (95%, 93%) · 8 t | 0/2 (96%, 98%) | **2/2 · 12 t** |
| The Iron Shepherd | 5 | 0/2 (99%, 100%) | 0/2 (98%, 93%) · 10 t | 0/2 (99%, 99%) | 0/2 (80%, 90%) · 12 t | 0/2 (96%, 94%) | **1/2 (51%) · 9 t** |
| The Iron Shepherd | 8 | 0/2 (99%, 99%) | 0/2 (100%, 92%) · 10 t | 0/2 (100%, 97%) | 0/2 (92%, 81%) · 6 t | 0/2 (96%, 95%) | **2/2 · 8 t** |
