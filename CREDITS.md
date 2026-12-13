# Credits

## Recitation model

FastConformer-Quran by Muno459, https://huggingface.co/Muno459/fastconformer-quran

Used under the Quran-Lab No-Profit License 1.1 (NPL-1.1). The model may be used and hosted, but no profit may be made from it; a free hosted service is allowed. The weights are not in this repository. Anyone who distributes the model files must keep its LICENSE file with them.

The model is fine-tuned from NVIDIA's stt_ar_fastconformer_hybrid_large_pcd_v1.0 (CC-BY-4.0), https://huggingface.co/nvidia/stt_ar_fastconformer_hybrid_large_pcd_v1.0, and trained on Tarteel's EveryAyah (CC-BY-4.0) and other recitation datasets named on the model page.

The code in this repository that runs the model (audio features, decoding, comparison) was written for this project.

## Quran text and audio

Quran Foundation's Content API, https://apis.quran.foundation/content/api/v4. The Uthmani and imlaei text and the English transliteration of every ayah and word in `data/quran_text.json` come from it, fetched by `scripts/fetch_quran_text.py` with the game's own registered Quran Foundation app (OAuth2 client credentials). The credentials are kept outside the repository. The tests download reciters' ayah audio through its recitations endpoint.

## Art

Only the frames the game uses are in `web/public/assets`, resized by `scripts/prepare_assets.py` (never larger than the pack's own PNGs). The source files (AI, EPS) and the zips stay outside the repository.

- Desert town tiles and props: "Settlement in the Desert Top-Down Tileset" by CraftPix.net (pack 477387), https://craftpix.net, under the CraftPix file licence, https://craftpix.net/file-licenses/. The zip holds a shortcut to CraftPix's freebies page, so it looks like a freebie; its own page was not found to confirm this. Both the freebie and the paid terms forbid passing the art files on in a form someone else could reuse, which is why only the frames in use are kept here. The game uses ground tiles 05, 14, 28 to 43 and 52 (a second plain sand) (the joining path set, with the plain sand round each path made see-through), an ash-grey copy of tile 43 for the battle ground, and the house, tower, tent, well, tree, cactus, rock, water, jar, campfire and cliff 1, 4 and 5 props. The pack holds no preview or example pictures, so the starting town was laid out by hand.
- Mushroom world: "Top-Down Field of Giant Mushrooms" tileset by CraftPix.net (pack 703940), https://craftpix.net, under the CraftPix file licence, https://craftpix.net/file-licenses/ (the zip's licence file points there). The game uses ground tiles 43 and 52 (the plain light teal) and the mushroom houses, giant mushrooms, small and glowing mushrooms, bushes, rocks, fence, flower lamp, treasure chest and the two watchtowers, in `web/public/assets/props/mushroom/` and `tiles/mushroom*.png`, made by `scripts/prepare_assets.py --worlds`. Left out on Bayan's word ("If there is anything with a cross, exclude it"): the two tombstones with a cross; also the spikes and the hole in the ground.
- Autumn world (the third world, in place of the shipwreck since 12 December): "Simple Autumn Top-Down Vector Tileset" by CraftPix.net (pack 988010, a freebie), https://craftpix.net, under the CraftPix file licence, https://craftpix.net/file-licenses/ (the zip's licence file points there). The freebie terms allow the art in personal and commercial games and need no credit; they forbid reselling or passing on the art files in a form someone else could reuse, so only the resized pictures in use are kept here. The game uses ground tiles 43 and 52 (the plain green grass), the joining path tiles from the same numbers as the desert with the grass round each path made see-through, and the house, barn, mushroom house, trees, bushes, rocks, boulders, log stacks, hay stack, toadstools, treasure chest, cooking pot, wagon, wooden box and bucket, in `web/public/assets/props/autumn/` and `tiles/autumn*.png` and `tiles/s_path*.png`, made by `scripts/prepare_assets.py --autumn`. Left out on Bayan's word ("remove the graves and the target practice, and the weapons and the lamp posts"): the two tombstones, the training dummy, the weapon rack, the axe on a tree stump and the two lantern posts; also the blacksmith workshop and the market stall, which has a knife on its table. Of the shipwreck's ship graveyard pack (821343) only the treasure chest is still used, in the desert (see below).
- Desert treasure chest (Bayan, 13 December: "Use the chest from the shipwreck theme"): the treasure chest from "Top-Down Ship Graveyard" by CraftPix.net (pack 821343), https://craftpix.net, under the CraftPix file licence, https://craftpix.net/file-licenses/ (the zip's licence file points there). Cut to what is drawn in it and kept at the pack's own size, as `web/public/assets/props/chest.png`, made by `scripts/prepare_assets.py --ship-chest`.
- Black flames of the darkness: flame sets 8, 9 and 10 from the zip "Capture_animation_see_number_9", whose licence file points to the CraftPix file licence. The yellow and orange frames were turned near-black for the game.
- Lightning balls, hint smoke, buff circle and ground crack: from the zips "Lightballs_Lightning Spell", "Hint_Smoke", "Buff_animation" and "Mistake_ground_crack" in the team's asset folder. These zips carry no licence file and do not name their source; the source is still to be confirmed.
- Campfire flame: flame by Bayan's asset pack (the zip "NEW_campfire", folder flame3, which names no author or licence). The game uses every second frame of its 49 rendered frames, cropped and resized into one 5 x 5 sheet (`web/public/assets/fx/campfire_flame.png`). The warm glow round each campfire is drawn in code.
- Lanterns: Nureen, the lantern character drawn for the Nureen Quran app, reused here by its owner. All four lanterns are drawn in her own colour, untinted. Her scared face in a battle (brows, eye whites, open frown, sweat) and the rope strands of dark flame round her are drawn in code for this project; the small flames along the ropes are the flame frames above. The top-down Nureen in the town (`web/public/assets/lantern/top/`, made by `scripts/make_top_facing.py`) comes from Bayan's picture `art/nureen_top_bayan.png` (made by her with ChatGPT, game doc 10 December), cut out, with the face painted out or moved for the poses and the ring drawn again as its own picture.
- The star currency is Nureen's sparkle star from the same drawings.
- The shovel icon and shovel pointer (`web/public/cursors/shovel.svg`) were drawn for this project.

## Sound

The file names follow Pixabay's pattern (uploader, title, number), so they are taken to come from Pixabay under the Pixabay Content License, https://pixabay.com/service/license-summary/. The track pages could not be opened from here to confirm this, so each one is still unverified.

- Building music: "Path to Jannah" by abdul2025 (Pixabay 425563), an AI-made nasheed.
- Mushroom world music: "My heart belongs to Allah" by abdul2025 (Pixabay 522291; file name mushroom_abdul2025-my-heart-belongs-to-allah-522291.mp3, given by Bayan), re-encoded at 128 kbit/s as `song_mushroom.mp3`.
- Autumn world music: "The greatness of Allah alone" by abdul2025 (Pixabay 515177; file name abdul2025-the-greatness-of-allah-alone-515177.mp3, given by Bayan), in the shorter version Bayan cut herself on the beat (12 December, 2 min 12), re-encoded at 128 kbit/s as `autumn_song.mp3`. Another cut can replace that one file under the same name.
- Capture siren: "Air raid siren sound effect" (Pixabay 241383), uploader id 11325622.
- Battle music: "Football (soccer) game music, 8 seconds" by bombinsound (Pixabay 490554).
- Darkness growl: "Demonic growl roar beast snarl sound effect" by alesiadavina (Pixabay 542615).
- Stars earned: "Cash register kaching" by dragon-studio (Pixabay 376867).
- Shovel: "shovel" by freesound_community (Pixabay 36732; file name NEW_shovel_freesound_community-085296_shovel-36732.mp3, given by Bayan), trimmed to its 0.7 seconds of digging, and made 1.3 times as loud (Bayan, 9 December evening; its loudest moment is still at a quarter of full scale).
- Stars spent: "Dropping a coin" by dragon-studio (Pixabay 478359).
- Call to prayer (the athan at prayer time): "call-to-prayer from the prophet's mosque" by ejaz215 (Freesound), CC BY 3.0, via Wikimedia Commons, https://commons.wikimedia.org/wiki/File:33937_ejaz215_call-to-prayer-from-the-prophet-s-mo.ogg, licence https://creativecommons.org/licenses/by/3.0/. `web/public/assets/sounds/adhan.ogg` is the file as downloaded; `adhan.m4a` (for Safari and iPhone) is the same recording with the silence trimmed from its two ends and converted to AAC at 96 kbit/s. Nothing else was changed.

## Places

- The towns for typing in a place for prayer times (`web/public/cities.json`, 739 KB): from GeoNames, https://www.geonames.org, the file cities15000 (towns of 15,000 people or more), CC BY 4.0, https://creativecommons.org/licenses/by/4.0/. Kept are the 12,417 places of 50,000 people or more: the name, up to three other spellings for places over 100,000, the Arabic name, the place rounded to 2 decimals, the country and the population. Country names are from GeoNames' countryInfo. Changed from the original: places under 50,000 left out and the fields cut down. The file is read in the browser only when the town search opens; nothing is sent anywhere.

## Game libraries

- Phaser 3 (MIT)
- adhan-js by Batoul Apps (MIT), https://github.com/batoulapps/adhan-js: the prayer times, worked out on the device (Muslim World League, Shafi)
- Vite (MIT)
- Playwright for the browser tests (Apache-2.0)

## Libraries

- FastAPI and Starlette (MIT)
- Pydantic (MIT)
- Uvicorn (BSD-3-Clause)
- python-multipart (Apache-2.0)
- ONNX Runtime (MIT)
- NumPy (BSD-3-Clause)
- huggingface_hub (Apache-2.0)
- HTTPX (BSD-3-Clause)
- pytest (MIT)
- FFmpeg (LGPL/GPL), called as a separate program

## Tools

Built with Claude Code (AI coding assistant) by Anthropic.
