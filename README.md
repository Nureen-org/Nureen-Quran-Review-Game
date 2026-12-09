# Lantern Game

A top-down city builder for children. Lantern friends get caught by a darkness monster, and the child frees them by reciting Quran. A recitation checker listens and says which words were right.

Built for the LaunchGood BuildGood buildathon, Quran track, December 2026.

## What is here so far

Stage 1 is the recitation checker. Stage 2, started 8 December, is the game itself, for a computer browser, in English.

- `checker/` is a FastAPI service on port 3945. `POST /check_surah` takes a recording of a whole surah (wav from the game, or webm/opus or mp3) with the surah and the ayah it starts at, and returns every word from there to the end as correct, wrong or missed, with a verdict for each ayah. `POST /follow` takes the last few seconds of a recording still going on and the index of the next hidden word, and says how far the child has got. `POST /check` checks one ayah (the bare checker page uses it). `GET /health` reports that the model is loaded. `GET /text` returns the cached ayah text.
- `web/` is the game on port 3946 (Phaser 3, built with Vite). The bare checker page from stage 1 is at `/test/`.
- `data/quran_text.json` holds al-Fatiha (1) and al-Fil (105) to an-Nas (114), with each word's transliteration, fetched from Quran Foundation's Content API by `scripts/fetch_quran_text.py`.

Recordings are decoded through ffmpeg pipes and dropped when the request ends. A recording over 1 MB is held by the web framework in a temporary file that is deleted when the request ends. Nothing is stored and no audio is logged.

## The game

The child builds a desert town on a grid. A new world starts as plain desert placed by hand (`START_TOWN` in `web/src/logic/world.js`), with nothing built: three pools of different sizes with palms crowded round them, rocks, a sand hill and cacti in loose groups further out, and open sand in the south east to build on. It has no stars; the shovel digs anything up for half its price, so the first stars come from clearing the ground. The shovel button is a plain shovel icon (`web/public/cursors/shovel.svg`, drawn for this project), and while the shovel is in use the pointer over the world is that shovel, with its blade tip as the point that digs; it goes back to the normal pointer when the shovel is put away, by Esc, a right click, the button again or a capture. The camera is zoomed in close. The child pans by dragging (one finger on a touch screen), with the arrow keys or WASD, or by clicking the minimap, and zooms with the wheel, two fingers or a trackpad pinch (1.1 to 3 times). Every control sits in one bar along the bottom of the screen: the minimap at its left end, the build tabs and items in the middle, and the stars, the shovel, Undo, Initiate battle, How to play and Sound on the right. On a phone held upright the bar takes three rows (the items; the minimap, stars, shovel and Undo; the three buttons), on its side one smaller row, every control at least 44 pixels each way; the page itself never scrolls or zooms, and the town is zoomed out to about seven cells across. The minimap shows the whole map, with a box round the part of the world on screen above the bar; the box follows the camera every frame and shrinks when the child zooms in. In a battle the bar keeps only the stars, How to play and Sound, at the bottom right beside the battle panel. The open land has rounded corners and a few bites out of its edges, and a wall of black flames stands along its outline over ash-grey ground. The build bar has three tabs: Buildings (36 to 100 stars; both towers cost 90), Nature and Props. Every price is even, so the shovel gives back exactly half, and all three palms cost 12. The path is one block in Props (2 stars); each path cell takes its look from the path cells round it (an end, a straight, a corner, a T or a crossing; `web/src/logic/paths.js`), and its neighbours change with it when a block is placed, moved, dug up or undone. A picked item shows at once in the middle of the view and follows the mouse or finger (a drag that starts on it carries it, a tap away brings it there), and a click or a tap on it puts it down. With the path in hand on a touch screen, one finger dragged over the ground draws a line of path, a block in every cell it passes where one fits, joined side to side; the whole line is one Undo step. A tap on something already placed picks it up to move it for free; Esc, a right click or a capture leaves it where it was. Undo (or Ctrl+Z) takes back the last place, move or dig, up to 30 steps (`web/src/logic/undo.js`); it never takes back what a battle gave.

