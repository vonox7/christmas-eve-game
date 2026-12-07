// The six stations. Fixed structure, live content: every station gives every player something
// to do, most stations have a group challenge that can fail (and is tried again, three times at
// most), and stations 1–5 carry the running gag: Gabriel mishears one sentence, and it stays.
import { ARROWS, DIRECTIONS, PASSWORDS, sheepClues } from "../content/challenges.ts";
import { MOODS } from "../content/moods.ts";
import { TRAIT_LINES, type StationId, type StationScript } from "../content/scripts.ts";
import type { Game } from "./game.ts";
import { characterOf } from "./template.ts";
import type { TaskView } from "./types.ts";
import { shuffle } from "./util.ts";

type Station<K extends StationId> = (g: Game, s: StationScript<K>) => Promise<void>;

/** All taps fall within the window: the group did it together. */
const together = (v: TaskView) => {
  const times = Object.values(v.result?.values ?? {}).map(Number);
  return times.length === v.assignees.length && Math.max(...times) - Math.min(...times) <= (v.windowMs ?? 3000);
};

/** The plurality of the group picked the right option. */
const groupRight = (v: TaskView) => v.result?.winner === String(v.answer);

/** Intro plus an optional personality line, as two lines so the intro's voice can be prepared. */
async function intro(g: Game, text: string) {
  await g.say("Erzähler", text);
  const extra = g.traitLine(TRAIT_LINES);
  if (extra) await g.say("Erzähler", extra);
}

const annunciation: Station<"annunciation"> = async (g, s) => {
  await g.say("Erzähler", s.intro);
  await g.challenge("candles", () => ({
    control: "sync", prompt: "Zündet eure Kerzen an, alle gleichzeitig!", label: "Kerze anzünden", windowMs: 3000, assignees: g.allIds(),
  }), together);
  await g.say("Gabriel", s.gabriel_entrance, "gabriel");
  const mary = g.speakerFor({ groups: ["mary"] });
  await g.speech({ speakerId: mary.id, prompt: s.mary_question, suggestions: s.suggestions, replies: s.replies, character: "Gabriel", role: "gabriel", voice: "gabriel", situation: "Gabriel hat Maria gerade die Geburt Jesu verkündet und fragt nach ihrer Antwort.", mishear: true });
  g.prefetchNext();
  const vote = await g.task({ control: "vote", prompt: "Wie erfährt Josef davon?", options: s.ways_to_say.map((o) => o.label), assignees: g.allIds() });
  const chosen = s.ways_to_say[Number(vote.result!.winner)];
  g.addLog(`Josef erfuhr es so: ${chosen.label}.`);
  await g.say("Erzähler", chosen.outcome);
  await g.say("Erzähler", s.closing);
  await g.verse("annunciation");
};

const journey: Station<"journey"> = async (g, s) => {
  await intro(g, s.intro);
  const pack = await g.task({ control: "pack", prompt: "Was packst du für die Reise ein? Du darfst eine Sache mitnehmen.", options: s.items, assignees: g.allIds() });
  for (const p of g.players) {
    const idx = Number(pack.result!.values![p.id] ?? 0);
    p.item = s.items[idx];
  }
  g.addLog(`Eingepackt: ${g.players.map((p) => `${p.name} nahm ${p.item} mit`).join(", ")}.`);
  await g.say("Erzähler", s.obstacle);
  const vote = await g.task({ control: "vote", prompt: "Was macht ihr?", options: s.solutions.map((o) => o.label), assignees: g.allIds() });
  const chosen = s.solutions[Number(vote.result!.winner)];
  g.addLog(`Am Hindernis entschieden sie: ${chosen.label}.`);
  await g.say("Erzähler", chosen.outcome);
  // A shared goal against the clock: fast tappers can make up for slow ones.
  await g.challenge("donkey", () => ({
    control: "beat", prompt: "Tippt alle so schnell ihr könnt, damit der Esel über den Pass kommt!", label: "Hü!", taps: 8, limitMs: 15000, assignees: g.allIds(),
  }), (v) => Object.values(v.progress).reduce((a, b) => a + b, 0) >= (v.taps ?? 8) * v.assignees.length);
  const speaker = g.speakerFor({ traits: ["animal_lover", "stubborn"], groups: ["joseph"] });
  await g.speech({ speakerId: speaker.id, prompt: s.donkey_prompt, suggestions: s.suggestions, replies: s.replies, character: "Der Esel", role: "donkey", situation: "Der Esel bleibt am steilen Pass stehen und will nicht weiter. Er antwortet eigensinnig, aber gutmütig.", mishear: true });
  g.prefetchNext();
  await g.say("Erzähler", s.closing);
  await g.verse("journey");
};

