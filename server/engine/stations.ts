// The six stations. Fixed structure, live content: every station gives every player
// something to do, and stations 1–5 each carry one planned mishear (the running gag).
import { MOODS } from "../content/moods.ts";
import { TRAIT_LINES, type StationId, type StationScript } from "../content/scripts.ts";
import type { Game } from "./game.ts";
import { characterOf } from "./template.ts";

type Station<K extends StationId> = (g: Game, s: StationScript<K>) => Promise<void>;

const annunciation: Station<"annunciation"> = async (g, s) => {
  await g.say("Erzähler", s.intro);
  await g.task({ control: "tap", prompt: "Zünde deine Kerze an, damit Gabriel den Weg nach Nazareth findet.", label: "Kerze anzünden", assignees: g.allIds() });
  await g.say("Gabriel", s.gabriel_entrance, "gabriel");
  const mary = g.speakerFor({ groups: ["mary"] });
  await g.speech({ speakerId: mary.id, prompt: s.mary_question, suggestions: s.suggestions, character: "Gabriel", voice: "gabriel", situation: "Gabriel hat Maria gerade die Geburt Jesu verkündet und fragt nach ihrer Antwort.", mishear: true });
  g.prefetchNext();
  const vote = await g.task({ control: "vote", prompt: "Wie erfährt Josef davon?", options: s.ways_to_say.map((o) => o.label), assignees: g.allIds() });
  const chosen = s.ways_to_say[Number(vote.result!.winner)];
  g.addLog(`Josef erfuhr es so: ${chosen.label}.`);
  await g.say("Erzähler", chosen.outcome);
  await g.say("Erzähler", s.closing);
  await g.verse("annunciation");
};

const journey: Station<"journey"> = async (g, s) => {
  await g.say("Erzähler", `${s.intro} ${g.traitLine(TRAIT_LINES)}`);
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
  await g.task({ control: "beat", prompt: "Tippe im Takt, damit der Esel über den Pass kommt!", label: "Hü!", taps: 6, assignees: g.allIds() });
  const speaker = g.speakerFor({ traits: ["animal_lover", "stubborn"], groups: ["joseph"] });
  await g.speech({ speakerId: speaker.id, prompt: s.donkey_prompt, suggestions: s.suggestions, character: "Der Esel", situation: "Der Esel bleibt am steilen Pass stehen und will nicht weiter. Er antwortet eigensinnig, aber gutmütig.", mishear: true });
  g.prefetchNext();
  await g.say("Erzähler", s.closing);
  await g.verse("journey");
};

const inn: Station<"inn"> = async (g, s) => {
  await g.say("Erzähler", `${s.intro} ${g.traitLine(TRAIT_LINES)}`);
  const a = g.speakerFor({ groups: ["joseph"] });
  await g.task({ control: "tap", prompt: "Klopf an die erste Tür!", label: "Klopfen", assignees: [a.id] });
  await g.say(s.innkeeper1.name, s.innkeeper1.greeting, "character");
  await g.speech({ speakerId: a.id, prompt: s.prompt1, suggestions: s.suggestions1, character: s.innkeeper1.name, situation: `${s.innkeeper1.name} ist ein Wirt in Bethlehem, das Haus ist voll. Er bleibt bei Nein, aber auf seine eigene Art.`, mishear: true });
  const guess = await g.task({ control: "guess", prompt: "Wie viele Silberlinge verlangt der nächste Wirt für eine Nacht?", min: 1, max: 50, start: 10, answer: s.price, assignees: g.allIds() });
  const values = guess.result!.values as Record<string, number>;
  const best = Math.min(...Object.values(values).map((v) => Math.abs(v - s.price)));
  const winners = g.players.filter((p) => Math.abs((values[p.id] ?? 0) - s.price) === best);
  await g.say("Erzähler", `${s.price} Silberlinge! Am nächsten dran: ${winners.map((p) => p.name).join(" und ")}. ${winners.some((p) => p.traitId === "bargainer") ? "Ein echter Sparfuchs eben." : "Gut geschätzt!"}`, "narrator", undefined, MOODS.result);
  const b = g.speakerFor({ traits: ["bargainer", "chatterbox"], exclude: [a.id] });
  await g.task({ control: "tap", prompt: "Klopf an die nächste Tür!", label: "Klopfen", assignees: [b.id] });
  await g.say(s.innkeeper2.name, s.innkeeper2.greeting, "character");
  g.prefetchNext();
  await g.speech({ speakerId: b.id, prompt: s.prompt2, suggestions: s.suggestions2, character: s.innkeeper2.name, situation: `${s.innkeeper2.name} hat kein Zimmer mehr, aber einen Stall, und ist herzlich.`, mishear: false });
  await g.say("Erzähler", s.closing);
  await g.verse("inn");
};

