# Thornwood Edge: credits for the 3D characters

The test game's characters are 3D models made by others, optimised for the game by
`scripts/proto_assets.mjs` (which downloads the exact files, checks their sha256 sums and writes
`proto/assets/`). The game's own code recolours them, adds pieces to them (the goblin's ears,
nose, eyes and blade; the peddler's satchel; the hunter's crossbow on her back; the curs' thorns)
and animates them.

## KayKit Character Pack: Adventurers 1.0, by Kay Lousberg

- Bodies (Knight, Barbarian, Mage, Rogue, Rogue_Hooded), their weapons and their shared animation
  library.
- By **Kay Lousberg**, www.kaylousberg.com.
- Licence: **CC0 1.0** (Creative Commons Zero, public domain). No credit is required; we give it
  gladly. The pack's own licence file is kept as `proto/assets/KAYKIT_LICENSE.txt`.
- Source: https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0

Who wears what: the player is the Knight's body (no helmet, a sword, a small badge shield, a
blue cloak); Isolde Varrow is the hooded Rogue (moss and olive, a knife, the crossbow on her back);
Corvin Slate is the Barbarian (charcoal and wine, an axe); Ambrose Tull is the Mage without his
staff (honey robe, wine hat, grey hair, a satchel); the Thornwood Goblin is the Rogue made small
and hunched, green-grey, with ears, nose, eyes and a crude blade made in code.

## Fox (glTF Sample Assets), for the bramble curs

- The low-poly fox, recoloured dark and given thorns by the game.
- Model by **PixelMannen** (CC0); rigging and animation by **@tomkranis** on Sketchfab
  (**CC-BY 4.0**); glTF conversion by **@AsoboStudio** and **@scurest**.
- Licence: **CC-BY 4.0**, https://creativecommons.org/licenses/by/4.0/ (the rigging and
  animation). Changes: recoloured, textures resized to 128 px, thorns added, geometry quantised.
- Source: https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/Fox

## Tools

- glTF Transform (MIT) by Don McCurdy, to optimise the files; three.js (MIT) to draw them.
