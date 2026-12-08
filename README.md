# Die Reise nach Bethlehem

A family game for Christmas Eve: the nativity story as a small, simple role-playing game (think
D&D or Baldur's Gate, much simpler), played together in front of the TV. The laptop runs the game
and shows the TV view in Chrome; everyone joins with their phone over the home Wi-Fi. 2–7 players
(made for 4), about 30 minutes.

How it plays:
- Everyone picks a **role** (Maria, Josef, Hirte, …), draws three **personality cards** and keeps
  one (a good and a weak side), and packs **two things** (rope, lantern, honey, …; each thing
  exists only once).
- The angel Gabriel leads through **six chapters**. The group decides where to go, and again and
  again **who** steps forward. Fitting cards, roles and things are marked ▲ (helps) or ▼ (hinders).
- Whoever steps forward **rolls a die** on their phone (need 4 or more): a fitting card gives two
  dice and the better one counts, the weak side the worse one, a fitting role +1. A fitting thing
  can be used up instead, and then it works for sure. Things get used, lost, given away and found.
- Characters are answered by choosing a sentence on the phone, which the player then reads out.
- Some decisions carry on: a donkey that was fed finds the way later; a kind innkeeper sends
  bread; what was told to Herod decides the way home.
- At the manger everyone gives the child one of their things (or a song) and gets a blessing.

The story is a fixed graph of 135 nodes in `server/story/`. A test walks **every** possible way
through it for every kind of party, so no choice of roles, cards and things can get the evening
stuck.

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

All texts are written in advance; nothing else costs money.

**Better voices, still free:** System Settings › Accessibility › Read & Speak › System voice ›
Manage Voices… › German: download Anna, Petra, Helena, Yannick, Markus, Viktor and Martin
(Premium or Enhanced). The game picks them up automatically; `bun run check-keys` shows which
speaker gets which voice. There are no Austrian voices on macOS; the Austrian touch is in the words.
Mac voices are quick to make, so they only go to a temporary folder; `cache/voices/` keeps
Gemini's voices alone.

**Gemini voices:** Gemini makes at most 10 lines a minute and **100 lines a day** (Tier 1).
Every line is kept in `cache/voices/` for good (restarts and code changes don't lose it; only a
line whose text, mood or voice changes is made again), so the evening mostly plays from the
cache. The lines are saved as Opus (40 kbit/s WebM): a tenth of a WAV's size and hardly different
to listen to. Saving them needs ffmpeg (`brew install ffmpeg`); playing them does not. Run `bun run prerender` (server stopped) on the days before: it makes every likely line,
up to the day's 100, and says what is still missing; run it again the next day. Every change to
the story's texts means new lines, so only prerender once the story is final. The server also
fills the cache at every start, but leaves 40 of the day's lines for the game itself. There is no
stand-in voice: a line Gemini cannot make in time stays on the TV with **Bitte laut vorlesen**,
someone reads it aloud and taps **Weiter** on their phone (or Enter on the laptop). The tiny status line shows how many of today's lines are used.

**Bible verses:** the Menge-Bibel (public domain). To use another translation, put the verses in
`bible.local.json` (git ignores it), e.g. `{"inn": {"ref": "Lk 2,7", "text": "…"}}`.

**Mama and Papa:** a player who types the name *Mama* or *Papa* gets a simple phone: only their
own decisions, no menu, no Weiter, no song buttons. Everyone else can help along.

## On Christmas Eve

1. Laptop and phones on the same Wi-Fi. Laptop on power, screen sleep off.
2. `bun run start`
3. Open the TV address it prints (`http://localhost:3000/tv`) in Chrome, full screen (⌃⌘F).
4. Everyone opens the phone address shown on the TV, types their name and picks a role.
5. Press **Los geht's** on the TV (or Enter). Everyone picks a card and packs two things; the
   story starts when all are ready.

Group tasks (candles, donkey, password, lost sheep, star path) can fail; each gets 3 tries, after
the third one the angel helps out, and the story goes on a little differently.

Everyone's phone (except Mama's and Papa's) has a small **⋯** menu with *Pause* and *Einen Schritt zurück* (undo: the last
question is asked again). The game is saved after every step in `state/`: if the server is
restarted, it continues where it stopped, paused. To throw away a saved game (e.g. after a trial
run), press *Neues Spiel beginnen* on the TV's pause screen. A tiny grey status line at the bottom
left of the TV shows what the game and the voices are doing.

Keyboard on the laptop (shown only on the setup screen):

| Key | Action |
| --- | --- |
| Space | Pause / continue |
| U | Undo: back to the last question |
| N | Skip the current step |
| R | Repeat the last line |
| → / ← | Next / previous verse in a song (phones can do this too) |
| Enter | Start the game; end a song; Weiter after a line was read aloud |

Optional sing-along recordings: `public/music/come_little_children.mp3` and
`public/music/o_how_joyfully.mp3`.

## Practice and development

```bash
bun run probe            # real game with 3 bots filling seats (uses your voice setting)
bun run sim              # bots play everything, fast, with a fake TV (voices off: free; saves to state/practice)
bun run sims             # 34 bot games (10× 2, 3 and 4 players, 2× 5 and 6), each a different way
bun run demo             # records every screen to public/demo.json; then /tv?demo=0 (Page Up/Down)
bun run check            # type check + all tests (never call Gemini, see tests/preload.ts)
bun run test:full        # all tests, with every party through the whole story graph (a few minutes)
```

`bun test` stays fast: it walks about 5% of the parties through the story graph and plays 9 bot
games. `bun run test:full` checks every party and plays all 34 games; run it after changing the story.

Other routes: `/voices` plays every speaker's voice, `/story` shows the keepsake story after the game.

## Layout

- `server/`: Bun server, game engine (`engine/`), story graph and its rules (`story/`, chapters in
  `story/chapters/`), roles, cards, songs and group tasks (`content/`), voices (`voice.ts`)
- `client/`: TV view (`tv.*`, paper-cut background in `diorama.ts` + `scene.ts`), phone view (`phone.*`), voice page
- `scripts/`: setup check, voice prerender, bot game matrix (`sims.ts`), demo recording
- `tests/`: unit and end-to-end tests (bots play full games with 2–7 players)
