// The practice round before chapter 1: one vote, one person steps forward, one roll with fixed
// dice (a 2 that misses, then a 5 when someone else tries; with two dice both show it), so the
// game can be explained the same way every time.
// Nothing here changes the story.
import { G } from "../lines.ts";
import type { StoryNode } from "../types.ts";

export const practice: StoryNode[] = [
  { id: "p.intro", kind: "say", next: "p.vote", lines: [
    G("Bevor die Reise beginnt, machen wir eine Proberunde. Da zählt noch nichts. Ihr sollt nur sehen, wie es geht."),
    G("Zuerst entscheidet ihr gemeinsam. Jeder tippt am Handy auf eine Antwort, und was die meisten wollen, das wird gemacht."),
  ] },
  { id: "p.vote", kind: "vote", prompt: "Probe: Was nehmt ihr als Jause mit?", options: [
    { label: "Ein Butterbrot", next: "p.creek", lines: [G("Ein Butterbrot. Eine gute Wahl, das hat noch keinem geschadet.")] },
    { label: "Einen Apfel", next: "p.creek", lines: [G("Ein Apfel. Sehr vernünftig.")] },
    { label: "Gar nichts, wir haben eh schon gegessen", next: "p.creek", lines: [G("Na gut. Aber nachher nicht jammern.")] },
  ] },
  { id: "p.creek", kind: "say", next: "p.who", lines: [
    G("Jetzt kommt ihr an einen Bach. Einer von euch muss hinüberspringen. Wer das sein soll, sucht ihr gemeinsam aus."),
    G("Steht bei jemandem ein grünes Dreieck, dann hilft ihm seine Karte, seine Rolle oder sein Ding. Ein rotes Dreieck heißt: Das wird schwer."),
  ] },
  { id: "p.who", kind: "spotlight", prompt: "Probe: Wer springt über den Bach?", help: { traits: ["stubborn", "animal_lover", "organizer"], hinder: ["scaredy", "sleepyhead", "unlucky"] }, next: "p.jump" },
  { id: "p.jump", kind: "roll", prompt: "Probe: Wer würfelt eine 4 oder mehr?", need: 4, help: { traits: ["stubborn", "animal_lover", "organizer"], hinder: ["scaredy", "sleepyhead", "unlucky"] }, dice: [2, 5], lines: [
    G("Wer ausgesucht wurde, würfelt am Handy. Gebraucht wird hier eine 4 oder mehr. Hilft die Karte, gibt es zwei Würfel, und der bessere zählt."),
  ], success: "p.end", fail: "p.end",
    successLines: [G("Hinüber! Seht ihr: Wenn es einmal nicht klappt, darf es noch jemand anderer probieren.")],
    failLines: [G("Platsch, nasse Füße. Das macht nichts: Auch wenn etwas danebengeht, die Geschichte geht immer weiter.")] },
  { id: "p.end", kind: "say", next: "c1.title", lines: [
    G("Und euer Ding aus der Tasche kann manches retten. Passt es, könnt ihr es statt dem Würfel einsetzen. Dann klappt es sicher, aber das Ding ist weg."),
    G("So, genug geprobt. Jetzt geht die Reise los!"),
  ] },
];
