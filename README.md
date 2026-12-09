# Lantern Game

A top-down city builder for children. Lantern friends get caught by a darkness monster, and the child frees them by reciting Quran. A recitation checker listens and says which words were right.

Built for the LaunchGood BuildGood buildathon, Quran track, December 2026.

## What is here so far

Stage 1 is the recitation checker. Stage 2, started 8 December, is the game itself, for a computer browser, in English.

- `checker/` is a FastAPI service on port 3945. `POST /check` takes a recording (webm/opus from the browser, or wav or mp3) with a surah and ayah number, and returns each word of that ayah as correct, wrong or missed, plus any extra words heard. `GET /health` reports that the model is loaded. `GET /text` returns the cached ayah text.
- `web/` is the game on port 3946 (Phaser 3, built with Vite). The bare checker page from stage 1 is at `/test/`.
- `data/quran_text.json` holds al-Fatiha (1) and al-Fil (105) to an-Nas (114), with each word's transliteration, fetched from Quran Foundation's Content API by `scripts/fetch_quran_text.py`.

Recordings are decoded through ffmpeg pipes and dropped when the request ends. A recording over 1 MB is held by the web framework in a temporary file that is deleted when the request ends. Nothing is stored and no audio is logged.

## The game

The child builds a desert town on a grid. A new world starts as plain desert placed by hand (`START_TOWN` in `web/src/logic/world.js`), with nothing built: three pools of different sizes with palms crowded round them, rocks, a sand hill and cacti in loose groups further out, and open sand in the south east to build on. It has no stars; the shovel digs anything up for half its price, so the first stars come from clearing the ground. The shovel button is a plain shovel icon (`web/public/cursors/shovel.svg`, drawn for this project), and while the shovel is in use the pointer over the world is that shovel, with its blade tip as the point that digs; it goes back to the normal pointer when the shovel is put away, by Esc, a right click, the button again or a capture. The camera is zoomed in close. The child pans by dragging, with the arrow keys or WASD, or by clicking the minimap. Every control sits in one bar along the bottom of the screen: the minimap at its left end, the build tabs and items in the middle, and the stars, the shovel, Initiate battle, How to play and Sound on the right. The minimap shows the whole map, with a box round the part of the world on screen above the bar; the box follows the camera every frame and shrinks when the child zooms in. In a battle the bar keeps only the stars, How to play and Sound, at the bottom right beside the battle panel. The open land has rounded corners and a few bites out of its edges, and a wall of black flames stands along its outline over ash-grey ground. Paths join up with the paths next to them. The build bar has four tabs: Buildings (35 to 100 stars; both towers cost 90), Nature, Paths (1 star) and Props.