Lanterns wander the town. Each glides to a free spot it can reach, round everything standing and never through it: a pool or a building blocks all its cells, a tree, rock or prop the bottom row of its footprint where its trunk or base is drawn (`standingCells` in `web/src/logic/wander.js`). Her route is one tween with its corners rounded by curves that stay inside the corner's own cell (`smoothRoute`), and she stops clear of the sides of her cell that touch something standing (`stopSpot`). When the town has paths she mostly heads for a spot on one, her route takes the path where it runs her way (a step onto path costs 0.4 of a step onto sand in `findPath`), and she glides 1.4 times faster along it. She keeps two cells clear of the darkness, and a pool is drawn flat on the ground, so a lantern beside one is never half hidden (`web/src/logic/wander.js`). Now and then a lantern walks into a building through its door, stays inside a few seconds and comes out the same door. A lantern whose feet come within 1.1 cells of the darkness (where the flames lean over the land) is grabbed there and then; if the child is holding an item or the shovel at that moment, the siren rings first and the capture waits 2 seconds so she can finish. At a random time one lantern strays to the edge and is grabbed as she gets close; Initiate battle sends one gliding to the edge at once. The flames play at three quarters of the pack's speed. In the battle the captured lantern looks scared, with brows raised in the middle, wide eyes and an open frown, and strands of dark flame are wound round her like ropes and run back into the darkness, with small flames licking along them (drawn in `web/src/scenes/BattleScene.js` with Phaser graphics and the pack's own flame frames). The ropes loosen as the darkness weakens and fall away when she is freed. In the battle the child picks one of the eleven surahs and recites the whole of it in one go. Each ayah the checker passes throws balls of light from the lantern into the fire and the darkness meter falls by that ayah's share, but the darkness is beaten only when the last ayah is recited. At the first ayah with a mistake she recites again from that ayah; the ayahs before it stay passed. A surah never finished in a battle before has full power and wins on its own. A surah finished before has half, so a second surah is needed. The second surah's share is spread over all its ayahs, so the win still comes on its last ayah. A surah counts as finished only when its last ayah passes; picking another surah part way through takes back what the first one had pushed. The surah is shown as Word popup, as in the Nureen app: its words start hidden, each a blank slot the width of its word, right to left in reading order, with each ayah's number in a ring after its last word. While she recites, the words open as she reaches them (see below). At Stop every word pops up coloured by its verdict (green right, red wrong, grey and struck through when missed), with no pop animation when the computer asks for reduced motion. The Hint cloud opens the next hidden word and shows it in Arabic, with Quran Foundation's transliteration turned into plain letters (`web/src/logic/translit.js`); once every word is open it goes through the words in turn. A new try hides the words again, except the ones opened with Hint. A win pays 25 stars, plus 10 for each new surah finished, and opens two more cells of land on each side, where clumps of rocks, cacti and palms appear, and each new strip tries first for a pond with palms round it (`web/src/logic/scatter.js`).

The world is saved in the browser's localStorage. There is no login. The microphone is asked for only when the child presses the record button. No music plays while the tutorial or How to play is open, and all sound stops while the tab is hidden or the window has lost focus.

The rules live in `web/src/logic/` as plain modules with no Phaser in them. All the English the game shows is in `web/src/copy.js`.

## Following along

The game records the microphone itself as 16 kHz samples (`web/src/checker.js`, `web/src/logic/wav.js`), with the browser's own noise filter and level control on. Every 2.5 seconds it sends the last 10 seconds as wav to `POST /follow` with the index of the next hidden word, one window at a time; a window turned away (busy, too many) is skipped. The checker hears the window and lines its words up with the surah from about that word on (`checker/follow.py`): words before it may be skipped for free, the words after the last one heard are not said yet, and a word heard far ahead does not open the words before it. A repeated phrase (the ends of an-Nas, the twin ayahs of al-Kafirun) cannot jump ahead, and the last word of a window waits for the next window unless the window ends in a pause. At Stop the whole recording goes to `POST /check_surah`. Nothing is kept between windows; the game sends the position back each time.

The model was trained on one ayah at a time and drops words when it hears several ayahs in one go, and its memory grows with the length of the audio. So the checker hears a recording piece by piece, cut at its pauses of a quarter of a second or more (a frame counts as quiet against the loud parts and against the room's own hiss), and at the quietest moment past 25 seconds with no pause, each piece trimmed close to the voice, since a long silence after the last word makes the model hear sounds that are not there. A surah may be up to 180 seconds.

## How the check works

1. ffmpeg turns the upload into 16 kHz mono samples.
2. The open model FastConformer-Quran (ONNX, run with onnxruntime on the CPU) turns the audio into Arabic text. The log-mel front end in `checker/features.py` was written for this project.
3. Both the heard text and the reference words are normalised (`checker/normalise.py`): diacritics and Quranic marks go, alef forms become bare alef, alef maksura becomes ya, ta marbuta becomes ha, hamza seats fold, and a doubled alef from a long madd becomes one.
4. The heard words are aligned with the reference words (`checker/compare.py`). A basmala or isti'adha said before an ayah is ignored. The last word of each ayah is where the reciter stops, so its pausal forms also count: tanwin fath read as a long alef or cut short, and the alef maksura of a stop written as alef. Dropped final vowels and ta marbuta read as ha already match, since diacritics go and ta marbuta folds to ha.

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

Hosted, one process serves both: with `LANTERN_STATIC_DIR=web/dist` the checker serves the built game at `/`, and its routes answer under `/api` (`/api/check`, `/api/health`, `/api/text`) as well as at the root. The game calls the checker on `localhost:3945` when the page is on port 3946 and on its own origin under `/api` anywhere else, so the hosted game needs no CORS. `CHECKER_ORIGINS` (comma-separated) replaces the allowed CORS origins. For a public link, a check (`/check` or `/check_surah`) is turned away when its upload is over 10 MB (413), when one address has sent `CHECKER_RATE_PER_MINUTE` (default 20) in the last minute (429), or when more than `CHECKER_MAX_WAITING` (default 8) are already waiting for the model, which runs one check at a time (503). A follow-along window (`/follow`) has its own allowance, `CHECKER_FOLLOW_RATE_PER_MINUTE` (default 40; the game sends one each 2.5 seconds, 24 a minute), a 2 MB cap, waits at most `CHECKER_FOLLOW_WAIT_SECONDS` (default 3) for the model and gives up at once when two are already holding it or waiting, so a final check keeps its place. Behind a proxy, `CHECKER_CLIENT_IP_HEADER` names the header that holds the caller's address. `CHECKER_MODEL_REVISION` pins the model snapshot and `CHECKER_TOKENS_FILE` points at a token list kept outside it.

To refresh the reference text: `.venv/bin/python scripts/fetch_quran_text.py`.

The art and sound come from asset packs kept outside the repo. `scripts/prepare_assets.py` copies the frames the game uses into `web/public/assets`, at about twice the size they are drawn at for the zoomed view; see CREDITS.md.

## Tests

```
.venv/bin/python -m pytest            # checker, including the model test
.venv/bin/python -m pytest -m "not slow"
cd web && npm test                    # game rules
```

The slow tests load the model and download reciters' clips through Quran Foundation's audio API into `tests/.audio_cache/` (git-ignored). They post Husary's 112:1 as mp3 and as webm/opus and expect every word correct, and post other ayahs and expect a fail. `tests/test_surah_e2e.py` joins whole surahs from several reciters, sends them to `/follow` window by window as the game does and expects the words to open in order, then sends them whole to `/check_surah` and expects every word correct; it also checks a wrong ayah, a later start, a minute of al-Fatiha with long pauses, and three surahs with room hiss at a tenth of the voice and pauses of 0.15 seconds.

`scripts/sweep_reciter.py [recitation_id]` runs one reciter's clip of every ayah in the game through the checker and prints any that fail.

With the game running, two browser runs use Playwright (headless Chromium):

- `web/e2e/play_test.py` plays through the tutorial (no music while it is open, nor while How to play is), checks the zoomed view, that every control sits in the bottom bar and is at least 40 pixels each way at 1280x800, 1440x900 and 1024x768, that the minimap box matches the part of the world on screen, panning with keys, dragging and the minimap, that all sound stops while the tab is hidden or the window loses focus, that the flames play at 0.75 speed, that no lantern stands on a water cell on any frame while they wander at ten times the speed (and through the rest of the run), that a lantern 1.5 cells from the fire is left alone and one at 0.3 cells is grabbed, then three battles with the checker faked (the captured lantern scared and roped; Word popup blanks and Hint; the words opening in order while she recites; the colours after Stop; a part pass that goes on from ayah 3; the balls of light flying from the lantern into the fire; picking another surah part way; a half-power surah finished by a new one), the stars, building a tent, joining two paths, digging up a rock (the shovel pointer set and cleared), Undo taking back the dig, the paths and the tent with the save checked after each, and a reload. A touch screen part (`E2E_ONLY=touch`) places a tent by finger drag and tap, picks it up and moves it, undoes the move, pinches the view in and out and checks the limits and the minimap box, builds a path into an L and a T and digs it, and watches a lantern walk into a house through its door and out again, never inside a wall. A phone part (`E2E_ONLY=phone`) at 390x844, 360x780 and 844x390 checks the bar (on screen, 44 pixels, readable, no page scroll), placing, one-finger panning, pinching and digging by touch, and a battle with the faked microphone.
- `web/e2e/real_clip_test.py` plays a reciter's whole al-Ikhlas into Chromium's fake microphone and sends it to the real checker: the words must open before Stop and every word must pass.

Ports are pinned in `checker/config.py` and `web/vite.config.js`.

## Credits

See [CREDITS.md](CREDITS.md).
