// Chapter 4: the shepherds. Estimating the flock, the lost sheep, little Jakob, the angel and the choir.
// Uses: inn_friend (bread), frozen (colder night). Carries on: boy_friend (ch. 6).
import { C, G, JAKOB, N } from "../lines.ts";
import type { StoryNode } from "../types.ts";

export const chapter4: StoryNode[] = [
  { id: "c4.title", kind: "title", chapter: 4, title: "Die Hirten", subtitle: "Draußen auf dem Feld", next: "c4.intro" },
  { id: "c4.intro", kind: "say", next: "c4.count", lines: [
    N("Auf den Feldern vor Bethlehem halten Hirten Nachtwache bei ihren Schafen. Es ist kalt, das Feuer ist klein, und jemand zählt zum hundertsten Mal die Herde."),
    G("Heute Nacht seid ihr alle Hirten. Wie groß ist die Herde?"),
  ] },
  { id: "c4.count", kind: "challenge", challenge: "sheepCount", success: "c4.counted", fail: "c4.recount" },
  { id: "c4.counted", kind: "say", next: "c4.bread", lines: [
    N("Gut geschätzt! Der alte Hirte zählt zur Sicherheit nach und nickt: Die Herde ist vollzählig, kein Schaf zu wenig und keines zu viel."),
  ] },
  { id: "c4.recount", kind: "say", next: "c4.bread", lines: [
    N("Weil sich niemand einig ist, zählt der alte Hirte selbst nach, Schaf für Schaf. Am Ende stimmt es: Die Herde ist vollzählig."),
  ] },
  { id: "c4.bread", kind: "branch", cases: [{ if: { flag: "inn_friend" }, next: "c4.maid" }], else: "c4.cold_check" },
  { id: "c4.maid", kind: "say", next: "c4.cold_check", effects: [{ gain: "brot" }, { log: "Die Wirtin Rahel schickte warmes Brot aufs Feld." }], lines: [
    N("Da kommt eine Magd über das Feld, mit einem Korb am Arm. Die Wirtin Rahel schickt ihn, weil ihr so freundlich wart: frisches Brot, noch warm."),
  ] },
  { id: "c4.cold_check", kind: "branch", cases: [{ if: { flag: "frozen" }, next: "c4.frozen" }], else: "c4.chilly" },
  { id: "c4.frozen", kind: "say", next: "c4.cold", lines: [
    N("Die kalte Nacht von der Reise steckt euch noch in den Knochen. Und jetzt pfeift auch noch ein eisiger Wind über das Feld. Alle zittern."),
  ] },
  { id: "c4.chilly", kind: "say", next: "c4.cold", lines: [
    N("Über das Feld pfeift ein eisiger Wind. Das Hirtenfeuer ist nur noch ein Häuferl Glut, und alle reiben sich die Hände."),
  ] },
  { id: "c4.cold", kind: "vote", prompt: "Allen ist kalt. Was tut ihr?", options: [
    { label: "Unter der Decke zusammenrücken", if: { item: "decke" }, next: "c4.search", effects: [{ unset: "frozen" }], lines: [
      N("Unter der Decke ist Platz für alle, wenn man nur nah genug zusammenrückt."),
    ] },
    { label: "Die Wolle um die kalten Finger wickeln", if: { item: "wolle" }, next: "c4.search", effects: [{ unset: "frozen" }], lines: [
      N("Jeder bekommt ein Stück Wolle um die Finger. Es schaut lustig aus, aber es ist warm."),
    ] },
    { label: "Die Hände mit der Salbe einreiben", if: { item: "salbe" }, next: "c4.search", effects: [{ unset: "frozen" }], lines: [
      N("Die Salbe wärmt die Hände, und sie riecht nach Sommer."),
    ] },
    { label: "Mit dem Feuerstein das Feuer neu anfachen", if: { item: "feuerstein" }, next: "c4.search", effects: [{ unset: "frozen" }], lines: [
      N("Ein paar Funken, ein bisserl Reisig, und das Hirtenfeuer lodert wieder. Sogar die Schafe rücken näher."),
    ] },
    { label: "Zusammenrücken und laut singen", next: "c4.search", effects: [{ unset: "frozen" }], lines: [
      N("Ihr rückt zusammen und singt, laut und ein bisserl falsch. Warm wird euch trotzdem."),
    ] },
  ] },
  { id: "c4.search", kind: "say", next: "c4.find", lines: [
    G("Plötzlich werden die Schafe unruhig. Irgendetwas liegt heute Nacht in der Luft, und sie wollen alle auf einmal davon!"),
  ] },
  { id: "c4.find", kind: "challenge", challenge: "herding", success: "c4.found", fail: "c4.found_late" },
  { id: "c4.found", kind: "say", next: "c4.jakob", lines: [
    N("Alle Schafe sind wieder im Pferch, und eines ist sogar zu viel: ein kleines schwarzes. Gut, dass der alte Hirte vorhin so genau nachgezählt hat! Da kommt ein Hirtenbub angelaufen, ganz außer Atem. Es ist seines, und ihr habt es für ihn eingefangen."),
  ] },
  { id: "c4.found_late", kind: "say", next: "c4.jakob", lines: [
    N("Der alte Hund bringt alle Schafe zurück, und eines zu viel: ein kleines schwarzes. Ein Hirtenbub kommt angelaufen und drückt es an sich. Es ist seines."),
  ] },
  { id: "c4.jakob", kind: "vote", prompt: "Der kleine Jakob ist traurig. Was tut ihr?", lines: [
    C(JAKOB, "Danke! Aber mein Gatter ist kaputt, und meine Flöte hab ich auch verloren. Jetzt laufen mir die Schafe immer davon."),
  ], options: [
    { label: "Ihm das Seil für das Gatter schenken", if: { item: "seil" }, next: "c4.angel", effects: [{ lose: "seil" }, { set: "boy_friend" }], lines: [
      C(JAKOB, "Ein ganzes Seil? Für mich? Jetzt bleibt das Gatter zu!"),
    ] },
    { label: "Ihm die Flöte schenken", if: { item: "floete" }, next: "c4.angel", effects: [{ lose: "floete" }, { set: "boy_friend" }], lines: [
      C(JAKOB, "Eine Flöte! Damit hören mich die Schafe von ganz weit."),
    ] },
    { label: "Das Gatter mit der Wolle zusammenbinden", if: { item: "wolle" }, next: "c4.angel", effects: [{ set: "boy_friend" }], lines: [
      N("Ein paar feste Knoten mit der Wolle, und das Gatter hält wieder. Es schaut ein bisserl bunt aus."),
      C(JAKOB, "So ein schönes Gatter hat sonst keiner!"),
    ] },
    { label: "Ihm den Hirtenstab schenken", if: { item: "stab" }, next: "c4.angel", effects: [{ lose: "stab" }, { set: "boy_friend" }], lines: [
      C(JAKOB, "Ein richtiger Hirtenstab! Jetzt bin ich ein echter Hirte."),
    ] },
    { label: "Ihm die Laterne schenken", if: { item: "laterne" }, next: "c4.angel", effects: [{ lose: "laterne" }, { set: "boy_friend" }], lines: [
      C(JAKOB, "Eine Laterne! Jetzt seh ich meine Schafe auch in der Nacht."),
    ] },
    { label: "Sein aufgeschürftes Knie mit der Salbe verarzten", if: { item: "salbe" }, next: "c4.angel", effects: [{ set: "boy_friend" }], lines: [
      N("Beim Laufen hat sich Jakob das Knie aufgeschürft. Die Salbe brennt kurz, dann ist alles gut."),
      C(JAKOB, "Das tut gar nicht mehr weh! Danke!"),
    ] },
    { label: "Ihn trösten", next: "c4.comfort_who" },
  ] },
  { id: "c4.comfort_who", kind: "spotlight", fresh: true, prompt: "Wer tröstet den kleinen Jakob?",
    help: { traits: ["joker", "chatterbox", "foodie"], hinder: ["grumbler"], groups: ["shepherd"], items: ["brot", "datteln", "honig", "wasser"] }, next: "c4.comfort" },
  { id: "c4.comfort", kind: "roll", prompt: "Lacht Jakob wieder?", need: 4,
    help: { traits: ["joker", "chatterbox", "foodie"], hinder: ["grumbler"], groups: ["shepherd"], items: ["brot", "datteln", "honig", "wasser"] },
    success: "c4.angel", fail: "c4.angel",
    successLines: [C(JAKOB, "Hihi! Das war lustig. Danke!"), N("Jakob lacht wieder und läuft zurück zu seiner Herde.")],
    failLines: [N("Jakob schnieft weiter. Aber er bleibt in eurer Nähe. Das ist auch schon etwas.")],
    successEffects: [{ set: "boy_friend" }] },
  { id: "c4.angel", kind: "say", next: "c4.reply_who", lines: [
    N("Plötzlich wird es hell auf dem Feld, heller als am Tag. Die Hirten werfen sich vor Schreck auf den Boden."),
    G("Fürchtet euch nicht! Denn ich verkündige euch große Freude: Heute ist euch der Retter geboren, in der Stadt Davids."),
  ] },
  { id: "c4.reply_who", kind: "spotlight", group: "shepherd", prompt: "Wer antwortet dem Engel?", next: "c4.reply" },
  { id: "c4.reply", kind: "dialogue", character: "Gabriel", prompt: "Was sagst du zum Engel?", options: [
    { label: "Wo finden wir das Kind?", next: "c4.choir", lines: [
      G("Ihr werdet ein Kind finden, in Windeln gewickelt, in einer Krippe liegend. Im Stall der Wirtin Rahel. Nicht zu verfehlen, da steht ein Ochs davor."),
    ] },
    { label: "Und wer passt auf die Schafe auf?", next: "c4.choir", lines: [
      G("Das übernehmen heute Nacht die Engel. Wir haben genug Leute."),
    ] },
    { label: "Bitte nicht so hell!", if: { actorTrait: "scaredy" }, next: "c4.choir", lines: [
      G("Entschuldigung. Ich dreh ein bisserl zurück."),
    ] },
    { label: "Muss das mitten in der Nacht sein?", if: { actorTrait: "sleepyhead" }, next: "c4.choir", lines: [
      G("Die größten Dinge passieren in der Nacht. Aufstehen, bitte!"),
    ] },
  ] },
  { id: "c4.choir", kind: "challenge", challenge: "choir", success: "c4.choir_ok", fail: "c4.choir_meh" },
  { id: "c4.choir_ok", kind: "say", next: "c4.go", lines: [
    N("Und mit einem Mal sind da viele Engel, ein ganzer Chor, und ihr singt mit ihnen: Ehre sei Gott in der Höhe!"),
  ] },
  { id: "c4.choir_meh", kind: "say", next: "c4.go", lines: [
    N("Der Engelchor übertönt euch ein bisserl, aber das macht nichts. Ehre sei Gott in der Höhe, singt der ganze Himmel."),
  ] },
  { id: "c4.go", kind: "vote", prompt: "Wann geht ihr los?", mark: "Die Schafe", options: [
    { label: "Sofort losrennen", next: "c4.verse", lines: [
      N("Ihr rennt los, so schnell ihr könnt. Die Schafe schauen euch nach. Ein paar laufen einfach hinterher."),
    ] },
    { label: "Mit dem Hirtenstab die Schafe in den Pferch treiben", if: { item: "stab" }, next: "c4.verse", lines: [
      N("Ein paar Schwünge mit dem Hirtenstab, und die Schafe trotten brav in den Pferch. Dann geht es los nach Bethlehem."),
    ] },
    { label: "Erst die Schafe in den Pferch treiben", next: "c4.herd_who" },
  ] },
  { id: "c4.herd_who", kind: "spotlight", prompt: "Wer treibt die Schafe zusammen?",
    help: { traits: ["animal_lover", "organizer"], hinder: ["dreamer"], groups: ["shepherd"], items: ["stab"] }, next: "c4.herd" },
  { id: "c4.herd", kind: "roll", prompt: "Kommen alle Schafe in den Pferch?", need: 4,
    help: { traits: ["animal_lover", "organizer"], hinder: ["dreamer"], groups: ["shepherd"], items: ["stab"] },
    success: "c4.verse", fail: "c4.verse",
    successLines: [N("Ruck, zuck sind alle Schafe im Pferch. Dann geht es los nach Bethlehem.")],
    failLines: [N("Die Schafe laufen in alle Richtungen. Am Ende kommt die halbe Herde einfach mit nach Bethlehem.")],
    failEffects: [{ log: "Die halbe Herde kam mit zur Krippe." }] },
  { id: "c4.verse", kind: "verse", verse: "shepherds", next: "c5.title" },
];