Lanterns wander the town. Each walks cell by cell to a free spot it can reach, round the pools and never across them, and a pool is drawn flat on the ground, so a lantern beside one is never half hidden (`web/src/logic/wander.js`). At a random time, or when the child presses Initiate battle, one glides to the edge and the darkness grabs it. In the battle the captured lantern looks scared, with brows raised in the middle, wide eyes and an open frown, and strands of dark flame are wound round her like ropes and run back into the darkness, with small flames licking along them (drawn in `web/src/scenes/BattleScene.js` with Phaser graphics and the pack's own flame frames). The ropes loosen as the darkness weakens and fall away when she is freed. In the battle the child picks one of the eleven surahs and recites the whole of it, ayah by ayah. Each ayah the checker passes throws balls of light and the darkness meter falls by that ayah's share, but the darkness is beaten only when the last ayah is recited. A surah never finished in a battle before has full power and wins on its own. A surah finished before has half, so a second surah is needed. The second surah's share is spread over all its ayahs, so the win still comes on its last ayah. A surah counts as finished only when its last ayah passes; picking another surah part way through takes back what the first one had pushed. The ayah is shown as Word popup, as in the Nureen app: its words start hidden, each a blank slot the width of its word, right to left in reading order. The Hint cloud opens the next hidden word and shows it in Arabic, with Quran Foundation's transliteration turned into plain letters (`web/src/logic/translit.js`); once every word is open it goes through the words in turn. The checker judges a whole recording at once, so the words cannot appear while the child speaks: after each check every word pops up coloured by its verdict (green right, red wrong, grey and struck through when missed), with no pop animation when the computer asks for reduced motion. A new try hides them again, except the words opened with Hint. A win pays 25 stars, plus 10 for each new surah finished, and opens two more cells of land on each side, where clumps of rocks, cacti and palms appear, and each new strip tries first for a pond with palms round it (`web/src/logic/scatter.js`).

The world is saved in the browser's localStorage. There is no login. The microphone is asked for only when the child presses the record button.

The rules live in `web/src/logic/` as plain modules with no Phaser in them. All the English the game shows is in `web/src/copy.js`.

## How the check works

1. ffmpeg turns the upload into 16 kHz mono samples.
2. The open model FastConformer-Quran (ONNX, run with onnxruntime on the CPU) turns the audio into Arabic text. The log-mel front end in `checker/features.py` was written for this project.
3. Both the heard text and the reference words are normalised (`checker/normalise.py`): diacritics and Quranic marks go, alef forms become bare alef, alef maksura becomes ya, ta marbuta becomes ha, hamza seats fold, and a doubled alef from a long madd becomes one.
4. The heard words are aligned with the reference words (`checker/compare.py`). A basmala or isti'adha said before an ayah is ignored. The last word of the ayah is where the reciter stops, so its pausal forms also count: tanwin fath read as a long alef or cut short, and the alef maksura of a stop written as alef. Dropped final vowels and ta marbuta read as ha already match, since diacritics go and ta marbuta folds to ha.

The model writes imlaei (standard) spelling, so the check uses the imlaei form of each word from Quran Foundation, and the page shows the Uthmani form.

## Running it

You need Python 3.11 or later, [uv](https://docs.astral.sh/uv/), ffmpeg and Node 20 or later.

```
uv venv .venv
uv pip install --python .venv/bin/python -r requirements.txt
.venv/bin/python -m checker.main     # checker on http://127.0.0.1:3945
cd web && npm install && npm run dev # game on http://localhost:3946
```

`npm run build` writes the game to `web/dist`, and `.venv/bin/python web/serve.py` serves that build on the same port.

The model repo on Hugging Face is gated with manual approval: request access on the model page and wait for the owner to approve it. Then log in with `huggingface-cli login`, and the first start downloads `onnx/model.onnx` (437 MB) to the Hugging Face cache. The weights are never committed here.

Hosted, one process serves both: with `LANTERN_STATIC_DIR=web/dist` the checker serves the built game at `/`, and its routes answer under `/api` (`/api/check`, `/api/health`, `/api/text`) as well as at the root. The game calls the checker on `localhost:3945` when the page is on port 3946 and on its own origin under `/api` anywhere else, so the hosted game needs no CORS. `CHECKER_ORIGINS` (comma-separated) replaces the allowed CORS origins. For a public link, a check is turned away when its upload is over 10 MB (413), when one address has sent `CHECKER_RATE_PER_MINUTE` (default 20) in the last minute (429), or when more than `CHECKER_MAX_WAITING` (default 8) are already waiting for the model, which runs one check at a time (503). Behind a proxy, `CHECKER_CLIENT_IP_HEADER` names the header that holds the caller's address. `CHECKER_MODEL_REVISION` pins the model snapshot and `CHECKER_TOKENS_FILE` points at a token list kept outside it.

To refresh the reference text: `.venv/bin/python scripts/fetch_quran_text.py`.

The art and sound come from asset packs kept outside the repo. `scripts/prepare_assets.py` copies the frames the game uses into `web/public/assets`, at about twice the size they are drawn at for the zoomed view; see CREDITS.md.

## Tests

```
.venv/bin/python -m pytest            # checker, including the model test
.venv/bin/python -m pytest -m "not slow"
cd web && npm test                    # game rules
```

The slow tests load the model and download reciters' clips through Quran Foundation's audio API into `tests/.audio_cache/` (git-ignored). They post Husary's 112:1 as mp3 and as webm/opus and expect every word correct, and post other ayahs and expect a fail.

`scripts/sweep_reciter.py [recitation_id]` runs one reciter's clip of every ayah in the game through the checker and prints any that fail.

With the game running, two browser runs use Playwright (headless Chromium):

- `web/e2e/play_test.py` plays through the tutorial, checks the zoomed view, that every control sits in the bottom bar and is at least 40 pixels each way at 1280x800, 1440x900 and 1024x768, that the minimap box matches the part of the world on screen, panning with keys, dragging and the minimap, that no lantern stands on a water cell on any frame while they wander at ten times the speed (and through the rest of the run, captures and returns included), then two whole-surah battles with the checker faked (the captured lantern scared and roped, the ropes gone after the win; with Word popup: blanks before the check, Hint opening one word, and after a failed check each word in its colour) (a new surah, then a half-power surah finished by a new one), the stars, building a tent, joining two paths, digging up a rock (the shovel pointer set over the world, then cleared by Esc and by a capture) and a reload.
- `web/e2e/real_clip_test.py` plays Husary's 112:1 into Chromium's fake microphone and sends it to the real checker.

Ports are pinned in `checker/config.py` and `web/vite.config.js`.

## Credits

See [CREDITS.md](CREDITS.md).
