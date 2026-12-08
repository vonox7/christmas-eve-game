# Die Reise nach Bethlehem

A Christmas Eve game for the whole family: the nativity story as a small role-playing game (a very
gentle D&D), played together in front of the TV. A Mac runs the game and shows the TV view in
Chrome; everyone plays on their own phone over the home Wi-Fi. No app to install, no account.

- **2–7 players**, made for 4. Written for players around 70: big buttons, one decision at a time,
  everything on screen in simple Austrian German.
- **About 40 minutes** of story, plus a few minutes to join. Measured in 10 bot rehearsals with
  4 players: 39–42 minutes at a family's pace, never under 26 even if every button were pressed at once.
- **Free and offline**: the story's voices come with the game, no keys needed.

## Play it

You need a Mac with [Bun](https://bun.sh) and Chrome, a TV connected to the Mac (HDMI or AirPlay),
and phones on the same Wi-Fi.

```bash
git clone <this repository>
cd die-reise-nach-bethlehem
bun install
bun run check-keys        # optional: says how many story lines have a voice
```

On the evening:

1. Mac on power, screen sleep off, on the same Wi-Fi as the phones.
2. `bun run start`. If macOS asks whether `bun` may accept incoming connections, allow it (or the
   phones can't join).
3. Open `http://localhost:3000/tv` in Chrome on the TV, full screen (⌃⌘F), and click once so the
   TV may play sound.
4. Everyone scans the QR code on the TV, types their name and picks a role.
5. Press **Los geht's** on the TV (or Enter). Everyone draws a personality card and packs one thing;
   the story starts when all are ready.

A player named **Mama** or **Papa** (any case) gets a simple phone: only their own decisions, no
menu, no Weiter, no song buttons. The others help along.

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

The game is saved after every step (`state/`). If the server or the Mac restarts, it continues where
it stopped, paused.

- **Phones** (except Mama's and Papa's) have a small **⋯** menu: *Pause* and *Einen Schritt zurück*
  (the last question is asked again).
- **A line without a voice** stays on the TV with **Bitte laut vorlesen**: someone reads it aloud and
  taps **Weiter** on their phone (or Enter on the laptop).
- **Starting over**: pause, then **Neues Spiel beginnen** on the TV throws the saved game away.
- A tiny grey **status line** at the bottom left of the TV shows what the game and the voices are doing.

Keyboard on the Mac:

| Key | Action |
| --- | --- |
| Space | Pause / continue |
| U | Undo: back to the last question |
| N | Skip the current step |
| R | Say the current line again |
| → / ← | Next / previous verse while singing (phones can do this too) |
| Enter | Start the game; end a song; Weiter after a line was read aloud |

## Voices

The narrator, Gabriel and the characters speak with Gemini's German voices. The lines are made once
in advance and come with the game in `voices/` as small Opus files (40 kbit/s WebM: a tenth of a WAV,
hardly different to listen to; about 20 MB for the whole story). Playing them needs no key and no
extra tools. `bun run check-keys` says how many of the story's lines have one; a line without a voice
is read aloud by someone (see above). There is no stand-in voice on purpose: mixing voices sounds odd.

**Making missing lines** (only needed after changing the story's texts):

1. `cp .env.example .env` and add `GEMINI_API_KEY` (paid, but the whole story costs well under a dollar).
2. `brew install ffmpeg` (turns Gemini's WAVs into Opus).
3. Stop the server, then `bun run prerender`. It makes every line the story can say, up to Gemini's
   limit of 100 lines a day (Tier 1, 10 a minute), and says what is still missing. Run it again the
   next day until nothing is missing.
4. Commit the new files in `voices/` so everyone else gets them.

A line is only made again when its text, mood or voice changes, so prerender once the story is final.
With a key, the server also makes missing lines in the background at every start, but keeps 40 of
the day's lines free for the game itself. The day's count is kept in `voices/gemini-usage.json`
(not in git).

**Mac voices instead** (free, made on the spot): set `VOICE_ENGINE=macos` in `.env`. The better ones
are a free download: System Settings › Accessibility › Read & Speak › System voice › Manage Voices…
› German: Anna, Petra, Helena, Yannick, Markus, Viktor and Martin (Premium or Enhanced).
`bun run check-keys` shows which speaker gets which voice.

## Make it yours

- **Bible verses** are from the Menge-Bibel (public domain). For another translation, put the verses
  in `bible.local.json` next to `package.json` (git ignores it), e.g.
  `{"inn": {"ref": "Lukas 2,7", "text": "…"}}`. The keys are in `server/content/bible.ts`.
- **Sing-along recordings** (optional, not included): `public/music/come_little_children.mp3` and
  `public/music/o_how_joyfully.mp3` play under the lyrics.
- **Emoji** show as Apple's pictures on every phone, so Android and iPhone look the same. After using
  a new emoji anywhere in the code, run `bun run emoji`.

## Practice and testing

| Command | What it does |
| --- | --- |
| `bun run probe` | A real game where 3 bots fill seats, with your voice setting |
| `bun run sim` | Bots play a whole game fast with a fake TV, voices off (saves to `state/practice/`) |
| `bun run sims` | 34 bot games (10 each with 2, 3 and 4 players, 2 each with 5 and 6) |
| `bun run demo` | Records every screen to `public/demo.json`; view at `/tv?demo=0` (← / → to step) |
| `bun run check` | Type check and the fast tests |
| `bun run test:full` | Every test, every kind of party through the whole story (about a minute) |

Other pages: `/voices` plays a sample of every speaker.

---

## For developers and agents

### Ground rules

- **TypeScript only**, also in the browser (Bun bundles `client/*.html` and their `.ts`). No `.js` files.
- **Chrome on a Mac is the only TV target.** No fallbacks for other browsers.
- **Code, comments, commands and logs in English; everything on screen in Austrian German** that
  people around 70 understand: short sentences, no anglicisms, no jokes that need explaining.
- **No "Stille Nacht"** anywhere (a test checks the texts).
- **Never spend Gemini requests without the owner's OK.** Every text change makes new voice lines,
  and the daily limit is 100. Tests can't reach any paid service: `tests/preload.ts` removes the keys,
  sets `VOICE_ENGINE=off` and makes every request outside localhost fail.
- **Lines about the acting person have both gender forms** (`{ m, f }`), chosen by the role, not by
  the player. Spoken lines never contain player names, so every line can be made in advance.
- `bun test` must stay fast (it samples about 5% of parties); `bun run test:full` is the real check
  after any change to the story.

### How it fits together

- `server/index.ts` starts everything; `server/app.ts` is the HTTP and WebSocket server (TV, phones,
  `/speak` for voices, `/story`, `/voices`) and lists every line the story can say (`likelyLines()`).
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
- `server/content/`: roles and cards (`cast.ts`), group games (`challenges.ts`), Bible verses and songs
  (`bible.ts`), voice moods (`moods.ts`).
- `server/voice.ts`: the voices. A line's file is `voices/<sha1>.webm`, where the hash covers model,
  voice, style and text; change any of them and the line needs making again.
- `client/`: the TV view (`tv.*`, a paper-cut stage in three.js in `diorama.ts` and `scene.ts`), the
  phone view (`phone.*`), the voice page (`voices.*`), sound (`audio.ts`).
- `tests/`: unit tests (story graph, rules, game, voices) and end-to-end tests (a real server, bots,
  a fake TV).
- `plan/options.html`: the early planning document, kept for history.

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
| `voices/` | Gemini voice lines (Opus) | yes (`gemini-usage.json` no) |
| `public/emoji/` | Apple emoji pictures, made by `bun run emoji` | yes |
| `state/` | Saved game and `history.json` (bots: `state/practice/`) | no |
| `stories/` | Keepsake story of every finished evening (HTML and JSON) | no |
| `cache/` | Local leftovers | no |
| `.env` | Settings and keys (see `.env.example`) | no |

Settings (`.env` or the environment): `VOICE_ENGINE` (`gemini` default, `macos`, `off`),
`GEMINI_API_KEY`, `GEMINI_RPM`, `GEMINI_RPD`, `GEMINI_TTS_MODEL`, `PORT` (3000). For practice runs:
`BOTS` (bots filling seats), `FAKE_TV`, `FAST` (quicker timers), `DEV` (rebuilds the pages on change).

### Licence and credits

- The game's code and texts: MIT (see `LICENSE`).
- Bible text: Menge-Bibel (Hermann Menge, 1939), public domain. Carols: traditional, public domain.
- Emoji pictures: Apple, via `emoji-datasource-apple`. Apple's artwork is not freely licensed: fine
  for playing at home, but think twice before publishing this repository openly.
- Fonts: Fraunces, Literata and Atkinson Hyperlegible (SIL Open Font License). 3D: three.js (MIT).