const inn: Station<"inn"> = async (g, s) => {
  await intro(g, s.intro);
  const a = g.speakerFor({ groups: ["joseph"] });
  await g.task({ control: "tap", prompt: "Klopf an die erste Tür!", label: "Klopfen", assignees: [a.id] });
  await g.say(s.innkeeper1.name, s.innkeeper1.greeting, "character");
  await g.speech({ speakerId: a.id, prompt: s.prompt1, suggestions: s.suggestions1, replies: s.replies1, character: s.innkeeper1.name, role: "innkeeper", situation: `${s.innkeeper1.name} ist ein Wirt in Bethlehem, das Haus ist voll. Er bleibt bei Nein, aber auf seine eigene Art.`, mishear: true });
  const guess = await g.task({ control: "guess", prompt: "Wie viele Silberlinge verlangt der nächste Wirt für eine Nacht?", min: 1, max: 50, start: 10, answer: s.price, assignees: g.allIds() });
  const values = guess.result!.values as Record<string, number>;
  const best = Math.min(...Object.values(values).map((v) => Math.abs(v - s.price)));
  const winners = g.players.filter((p) => Math.abs((values[p.id] ?? 0) - s.price) === best);
  await g.say("Erzähler", `${s.price} Silberlinge! Am nächsten dran: ${winners.map((p) => p.name).join(" und ")}. ${winners.some((p) => p.traitId === "bargainer") ? "Ein echter Sparfuchs eben." : "Gut geschätzt!"}`, "narrator", undefined, MOODS.result);
  // The password: one person knows it and explains it, the others have to guess it.
  const word = g.fresh("password", PASSWORDS);
  const others = shuffle(g.rng, PASSWORDS.filter((w) => w !== word)).slice(0, 3);
  const guessers = g.allIds().filter((id) => id !== a.id);
  await g.say("Erzähler", `Ein Bub kommt gelaufen und flüstert ${a.name} etwas ins Ohr: Die letzte Wirtin in der Gasse macht nur auf, wenn man das Losungswort kennt. ${a.name}, schau auf dein Handy und erklär das Wort den anderen, ohne es auszusprechen!`);
  await g.challenge("password", () => {
    const options = shuffle(g.rng, [word, ...others]);
    return { control: "secret", prompt: `Welches Wort meint ${a.name}?`, options, answer: options.indexOf(word), secret: { holder: a.id, word }, assignees: guessers };
  }, groupRight);
  const b = g.speakerFor({ traits: ["bargainer", "chatterbox"], exclude: [a.id] });
  await g.task({ control: "tap", prompt: "Klopf an die nächste Tür!", label: "Klopfen", assignees: [b.id] });
  await g.say(s.innkeeper2.name, s.innkeeper2.greeting, "character");
  g.prefetchNext();
  await g.speech({ speakerId: b.id, prompt: s.prompt2, suggestions: s.suggestions2, replies: s.replies2, character: s.innkeeper2.name, role: "host", situation: `${s.innkeeper2.name} hat kein Zimmer mehr, aber einen Stall, und ist herzlich.`, mishear: false });
  await g.say("Erzähler", s.closing);
  await g.verse("inn");
};

const shepherds: Station<"shepherds"> = async (g, s) => {
  await intro(g, s.intro);
  const count = await g.task({ control: "guess", prompt: "Zählt die Schafe auf dem Fernseher! Aber Achtung, sie laufen herum. Wie viele sind es?", min: 1, max: 60, start: 20, answer: s.sheep, sheep: s.sheep, assignees: g.allIds() });
  const vals = count.result!.values as Record<string, number>;
  const exact = g.players.filter((p) => vals[p.id] === s.sheep);
  await g.say("Erzähler", `Es sind ${s.sheep} Schafe. ${exact.length ? `${exact.map((p) => p.name).join(" und ")} ${exact.length > 1 ? "haben" : "hat"} genau richtig gezählt!` : "Niemand lag ganz richtig, aber die Schafe halten auch nicht still."}`, "narrator", undefined, MOODS.result);
  // Every phone knows a different place where the lost sheep is not: talk it over.
  const order = shuffle(g.rng, s.hiding_places.map((_, i) => i));
  await g.say("Gabriel", "Ein Schaf fehlt! Jeder von euch hat am Handy einen Hinweis, wo es nicht ist. Lest eure Hinweise laut vor und einigt euch!", "gabriel");
  await g.challenge("lostSheep", (attempt) => ({
    control: "find", prompt: "Wo versteckt sich das Schaf? Redet miteinander!", options: s.hiding_places, answer: s.hiding_place,
    clues: sheepClues(s.hiding_places, s.hiding_place, g.allIds(), attempt, order), assignees: g.allIds(),
  }), groupRight);
  const sleeper = g.playerWithTrait("sleepyhead");
  if (sleeper && g.players.length > 1) {
    await g.say("Erzähler", `Aber ${characterOf(sleeper)} ist am Feuer eingeschlafen! Weckt ${sleeper.name} auf, schnell!`);
    await g.task({ control: "tap", prompt: `Weck ${sleeper.name} auf!`, label: "Aufwecken", assignees: g.allIds().filter((id) => id !== sleeper.id) });
  }
  await g.say("Gabriel", s.angel_entrance, "gabriel");
  const shepherd = g.speakerFor({ groups: ["shepherd"] });
  await g.speech({ speakerId: shepherd.id, prompt: s.shepherd_prompt, suggestions: s.suggestions, replies: s.replies, character: "Gabriel", role: "gabriel", voice: "gabriel", situation: "Gabriel hat den Hirten die Geburt verkündet und wartet auf ihre Antwort.", mishear: true });
  g.prefetchNext();
  await g.challenge("choir", () => ({ control: "sync", prompt: "Halleluja! Alle gleichzeitig!", label: "Halleluja!", windowMs: 3000, assignees: g.allIds() }), together);
  await g.say("Erzähler", s.choir_text);
  await g.say("Erzähler", s.closing);
  await g.verse("shepherds");
};

