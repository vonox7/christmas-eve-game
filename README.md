# Die Reise nach Bethlehem

A Christmas Eve game for the whole family: the nativity story as a small role-playing game (a very
gentle D&D), played together in front of the TV. A computer runs the game and shows the TV view in
Chrome; everyone plays on their own phone over the home Wi-Fi. No app to install, no account.

- **2–7 players**, optimized for 4. Optimized for ages 10–80: big buttons, one decision at a time,
  everything on screen in simple Austrian German.
- **About 40 minutes** of story, plus a few minutes to join.
- **Free and offline**: the story's voices come with the game, no API keys needed.

## How to Play

You need a computer with Chrome, connected to the TV, and phones on the same Wi-Fi. Made on a
Mac; Windows and Linux should work too.

**Without installing anything:** download the file for your computer from the
[latest release](https://github.com/vonox7/christmas-eve-game/releases/latest) and start it.
Saved games and keepsake stories go into the folder next to it. The files are not signed, so the
computer asks once:
- **Mac** (Apple chips): unzip, then double-click. If the Mac refuses, open System Settings →
  Privacy & Security and click **Open Anyway**.
- **Windows**: double-click; on the blue warning click **More info** → **Run anyway**.
- **Linux**: `tar -xzf die-reise-nach-bethlehem-linux.tar.gz && ./die-reise-nach-bethlehem-linux-x64`

**From the source**, with [Bun](https://bun.sh):

```bash
bun install && bun run start
```

1. The TV page opens in Chrome (otherwise open `http://localhost:3000/tv`). Make it full screen
   (F11, on a Mac ⌃⌘F) and click once so the TV may play sound. If the computer asks whether the
   game may accept incoming connections, allow it, or the phones can't join.
2. Everyone scans the QR code on the TV, types their name and picks a role.
3. Press **Los geht's** on the TV (or Enter). Everyone draws a personality card and packs one thing;
   the story starts when all are ready.

Keep the computer on power with screen sleep off. A player named **Mama** or **Papa** (any case) gets
a simple phone: only their own decisions, no menu, no Weiter, no song buttons. The others help along.

## How it plays

- **Before the story** everyone picks a **role** (Maria, Josef, Hirte, Hirtin, Sterndeuter,
  Sterndeuterin, Hirtenbub), draws three **personality cards** and keeps one (a good and a weak side,
  e.g. *Tierfreundin* or *Angsthase*), and packs **one thing** out of 14 (Seil, Laterne, Decke,
  Honigtopf, …). Each thing exists only once and is needed in several scenes.
- **A practice round** with fixed dice explains the rules before chapter 1.
- The angel **Gabriel** leads through **six chapters**: Verkündigung, Reise, Herbergssuche, Hirten,
  Stern, Krippe. The group **votes** where to go, and again and again chooses **who** steps forward.
  A ▲ (helps) or ▼ (hinders) next to a person says why: their card, role or thing.
- Whoever steps forward **rolls a die** on their phone and needs 4 or more. The good side of a fitting
  card gives two dice (the better counts), the weak side two dice (the worse counts), a fitting role
  +1. A fitting thing makes it work for sure. If a roll fails, the group may send someone else to try.
- Characters are answered by choosing a sentence on the phone, which the player then reads aloud.
- **Group games**: candles in sync, driving the donkey, a password, estimating and herding sheep, the
  star's path. Three tries each; after the third the angel helps, and the story goes on a little
  differently.
- **Decisions carry on**: a donkey that was fed finds the way later, a kind innkeeper sends bread,
  what was told to Herod decides the way home.
- **At the manger** everyone gives the child their thing (or a song) and gets a personal blessing.
  Two carols are sung along: *Ihr Kinderlein, kommet* and *O du fröhliche*.
- At the end a **keepsake story** of this evening is shown at `/story` and saved in `stories/`.

## During the game

The game is saved after every step (`state/`). If the server or the computer restarts, it continues
where it stopped, paused.

- **Phones** (except Mama's and Papa's) have a small **⋯** menu: *Pause* and *Einen Schritt zurück*
  (the last question is asked again).
- **Starting over**: pause, then **Neues Spiel beginnen** on the TV throws the saved game away.
- A tiny grey **status line** at the bottom left of the TV shows the game's step and how many lines
  were played with a voice or read aloud.

Keyboard on the computer:

| Key | Action |
| --- | --- |
| Space | Pause / continue |
| U | Undo: back to the last question |
| N | Skip the current step |
| R | Say the current line again |
| → / ← | Next / previous verse while singing (phones can do this too) |
| Enter | Start the game; end a song; Weiter after a line was read aloud |

## Practice and testing

| Command | What it does |
| --- | --- |
| `bun run probe` | A real game where 3 bots fill seats |
| `bun run sim` | Bots play a whole game fast, voices off; press **Los geht's** on the TV page (saves to `state/practice/`) |
| `bun run sims` | 34 bot games (10 each with 2, 3 and 4 players, 2 each with 5 and 6) |
| `bun run demo` | Records every screen to `public/demo.json`; view at `/tv?demo=0` (← / → to step) |
| `bun run check` | Type check and the fast tests |
| `bun run test:full` | Every test, every kind of party through the whole story (about a minute) |
| `bun run build` | The whole game as one file in `dist/` (`--all`: for Mac, Windows and Linux) |

---

## For developers and agents

### One file to share

`bun run build` packs the server, the TV and phone pages, the voices and the emoji pictures into one
binary (about 100 MB, mostly the Bun runtime) that runs without Bun or the source. Start it, and
the TV page opens in Chrome. Saved games (`state/`) and keepsake stories (`stories/`) go into the
folder next to it. The binary only plays the voices built into it; it never makes new ones.
`bun run build --all` makes one each for Mac (Apple chips), Windows and Linux.
The binary never reads a `.env` or `bunfig.toml` from the folder it starts in. Every push to `main`
does that on GitHub (`.github/workflows/release.yml`, on a Mac runner so the Mac file gets signed):
tests, build, and the files of the one release `latest` are replaced, titled with the build time.

### Ground rules

- **TypeScript only**, also in the browser (Bun bundles `client/*.html` and their `.ts`). No `.js` files.
- **Chrome is the only TV target.** No fallbacks for other browsers.
- **Code, comments, commands and logs in English; everything on screen in Austrian German** that
  ages 10–80 understand: short sentences, no anglicisms, no jokes that need explaining.
- **Never spend Gemini requests without the owner's OK.** Every text change makes new voice lines,
  and the daily limit is 100. Tests can't reach any paid service: `tests/preload.ts` removes the keys,
  sets `VOICE_ENGINE=off` and makes every request outside localhost fail.
- **Lines about the acting person have both gender forms** (`{ m, f }`), chosen by the role, not by
  the player. Spoken lines never contain player names, so every line can be made in advance.
- `bun test` must stay fast (it samples about 5% of parties); `bun run test:full` is the real check
  after any change to the story.

### How it fits together

- `server/index.ts` starts everything and opens the TV page in Chrome (not when a TV page reconnects
  after a restart); `server/app.ts` is the HTTP and WebSocket server (TV, phones, `/voices/` and the other files in `public/`,
  `/story`) and lists every line the story can say (`likelyLines()`).
- `server/engine/game.ts` runs the evening step by step (say, show, task, roll, song, …). Every step
  goes into a journal, which makes saving, resuming, pause and undo work. `bots.ts` plays for missing
  people and in tests.
- `server/story/` is the story as a fixed graph of 147 nodes:
  - `types.ts`: node kinds (vote, spotlight, roll, dialogue, challenge, gift, …), conditions and effects
  - `rules.ts`: the pure rules (which options are open, roll bonuses, what an outcome does), shared by
    the game, the bots and the tests
  - `chapters/`: the nodes, `0-probe.ts` is the practice round; `items.ts`: the 14 things;
    `lines.ts`: `N` (narrator), `G` (Gabriel), `C` (character) helpers
  - `check.ts`: `validate()` checks the graph's shape; `explore()` walks every possible outcome for a
    party with the real rules
- `server/content/`: roles and cards (`cast.ts`), group games (`challenges.ts`), Bible verses
  (Menge-Bibel) and songs (`bible.ts`), voice moods (`moods.ts`).
- `server/voice.ts`: the voices (below).
- `client/`: the TV view (`tv.*`, a paper-cut stage in three.js in `diorama.ts` and `scene.ts`), the
  phone view (`phone.*`), sound (`audio.ts`). Emoji show as the same pictures on every phone; after
  using a new emoji anywhere in the code, run `bun run emoji`.
- `tests/`: unit tests (story graph, rules, game, voices) and end-to-end tests (a real server, bots,
  a fake TV).
- `plan/options.html`: the early planning document, kept for history.

### Voices

The narrator, Gabriel and the characters speak with Gemini's German text-to-speech, with a mood per
line. Every line is made once in advance and kept in `public/voices/<sha1>.webm` (Opus, 40 kbit/s: a tenth
of a WAV, hardly different to listen to). The hash covers model, voice, style and text: change any of
them and the line needs making again. If a line has no voice, the TV shows **Bitte laut vorlesen**;
someone reads it aloud and taps **Weiter** (or Enter). There is no stand-in voice on purpose.

Making missing lines (after changing the story's texts, with the owner's OK):

1. `cp .env.example .env` and add `GEMINI_API_KEY` (paid; the whole story costs well under a dollar).
2. Install ffmpeg (on a Mac: `brew install ffmpeg`); it turns Gemini's WAVs into Opus.
3. `bun run prerender`. It makes every line the story can say, up to Gemini's daily limit (Tier 1:
   100 a day, 10 a minute), and says what is still missing. Run it again the next day until nothing
   is missing. `bun run check-keys` shows how many lines are there.
4. Commit the new files in `public/voices/`.

Only `prerender` makes voices; the game itself never calls Gemini, key or not. Nothing about
Gemini's limits is counted or kept: `prerender` stays under the per-minute limit, pauses when
Gemini says "too fast", and stops when Gemini says the day's allowance is used up.

### Changing the story

1. Edit or add nodes in `server/story/chapters/`. Use the `N`/`G`/`C` helpers, both gender forms for
   the actor, and keep at least one option per vote that needs nothing.
2. `bun run test:full`: proves that every node is reachable, the end is reachable from every node, and
   no party of any roles, cards and things can get stuck.
3. `bun run sims` to see the ways the bots take, then play it yourself with `bun run probe`.
4. Only then make the new voice lines (see Voices), with the owner's OK.

### Where things are kept

| Path | What | In git |
| --- | --- | --- |
| `public/voices/` | Gemini voice lines (Opus); the TV loads the one the server names per step | yes |
| `public/emoji/` | Emoji pictures, made by `bun run emoji` | yes |
| `state/` | Saved game and `history.json` (bots: `state/practice/`) | no |
| `stories/` | Keepsake story of every finished evening (HTML and JSON) | no |
| `.env` | Settings and keys (see `.env.example`) | no |

Settings (`.env` or the environment): `GEMINI_API_KEY`, `GEMINI_RPM`,
`GEMINI_TTS_MODEL`, `VOICE_ENGINE=off` (no voices), `PORT` (3000), `NO_BROWSER` (don't open Chrome).
For practice runs: `BOTS` (bots filling seats), `FAKE_TV`, `FAST` (quicker timers), `DEV` (rebuilds
the pages on change).

### Licence and credits

- The game's code and texts: MIT (see `LICENSE`).
- Bible text: Menge-Bibel (Hermann Menge, 1939), public domain. Carols: traditional, public domain.
- Fonts: Fraunces, Literata and Atkinson Hyperlegible (SIL Open Font License). 3D: three.js (MIT).