const shepherds: Station<"shepherds"> = async (g, s) => {
  await g.say("Erzähler", `${s.intro} ${g.traitLine(TRAIT_LINES)}`);
  const count = await g.task({ control: "guess", prompt: "Zähl die Schafe auf dem Fernseher! Wie viele sind es?", min: 1, max: 60, start: 20, answer: s.sheep, sheep: s.sheep, assignees: g.allIds() });
  const vals = count.result!.values as Record<string, number>;
  const exact = g.players.filter((p) => vals[p.id] === s.sheep);
  await g.say("Erzähler", `Es sind ${s.sheep} Schafe. ${exact.length ? `${exact.map((p) => p.name).join(" und ")} ${exact.length > 1 ? "haben" : "hat"} genau richtig gezählt!` : "Niemand lag ganz richtig, aber die Schafe halten auch nicht still."}`, "narrator", undefined, MOODS.result);
  const find = await g.task({ control: "find", prompt: "Ein Schaf fehlt! Schau auf den Fernseher: Wo versteckt es sich?", options: s.hiding_places, answer: s.hiding_place, assignees: g.allIds() });
  const finders = g.players.filter((p) => find.result!.values![p.id] === s.hiding_place);
  await g.say("Erzähler", `${s.hiding_places[s.hiding_place]}! ${finders.length ? `${finders.map((p) => p.name).join(" und ")} ${finders.length > 1 ? "haben" : "hat"} es gefunden.` : "Das Schaf kommt von selbst heraus und blökt beleidigt."}`, "narrator", undefined, MOODS.result);
  const sleeper = g.playerWithTrait("sleepyhead");
  if (sleeper) {
    await g.say("Erzähler", `Aber ${characterOf(sleeper)} ist am Feuer eingeschlafen! Weckt ${sleeper.name} auf, schnell!`);
    await g.task({ control: "tap", prompt: `Weck ${sleeper.name} auf!`, label: "Aufwecken", assignees: g.allIds().filter((id) => id !== sleeper.id) });
  }
  await g.say("Gabriel", s.angel_entrance, "gabriel");
  const shepherd = g.speakerFor({ groups: ["shepherd"] });
  await g.speech({ speakerId: shepherd.id, prompt: s.shepherd_prompt, suggestions: s.suggestions, character: "Gabriel", voice: "gabriel", situation: "Gabriel hat den Hirten die Geburt verkündet und wartet auf ihre Antwort.", mishear: true });
  g.prefetchNext();
  await g.task({ control: "tap", prompt: "Stimm in den Engelchor ein!", label: "Halleluja!", assignees: g.allIds() });
  await g.say("Erzähler", s.choir_text);
  await g.say("Erzähler", s.closing);
  await g.verse("shepherds");
};

const star: Station<"star"> = async (g, s) => {
  await g.say("Erzähler", `${s.intro} ${g.traitLine(TRAIT_LINES)}`);
  const first = g.speakerFor({ groups: ["magus"] });
  await g.task({ control: "pass", prompt: "Gib die Laterne an jemanden weiter, der sie noch nicht hatte.", holder: first.id, assignees: g.allIds() });
  await g.say("Erzähler", s.lantern_text);
  await g.say("König Herodes", s.herod_entrance, "character");
  const sd = g.speakerFor({ groups: ["magus"] });
  await g.speech({ speakerId: sd.id, prompt: s.herod_prompt, suggestions: s.suggestions, character: "König Herodes", situation: "König Herodes ist misstrauisch und freundlich zugleich; er will wissen, wo das Kind ist. Er bleibt höflich, kein Drohen, keine Gewalt.", mishear: true });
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
    const w = await g.thinking(g.narrator.wish(p.id, said, g.ctx()), "Maria hört zu …");
    g.blessings[p.id] = w.blessing;
    g.announce([{ text: w.reply, kind: "character", who: p.roleId === "mary" ? "Josef" : "Maria", mood: w.mood }, { text: w.blessing, kind: "gabriel", who: "Gabriel", mood: MOODS.blessing }]);
    await g.say(p.roleId === "mary" ? "Josef" : "Maria", w.reply, "character", undefined, w.mood);
  }
  await g.verse("manger");
  for (const p of g.orderedPlayers()) await g.blessing(p.id, g.blessings[p.id]);
  const keepsake = g.narrator.keepsake(g.ctx(), g.blessings);
  await g.song("o_how_joyfully");
  g.keepsake = await g.thinking(keepsake, "Gabriel schreibt eure Geschichte auf …");
  await g.say("Erzähler", s.closing);
  await g.verse("closing");
};

export const STATIONS: { [K in StationId]: Station<K> } = { annunciation, journey, inn, shepherds, star, manger };
