// Chapter 5: the star. The lantern goes round, the star path (twice as long as before), a tired
// camel in the desert, Herod, a dark night, the gifts are carried in.
// Uses: donkey_friend. Carries on: herod_knows / herod_suspicious (ch. 6).
import { C, G, HEROD, N } from "../lines.ts";
import type { StoryNode } from "../types.ts";

export const chapter5: StoryNode[] = [
  { id: "c5.title", kind: "title", chapter: 5, title: "Der Stern", subtitle: "Sterndeuter aus dem Morgenland", next: "c5.intro" },
  { id: "c5.intro", kind: "say", next: "c5.lantern", lines: [
    N("Weit im Osten sitzen Sterndeuter über ihren Karten. Da entdecken sie einen neuen Stern, heller als alle anderen."),
    G("Und ihr seid jetzt die Sterndeuter, alle miteinander. Im Spiel geht das. Gebt die Laterne weiter, jeder bekommt sie einmal: So geht ihr nachher auch den Weg."),
  ] },
  { id: "c5.lantern", kind: "challenge", challenge: "lantern", success: "c5.path", fail: "c5.path" },
  { id: "c5.path", kind: "challenge", challenge: "starPath", success: "c5.fast", fail: "c5.slow" },
  { id: "c5.fast", kind: "say", next: "c5.desert", lines: [
    N("Ohne einen einzigen Umweg zieht die Karawane durch die Wüste, dem Stern nach."),
  ] },
  { id: "c5.slow", kind: "say", next: "c5.desert", effects: [{ log: "Auf dem Weg nach Jerusalem gab es ein paar Umwege durch die Wüste." }], lines: [
    N("Ein paar Umwege und eine Nacht bei einer sehr verwunderten Ziegenherde später zieht die Karawane weiter durch die Wüste."),
  ] },
  { id: "c5.desert", kind: "vote", prompt: "Das alte Kamel will nicht mehr. Was tut ihr?", mark: "Die Wüste", lines: [
    N("Mitten in der Wüste setzt sich das älteste Kamel in den Sand und rührt sich nicht mehr. Es hat Durst, und die Füße tun ihm weh."),
  ], options: [
    { label: "Ihm Wasser geben", if: { item: "wasser" }, next: "c5.jerusalem", effects: [{ log: "Ein Schluck aus dem Wasserschlauch brachte das alte Kamel wieder auf die Beine." }], lines: [
      N("Das Kamel trinkt in langen Zügen, schmatzt zufrieden und steht auf. Beim nächsten Brunnen wird der Schlauch wieder aufgefüllt."),
    ] },
    { label: "Ihm Datteln vor die Nase halten", if: { item: "datteln" }, next: "c5.jerusalem", effects: [{ log: "Mit Datteln vor der Nase stand das alte Kamel wieder auf." }], lines: [
      N("Das Kamel schnuppert, schnappt nach den Datteln und steht auf, um die nächste zu erwischen. So geht es Schritt für Schritt weiter."),
    ] },
    { label: "Bei einem Händler Wasser für das Kamel kaufen", if: { item: "geld" }, next: "c5.jerusalem", effects: [{ log: "Für ein paar Silberlinge bekam das alte Kamel Wasser und stand wieder auf." }], lines: [
      N("Ein Händler mit vollen Krügen kommt vorbei, wie gerufen. Für ein paar Silberlinge trinkt das Kamel sich satt und steht auf."),
    ] },
    { label: "Die wunden Füße mit der Salbe einreiben", if: { item: "salbe" }, next: "c5.jerusalem", effects: [{ log: "Mit der Salbe auf den Füßen ging das alte Kamel wieder." }], lines: [
      N("Vier Kamelfüße sind viel Fuß. Aber nach der Salbe seufzt das Kamel erleichtert und steht auf."),
    ] },
    { label: "Es mit dem Seil ziehen", if: { item: "seil" }, next: "c5.jerusalem", effects: [{ log: "Am Seil zogen alle gemeinsam das alte Kamel aus dem Sand." }], lines: [
      N("Alle packen das Seil und ziehen. Das Kamel schaut beleidigt, steht dann aber doch auf, bevor es peinlich wird."),
    ] },
    { label: "Ihm gut zureden", next: "c5.camel_who" },
  ] },
  { id: "c5.camel_who", kind: "spotlight", fresh: true, prompt: "Wer redet mit dem Kamel?",
    help: { traits: ["animal_lover", "chatterbox", "stubborn"], hinder: ["grumbler"], items: ["datteln", "honig", "brot"] }, next: "c5.camel" },
  { id: "c5.camel", kind: "roll", prompt: "Steht das Kamel wieder auf?", need: 4,
    help: { traits: ["animal_lover", "chatterbox", "stubborn"], hinder: ["grumbler"], items: ["datteln", "honig", "brot"] },
    success: "c5.jerusalem", fail: "c5.jerusalem",
    successLines: [N("Das Kamel hört genau zu, seufzt tief und steht auf. Es geht weiter.")],
    failLines: [N("Das Kamel bleibt sitzen, bis die Sonne untergeht. Erst in der Kühle der Nacht steht es auf, ganz von selbst.")],
    failEffects: [{ log: "In der Wüste wartete die Karawane einen halben Tag auf das alte Kamel." }] },
  { id: "c5.jerusalem", kind: "say", next: "c5.herod", lines: [
    N("Endlich kommt die Karawane nach Jerusalem. Dort steht der Palast von König Herodes."),
  ] },
  { id: "c5.herod", kind: "say", next: "c5.speaker", lines: [
    C(HEROD, "Willkommen, willkommen! Sterndeuter aus dem Osten! Ein neuer König, sagt ihr? Wie interessant. Ich bin nämlich der König hier."),
  ] },
  { id: "c5.speaker", kind: "spotlight", group: "magus", prompt: "Wer antwortet dem König?",
    help: { traits: ["joker", "stubborn", "sleepyhead"], hinder: ["chatterbox", "scaredy"], groups: ["magus"] }, next: "c5.answer" },
  { id: "c5.answer", kind: "dialogue", character: HEROD, prompt: "Was sagst du zu Herodes?", options: [
    { label: "Wir folgen nur dem Stern.", next: "c5.leave", effects: [{ set: "herod_suspicious" }], lines: [
      C(HEROD, "Dem Stern, soso. Dann folgt ihm nur. Und wenn ihr das Kind findet, sagt mir Bescheid, damit ich auch hingehen kann."),
    ] },
    { label: "Wir sind nur Reisende, Majestät.", next: "c5.bluff" },
    { label: "Wir suchen ein Kind in Bethlehem, im Stall von der Rahel, gleich links …", if: { actorTrait: "chatterbox" }, next: "c5.leave",
      effects: [{ set: "herod_knows" }, { log: "Bei Herodes wurde ein bisserl zu viel geplaudert." }], lines: [
        C(HEROD, "Im Stall, soso. Wie überaus interessant. Danke vielmals."),
        N("Oje. Das hätte vielleicht nicht sein müssen."),
      ] },
    { label: "Beim Propheten Micha steht: Aus Bethlehem kommt der Fürst.", if: { actorTrait: "bible" }, next: "c5.leave", effects: [{ set: "herod_suspicious" }], lines: [
      C(HEROD, "Micha, natürlich, Micha. Den hab ich auch gelesen. Ganz sicher."),
    ] },
  ] },
  { id: "c5.bluff", kind: "roll", prompt: "Glaubt Herodes euch?", need: 4,
    help: { traits: ["joker", "stubborn", "sleepyhead"], hinder: ["chatterbox", "scaredy"], groups: ["magus"] },
    success: "c5.leave", fail: "c5.leave",
    successLines: [C(HEROD, "Reisende. Na dann: gute Reise."), N("Herodes hat nichts gemerkt. Fürs Erste.")],
    failLines: [C(HEROD, "Reisende, die einem Stern folgen. Natürlich."), N("Herodes lächelt. Aber nur mit dem Mund.")],
    failEffects: [{ set: "herod_suspicious" }] },
  { id: "c5.leave", kind: "say", next: "c5.dark", lines: [
    N("Ihr verlasst den Palast. Draußen ist es finstere Nacht, und der Stern ist hinter dicken Wolken verschwunden."),
  ] },
  { id: "c5.dark", kind: "vote", prompt: "Wie findet ihr im Dunkeln weiter?", mark: "Im Dunkeln", options: [
    { label: "Der Esel kennt den Weg", if: { flag: "donkey_friend" }, next: "c5.bethlehem", lines: [
      N("Der Esel, euer alter Freund, schnuppert in die Luft und geht einfach los. Er findet den Weg im Schlaf."),
    ] },
    { label: "Die Laterne anzünden", if: { item: "laterne" }, next: "c5.bethlehem", lines: [
      N("Im Schein der Laterne findet ihr den Weg, Schritt für Schritt."),
    ] },
    { label: "Die Kerze anzünden", if: { item: "kerze" }, next: "c5.bethlehem", lines: [
      N("Die kleine Kerze leuchtet tapfer, Schritt für Schritt, bis nach Bethlehem."),
    ] },
    { label: "Mit dem Hirtenstab den Weg ertasten", if: { item: "stab" }, next: "c5.bethlehem", lines: [
      N("Mit dem Hirtenstab tastet ihr euch voran, Stein für Stein. Langsam, aber keiner stolpert."),
    ] },
    { label: "Mit dem Feuerstein eine Fackel anzünden", if: { item: "feuerstein" }, next: "c5.bethlehem", lines: [
      N("Ein trockener Ast, zwei Funken, und schon brennt eine Fackel. Mit ihr findet ihr den Weg."),
    ] },
    { label: "Warten, bis der Stern wieder da ist", next: "c5.watch_who" },
  ] },
  { id: "c5.watch_who", kind: "spotlight", fresh: true, prompt: "Wer hält Ausschau nach dem Stern?",
    help: { traits: ["dreamer", "bible"], hinder: ["sleepyhead", "foodie"], groups: ["magus"] }, next: "c5.watch" },
  { id: "c5.watch", kind: "roll", prompt: "Seht ihr den Stern wieder?", need: 4,
    help: { traits: ["dreamer", "bible"], hinder: ["sleepyhead", "foodie"], groups: ["magus"] },
    success: "c5.bethlehem", fail: "c5.bethlehem",
    successLines: [N("Da! Zwischen zwei Wolken blitzt der Stern wieder auf, genau über der Straße nach Bethlehem.")],
    failLines: [N("Während alle in den Himmel schauen, frisst ein Kamel heimlich aus euren Taschen. Als der Stern endlich wieder da ist, fehlt ein Zipfel von Josefs Mantel.")],
    failEffects: [{ log: "Beim Warten auf den Stern knabberte ein Kamel an Josefs Mantel." }] },
  { id: "c5.bethlehem", kind: "say", next: "c5.carry_who", lines: [
    N("Und der Stern zieht vor euch her, bis er über einem kleinen Stall stehen bleibt. Als ihr ihn seht, ist die Freude riesengroß."),
    G("Die Sterndeuter haben Geschenke dabei: Gold, Weihrauch und Myrrhe. Jemand muss sie hineintragen. Vorsichtig!"),
  ] },
  { id: "c5.carry_who", kind: "spotlight", prompt: "Wer trägt die Geschenke hinein?",
    help: { traits: ["organizer", "grumbler"], hinder: ["unlucky", "dreamer"], groups: ["magus"] }, next: "c5.carry" },
  { id: "c5.carry", kind: "roll", prompt: "Kommen die Geschenke heil hinein?", need: 3,
    help: { traits: ["organizer", "grumbler"], hinder: ["unlucky", "dreamer"], groups: ["magus"] },
    success: "c5.verse", fail: "c5.verse",
    successLines: [N("Feierlich werden Gold, Weihrauch und Myrrhe in den Stall getragen.")],
    failLines: [N("Auf der Türschwelle stolpert {actor}. Der Weihrauch fliegt, und der ganze Stall duftet wie eine Kirche.")],
    failEffects: [{ log: "Der Weihrauch flog durch den Stall, und alles duftete wie in einer Kirche." }] },
  { id: "c5.verse", kind: "verse", verse: "star", next: "c6.title" },
];