const star: Station<"star"> = async (g, s) => {
  await intro(g, s.intro);
  const first = g.speakerFor({ groups: ["magus"] });
  const lantern = await g.task({ control: "pass", prompt: "Gib die Laterne an jemanden weiter, der sie noch nicht hatte.", holder: first.id, assignees: g.allIds() });
  await g.say("Erzähler", s.lantern_text);
  // The star shows the way once; the group taps it in turn, in the order the lantern went round.
  const route = Array.from({ length: g.players.length > 2 ? 5 : 4 }, () => Math.floor(g.rng() * DIRECTIONS.length));
  const turns = lantern.chain?.length ? lantern.chain : g.allIds();
  await g.challenge("starPath", () => ({
    control: "route", prompt: "Tippt den Weg des Sterns ein, jeder einen Schritt, der Reihe nach!", options: ARROWS, route, turns, assignees: g.allIds(),
  }), (v) => v.entries?.length === route.length && v.entries.every((d, i) => d === route[i]), async () => {
    await g.show({ kind: "memo", id: g.nextId(), prompt: "Merkt euch den Weg des Sterns!", items: route.map((d) => ARROWS[d]) }, 9000);
  });
  await g.say("König Herodes", s.herod_entrance, "character");
  const sd = g.speakerFor({ groups: ["magus"] });
  await g.speech({ speakerId: sd.id, prompt: s.herod_prompt, suggestions: s.suggestions, replies: s.replies, character: "König Herodes", role: "herod", situation: "König Herodes ist misstrauisch und freundlich zugleich; er will wissen, wo das Kind ist. Er bleibt höflich, kein Drohen, keine Gewalt.", mishear: true });
  g.prefetchNext();
  const vote = await g.task({ control: "vote", prompt: "Wie geht es weiter?", options: s.routes.map((o) => o.label), assignees: g.allIds() });
  const chosen = s.routes[Number(vote.result!.winner)];
  g.addLog(`Nach dem Besuch bei Herodes: ${chosen.label}.`);
  await g.say("Erzähler", chosen.outcome);
  await g.say("Erzähler", s.closing);
  await g.verse("star");
};

const manger: Station<"manger"> = async (g, s) => {
  await g.say("Erzähler", s.intro);
  await g.song("come_little_children");
  for (const p of g.orderedPlayers()) {
    const prompt = g.text(s.gift_prompt, { name: p.name });
    const suggestions = [
      p.item ? `Ich schenke dir ${p.item}.` : "Ich schenke dir mein Lächeln.",
      "Ich wünsche dir Frieden.",
      "Ich wünsche uns allen Gesundheit und Zeit füreinander.",
    ];
    const said = await g.listen(p.id, prompt, suggestions, "dem Kind in der Krippe");
    const w = await g.narrate("wish", () => g.narrator.wish(p.id, said, g.ctx()), "Maria hört zu …");
    g.blessings[p.id] = w.blessing;
    g.announce([{ text: w.reply, kind: "character", who: p.roleId === "mary" ? "Josef" : "Maria", mood: w.mood }, { text: w.blessing, kind: "gabriel", who: "Gabriel", mood: MOODS.blessing }]);
    await g.say(p.roleId === "mary" ? "Josef" : "Maria", w.reply, "character", undefined, w.mood, { speakerId: p.id, text: said });
  }
  await g.verse("manger");
  for (const p of g.orderedPlayers()) await g.blessing(p.id, g.blessings[p.id]);
  // The keepsake story is written while everyone sings (not while replaying a saved game).
  const early = g.replaying ? undefined : g.narrator.keepsake(g.ctx(), g.blessings);
  early?.catch(() => {});
  await g.song("o_how_joyfully");
  g.keepsake = await g.narrate("keepsake", () => early ?? g.narrator.keepsake(g.ctx(), g.blessings), "Gabriel schreibt eure Geschichte auf …");
  await g.say("Erzähler", s.closing);
  await g.verse("closing");
};

export const STATIONS: { [K in StationId]: Station<K> } = { annunciation, journey, inn, shepherds, star, manger };
