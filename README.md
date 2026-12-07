# Die Reise nach Bethlehem

A family game for Christmas Eve: the nativity story in six stations, played together in front of
the TV. The laptop runs the game and shows the TV view in Chrome; everyone joins with their phone
over the home Wi-Fi. 2–7 players (made for 4), about 25 minutes.

Everything on screen is in (Austrian) German and written for players around 70. Code, commands
and logs are in English.

## Setup (once)

```bash
bun install
cp .env.example .env      # optional: only needed to change the defaults below
bun run check-keys        # shows which voices each speaker gets and plays two test lines
```

Out of the box the game is **free and offline**:

| What | Default (free) | Optional (paid) |
| --- | --- | --- |
| Voices | The Mac's own German voices (`say`) | `VOICE_ENGINE=gemini` + `GEMINI_API_KEY` |
| Narrator | Prepared texts, 2 variants per station (the next evening gets the other one) | `NARRATOR=claude` + `ant auth login` (live, different every time) |

**Better voices, still free:** System Settings › Accessibility › Read & Speak › System voice ›
Manage Voices… › German: download Anna, Petra, Helena, Yannick, Markus, Viktor and Martin
(Premium or Enhanced). The game picks them up automatically; `bun run check-keys` shows which
speaker gets which voice. There are no Austrian voices on macOS; the Austrian touch is in the words.

**Gemini voices:** Gemini makes at most 10 lines a minute and **100 lines a day** (Tier 1).
Every line is kept in `cache/voices/` for good (restarts and code changes don't lose it; only a
line whose text, mood or voice changes is made again), so the evening mostly plays from the
cache. Run `bun run prerender` (server stopped) on the days before: it makes every likely line,
up to the day's 100, and says what is still missing; run it again the next day. The server also
fills the cache at every start, but leaves 40 of the day's lines for the game itself. There is no
stand-in voice: a line Gemini cannot make in time stays on the TV with **Bitte laut vorlesen**,
and someone reads it aloud. The tiny status line shows how many of today's lines are used.

**Bible verses:** the Menge-Bibel (public domain). To use another translation, put the verses in
`bible.local.json` (git ignores it), e.g. `{"inn": {"ref": "Lk 2,7", "text": "…"}}`.

**Family details (optional):** without `family.json` everyone simply types their name on the
phone. To have names ready to tap, add photos and give the live narrator a few family memories,
copy `family.example.json` to `family.json` and edit it (photo file names refer to `photos/`).
`family.json` and the photos stay on the laptop (git ignores them).

## On Christmas Eve

1. Laptop and phones on the same Wi-Fi. Laptop on power, screen sleep off.
2. `bun run start`
3. Open the TV address it prints (`http://localhost:3000/tv`) in Chrome, full screen (⌃⌘F),
   and allow the microphone.
4. Everyone opens the phone address shown on the TV, types their name and picks a role.
5. Press **Los geht's** on the TV (or Enter).

The microphone only listens after the speaker taps **Jetzt sprechen** on their phone (or M on the
laptop). Tasks can fail; each gets 3 tries, after the third one the angel helps out.

Everyone's phone has a small **⋯** menu with *Pause* and *Einen Schritt zurück* (undo: the last
question is asked again). The game is saved after every step in `state/`: if the server is
restarted, it continues where it stopped, paused. To throw away a saved game (e.g. after a trial
run), press *Neues Spiel beginnen* on the TV's pause screen. A tiny grey status line at the bottom
left of the TV shows what the game and the voices are doing.

Keyboard on the laptop (shown only on the setup screen):

| Key | Action |
| --- | --- |
| Space | Pause / continue |
| U | Undo: back to the last question |
| M | Microphone on / off for the current speaker |
| N | Skip the current step |
| R | Repeat the last line |
| T | Type what someone said (if the microphone missed it) |
| → / ← | Next / previous verse in a song (phones can do this too) |
| Enter | Start the game; end a song |

Optional sing-along recordings: `public/music/come_little_children.mp3` and
`public/music/o_how_joyfully.mp3`.

## Practice and development

```bash
bun run probe            # real game with 3 bots filling seats (uses your voice setting)
bun run sim              # bots play everything, fast, with a fake TV (voices off: free; saves to state/practice)
bun run demo             # records every screen to public/demo.json; then /tv?demo=0 (Page Up/Down)
bun run check            # type check + all tests (never call Gemini or Claude, see tests/preload.ts)
```

Paid helpers (they always use Claude; sign in with `ant auth login` first):

```bash
bun run prepare-drafts   # drafts more prepared variants per station into drafts/stations.json
bun run playthrough      # Claude plays whole games and writes reports to playthroughs/
```

Other routes: `/voices` plays every speaker's voice, `/story` shows the keepsake story after the game.

## Layout

- `server/`: Bun server, game engine (`engine/`), story content (`content/`), narrator (`narrator/`), voices (`voice.ts`)
- `client/`: TV view (`tv.*`, paper-cut background in `diorama.ts` + `scene.ts`), phone view (`phone.*`), voice page
- `scripts/`: setup check, drafts, demo recording, Claude playthroughs
- `tests/`: unit and end-to-end tests (bots play full games with 2–7 players)
