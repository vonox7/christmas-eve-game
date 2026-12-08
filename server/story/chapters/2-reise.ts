// Chapter 2: the journey. Pass, river or shortcut; a night camp with a hungry donkey and a fire.
// Uses: donkey_grumpy, joseph_plan. Carries on: early (ch. 3), donkey_friend (ch. 5, 6),
// wet / frozen (ch. 4), warm.
import { C, DONKEY, FERRYMAN, N } from "../lines.ts";
import type { StoryNode } from "../types.ts";

export const chapter2: StoryNode[] = [
  { id: "c2.title", kind: "title", chapter: 2, title: "Die Reise", subtitle: "Von Nazareth nach Bethlehem", next: "c2.mood" },
  { id: "c2.mood", kind: "branch", cases: [{ if: { flag: "donkey_grumpy" }, next: "c2.grumpy" }], else: "c2.happy" },
  { id: "c2.grumpy", kind: "say", next: "c2.road", lines: [
    N("Der Esel ist immer noch beleidigt. Er geht schon mit, aber er schaut dabei so, dass alle wissen: Freiwillig ist das nicht."),
  ] },
  { id: "c2.happy", kind: "say", next: "c2.road", lines: [
    N("Der Esel trabt fröhlich voraus und wackelt mit den Ohren. Die Sonne scheint, die Straße ist trocken. Es könnte schlechter sein."),
  ] },
  { id: "c2.road", kind: "vote", prompt: "Welchen Weg nehmt ihr?", mark: "Der Weg", lines: [
    N("Nach zwei Tagen kommt ihr an eine Weggabelung. Links geht es über den Pass: kurz, aber steil. Rechts durchs Tal am Fluss: flach, aber weit."),
  ], options: [
    { label: "Über den Pass", next: "c2.pass" },
    { label: "Durchs Tal am Fluss", next: "c2.river" },
    { label: "Die Abkürzung, die auf der Karte eingezeichnet ist", if: { trait: "organizer" }, next: "c2.shortcut" },
    { label: "Nach Josefs Plan: im Morgengrauen über den Pass", if: { flag: "joseph_plan" }, next: "c2.pass", effects: [{ set: "early" }] },
  ] },

  // the pass
  { id: "c2.pass", kind: "say", next: "c2.push", effects: [{ log: "Der Weg führte über den Pass, steil und steinig." }], lines: [
    N("Der Weg über den Pass ist steil und steinig. Auf halber Höhe bleibt der Esel stehen und schaut nach oben, als wollte er sagen: Ihr spinnt ja."),
  ] },
  { id: "c2.push", kind: "challenge", challenge: "donkey", success: "c2.top", fail: "c2.slip", successEffects: [{ set: "early" }] },
  { id: "c2.slip", kind: "say", next: "c2.top", effects: [{ log: "Am Pass kullerte der Proviant den Hang hinunter, aber verletzt hat sich niemand." }], lines: [
    N("Beim letzten Anlauf rutscht der Esel, und der Sack mit dem Proviant kullert den Hang hinunter. Weg ist er. Heute gibt es zum Abendessen nur Erzählungen."),
  ] },
  { id: "c2.top", kind: "say", next: "c2.camp", lines: [
    N("Oben am Pass weht ein kalter Wind. Aber man sieht schon ganz weit hinten die Hügel von Judäa."),
  ] },

  // the river
  { id: "c2.river", kind: "say", next: "c2.ford", effects: [{ log: "Der Weg führte durchs Tal am Fluss, und die Brücke war weg." }], lines: [
    N("Das Tal ist lieblich, der Fluss glitzert in der Sonne. Nur leider: Die Brücke ist weg. Das Hochwasser hat sie im Frühjahr mitgenommen."),
  ] },
  { id: "c2.ford", kind: "vote", prompt: "Wie kommt ihr über den Fluss?", options: [
    { label: "Durch die Furt waten", next: "c2.wade_who" },
    { label: "Ein Seil über den Fluss spannen", if: { item: "seil" }, next: "c2.camp", effects: [{ log: "Mit dem Seil kamen alle über den Fluss, sogar der Esel." }], lines: [
      N("Das Seil wird an zwei Bäumen festgebunden, und alle hanteln sich hinüber, sogar der Esel. Zum Schluss wird das Seil wieder eingeholt. Wer weiß, wofür man es noch braucht."),
    ] },
    { label: "Den Fährmann bezahlen", if: { item: "geld" }, next: "c2.camp", effects: [{ log: "Der Fährmann brachte alle mit seinem Boot hinüber." }], lines: [
      C(FERRYMAN, "Drei Silberlinge pro Person, der Esel zahlt doppelt. Einsteigen, und nicht schaukeln!"),
    ] },
  ] },
  { id: "c2.wade_who", kind: "spotlight", prompt: "Wer geht voraus und sucht die seichte Stelle?",
    help: { traits: ["grumbler", "stubborn", "organizer"], hinder: ["scaredy", "unlucky"], items: ["stab"] }, next: "c2.wade" },
  { id: "c2.wade", kind: "roll", prompt: "Findet ihr die seichte Stelle?", need: 4,
    help: { traits: ["grumbler", "stubborn", "organizer"], hinder: ["scaredy", "unlucky"], items: ["stab"] },
    success: "c2.camp", fail: "c2.camp", successEffects: [{ log: "Durch die Furt kamen alle trocken hinüber." }],
    successLines: [N("Mit sicherem Schritt findet {actor} die Steine unter dem Wasser. Alle kommen trocken hinüber. Fast alle.")],
    failLines: [N("Platsch! Mitten im Fluss rutscht {actor} aus. Alle werden nass bis auf die Knochen, und Josefs Hut schwimmt davon.")],
    failEffects: [{ set: "wet" }, { log: "Am Fluss wurden alle nass bis auf die Knochen." }] },

  // the shortcut
  { id: "c2.shortcut", kind: "spotlight", prompt: "Wer liest die Karte?",
    help: { traits: ["organizer", "bible"], hinder: ["dreamer", "sleepyhead"], items: ["laterne"] }, next: "c2.map" },
  { id: "c2.map", kind: "roll", prompt: "Stimmt die Abkürzung?", need: 4,
    help: { traits: ["organizer", "bible"], hinder: ["dreamer", "sleepyhead"] },
    success: "c2.camp", fail: "c2.river",
    successLines: [N("Die Abkürzung ist tatsächlich eine! Ihr spart einen ganzen Tag.")],
    failLines: [N("Nach drei Stunden steht ihr wieder an derselben Weggabelung. Der Esel schaut sehr zufrieden. Er hat es ja gleich gewusst. Also doch durchs Tal.")],
    successEffects: [{ set: "early" }, { log: "Die Abkürzung auf der Karte sparte einen ganzen Tag." }] },

  // the camp
  { id: "c2.camp", kind: "say", next: "c2.feed", lines: [
    N("Am Abend schlagt ihr das Lager auf. Der Esel ist müde und hungrig und lässt den Kopf hängen."),
  ] },
  { id: "c2.feed", kind: "vote", prompt: "Was macht ihr mit dem Esel?", options: [
    { label: "Ihm einen Löffel Honig geben", if: { item: "honig" }, next: "c2.fire", effects: [{ set: "donkey_friend" }, { log: "Für einen Löffel Honig wurde der Esel ein Freund fürs Leben." }], lines: [
      C(DONKEY, "Iii-aah!"),
      N("So einen Honig hat der Esel noch nie gekostet. Ab jetzt ist er euer bester Freund."),
    ] },
    { label: "Ein paar Datteln mit ihm teilen", if: { item: "datteln" }, next: "c2.fire", effects: [{ set: "donkey_friend" }, { log: "Der Esel fraß Datteln aus der Hand und wurde ein Freund." }], lines: [
      N("Der Esel frisst die Datteln aus der Hand und lehnt danach seinen Kopf an euch. Freundschaft geschlossen."),
    ] },
    { label: "Ihm ein Stück Brot geben", if: { item: "brot" }, next: "c2.fire", effects: [{ set: "donkey_friend" }, { log: "Ein Stück Brot machte den Esel zum Freund." }], lines: [
      N("Der Esel kaut lange und genüsslich auf dem Brot herum. Dann stupst er euch an, als wollte er sagen: Mehr davon."),
    ] },
    { label: "Ihm frisches Wasser geben", if: { item: "wasser" }, next: "c2.fire", effects: [{ set: "donkey_friend" }, { log: "Nach einem langen Schluck Wasser war der Esel ein Freund." }], lines: [
      N("Der Esel trinkt und trinkt. Danach wackelt er mit den Ohren und schaut euch richtig dankbar an."),
    ] },
    { label: "Ihm etwas auf der Flöte vorspielen", if: { item: "floete" }, next: "c2.fire", effects: [{ set: "donkey_friend" }, { log: "Bei der Flötenmusik schlief der Esel selig ein." }], lines: [
      N("Bei der ersten Melodie stellt der Esel die Ohren auf. Bei der zweiten schläft er selig ein."),
    ] },
    { label: "Ihm gut zureden", next: "c2.talk_who" },
  ] },
  { id: "c2.talk_who", kind: "spotlight", fresh: true, prompt: "Wer redet mit dem Esel?",
    help: { traits: ["animal_lover", "chatterbox", "joker"], hinder: ["grumbler"] }, next: "c2.talk" },
  { id: "c2.talk", kind: "roll", prompt: "Hört der Esel zu?", need: 4,
    help: { traits: ["animal_lover", "chatterbox", "joker"], hinder: ["grumbler"], groups: ["joseph"] },
    success: "c2.fire", fail: "c2.fire",
    successLines: [C(DONKEY, "Iii-aah."), N("Der Esel hört lange zu. Dann stupst er {actor} mit der Nase an. Das heißt bei Eseln: Du bist in Ordnung.")],
    failLines: [N("Der Esel dreht sich um und zeigt euch sein Hinterteil. Gespräch beendet.")],
    successEffects: [{ set: "donkey_friend" }, { log: "Nach einem langen Gespräch war der Esel ein Freund." }] },
  { id: "c2.fire", kind: "vote", prompt: "Die Nacht wird kalt. Was tut ihr?", lines: [
    N("Die Nacht wird kalt. Ein Feuer wäre jetzt schön."),
  ], options: [
    { label: "Mit dem Feuerstein", if: { item: "feuerstein" }, next: "c2.night", effects: [{ set: "warm" }, { log: "Am Abend prasselte ein Feuer aus dem Feuerstein." }], lines: [
      N("Zwei Funken, und das Feuer prasselt. Der Feuerstein ist schon ein feines Ding."),
    ] },
    { label: "Mit der Kerze anzünden", if: { item: "kerze" }, next: "c2.night", effects: [{ set: "warm" }, { log: "Mit der Kerze war das Lagerfeuer schnell angezündet." }], lines: [
      N("Die Kerze bringt das Feuer in Gang. Dann wird sie wieder ausgeblasen. Die braucht man sicher noch."),
    ] },
    { label: "Alle kuscheln sich unter die Decke", if: { item: "decke" }, next: "c2.night", effects: [{ set: "warm" }, { log: "Ohne Feuer, aber unter einer Decke, wurde es eine warme Nacht." }], lines: [
      N("Ein Feuer gibt es nicht, aber eine Decke. Alle rücken darunter zusammen, sogar der Esel steckt den Kopf herein."),
    ] },
    { label: "Ein Feuer machen: zwei Hölzer aneinander reiben", next: "c2.fire_who" },
  ] },
  { id: "c2.fire_who", kind: "spotlight", prompt: "Wer reibt die Hölzer?",
    help: { traits: ["stubborn", "grumbler"], hinder: ["sleepyhead", "unlucky"], groups: ["joseph"] }, next: "c2.rub" },
  { id: "c2.rub", kind: "roll", prompt: "Brennt das Feuer?", need: 5,
    help: { traits: ["stubborn", "grumbler"], hinder: ["sleepyhead", "unlucky"], groups: ["joseph"] },
    success: "c2.night", fail: "c2.night",
    successLines: [N("Nach einer Ewigkeit qualmt es, dann brennt es. Alle klatschen.")],
    failLines: [N("Es qualmt, es raucht, aber es brennt nicht. Ihr kuschelt euch zusammen und friert ein bisserl.")],
    successEffects: [{ set: "warm" }, { log: "Mit zwei Hölzern brachten sie das Feuer zum Brennen." }], failEffects: [{ set: "frozen" }, { log: "Ohne Feuer wurde es eine kalte Nacht." }] },
  { id: "c2.night", kind: "branch", cases: [{ if: { all: [{ flag: "wet" }, { not: { flag: "warm" } }] }, next: "c2.cold" }], else: "c2.stars" },
  { id: "c2.cold", kind: "say", next: "c2.verse", effects: [{ set: "frozen" }], lines: [
    N("Nass und ohne Feuer, das ist keine gute Nacht. Am Morgen niesen alle um die Wette."),
  ] },
  { id: "c2.stars", kind: "say", next: "c2.verse", lines: [
    N("Über euch funkeln die Sterne. Einer davon ist besonders hell. Aber das ist eine andere Geschichte. Die kommt später."),
  ] },
  { id: "c2.verse", kind: "verse", verse: "journey", next: "c3.title" },
];
