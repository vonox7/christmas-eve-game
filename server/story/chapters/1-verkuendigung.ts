// Chapter 1: the annunciation in Nazareth. Gabriel finds the house (candles), Maria answers,
// Josef learns of it (three ways), the census, and someone fetches the donkey.
// Carries on: joseph_plan (shortcut in ch. 2), donkey_happy / donkey_grumpy (start of ch. 2).
import { C, DONKEY, G, N } from "../lines.ts";
import type { StoryNode } from "../types.ts";

export const chapter1: StoryNode[] = [
  { id: "start", kind: "say", next: "party", lines: [
    G("Grüß euch Gott! Ich bin Gabriel, Erzengel, und heute Abend euer Spielleiter. Ich erzähle, ihr entscheidet. Und manchmal entscheidet der Würfel."),
    G("Jeder von euch hat ein Ding eingepackt. Passt gut darauf auf! Unterwegs wird jedes davon gebraucht, versprochen."),
  ] },
  { id: "party", kind: "party", next: "c1.title" },
  { id: "c1.title", kind: "title", chapter: 1, title: "Die Verkündigung", subtitle: "Nazareth, an einem ganz gewöhnlichen Abend", next: "c1.intro" },
  { id: "c1.intro", kind: "say", next: "c1.candles", lines: [
    N("Nazareth, ein kleines Dorf in Galiläa. Es wird Abend, und in einem Haus am Dorfrand sitzt eine junge Frau namens Maria."),
    G("Ich habe heute eine wichtige Botschaft zu überbringen. Nur: Im Dunkeln schauen alle Häuser gleich aus. Zündet mir ein Licht an, damit ich hinfinde!"),
  ] },
  { id: "c1.candles", kind: "challenge", challenge: "candles", success: "c1.landing", fail: "c1.bumpy" },
  { id: "c1.landing", kind: "say", next: "c1.message", lines: [
    N("Ein heller Schein, ein leises Rauschen von Flügeln, und Gabriel steht mitten in der Stube. Sehr elegant, wenn er das selbst sagen darf."),
  ] },
  { id: "c1.bumpy", kind: "say", next: "c1.message", lines: [
    N("Es poltert. Gabriel ist im Holzstoß gelandet und zupft sich Späne aus den Flügeln. Dann richtet er sich auf, als wäre nichts gewesen."),
  ] },
  { id: "c1.message", kind: "say", next: "c1.mary", lines: [
    G("Fürchte dich nicht, Maria! Du hast Gnade gefunden bei Gott. Du wirst einen Sohn bekommen, und du sollst ihm den Namen Jesus geben."),
  ] },
  { id: "c1.mary", kind: "spotlight", group: "mary", prompt: "Maria antwortet dem Engel", next: "c1.mary_answer" },
  { id: "c1.mary_answer", kind: "dialogue", character: "Gabriel", prompt: "Was sagt Maria zum Engel?", options: [
    { label: "Wie soll das zugehen?", next: "c1.joseph_how", lines: [
      G("Bei Gott ist nichts unmöglich. Sogar deine Verwandte Elisabet bekommt noch ein Kind, und alle haben gesagt, das geht nicht mehr."),
    ] },
    { label: "Mir geschehe, wie du gesagt hast.", next: "c1.joseph_how", lines: [
      G("Dann ist es abgemacht. Ich hab ja gewusst, dass du die Richtige bist."),
    ], effects: [{ log: "Maria sagte Ja zu dem, was der Engel ihr verkündete." }] },
    { label: "Das hab ich doch schon geträumt!", if: { actorTrait: "dreamer" }, next: "c1.joseph_how", lines: [
      G("Ach so? Dann bin ich ja gar keine Überraschung. Ein bisserl schade ist das schon."),
    ] },
    { label: "Hilfe, ein Engel in der Stube!", if: { actorTrait: "scaredy" }, next: "c1.joseph_how", lines: [
      G("Nur keine Angst. Ich bin ganz harmlos. Nur ein bisserl hell."),
    ] },
    { label: "Und wer wascht dann die Windeln?", if: { actorTrait: "joker" }, next: "c1.joseph_how", lines: [
      G("Das, liebe Maria, wird Josef lernen."),
    ] },
  ] },
  { id: "c1.joseph_how", kind: "vote", prompt: "Wie erfährt Josef davon?", mark: "Josef erfuhr es", options: [
    { label: "Maria erzählt es ihm selbst.", next: "c1.tell" },
    { label: "Gabriel erscheint Josef im Traum.", next: "c1.dream" },
    { label: "Die Nachbarschaft weiß es eh schon.", if: { trait: "chatterbox" }, next: "c1.gossip" },
  ] },
  { id: "c1.tell", kind: "say", next: "c1.joseph", lines: [
    N("Maria nimmt allen Mut zusammen und geht hinüber in die Werkstatt. Josef legt den Hobel weg und hört zu. Lange sagt er gar nichts."),
  ] },
  { id: "c1.joseph", kind: "spotlight", group: "joseph", prompt: "Josef antwortet", next: "c1.joseph_says" },
  { id: "c1.joseph_says", kind: "dialogue", character: "Erzähler", prompt: "Was sagt Josef zu Maria?", options: [
    { label: "Ich bleibe bei dir, Maria.", next: "c1.census", effects: [{ set: "joseph_loyal" }, { log: "Josef sagte zu Maria: Ich bleibe bei dir." }], lines: [
      N("Und das meint er ernst. Josef ist kein Mann vieler Worte, aber seine Worte halten."),
    ] },
    { label: "Na servas. Das auch noch.", if: { actorTrait: "grumbler" }, next: "c1.census", lines: [
      N("Dann brummt er noch eine Weile, nimmt Maria in den Arm und sagt: Na gut. Wir schaffen das."),
    ] },
    { label: "Gut. Ich mach einen Plan.", if: { actorTrait: "organizer" }, next: "c1.census", effects: [{ set: "joseph_plan" }], lines: [
      N("Und schon hängt an der Werkstattwand eine Liste: Windeln, Wiege, Esel füttern, früh aufstehen."),
    ] },
    { label: "Das glaub ich erst, wenn mir das ein Engel sagt.", if: { actorTrait: "stubborn" }, next: "c1.dream", lines: [
      N("Gabriel, der draußen am Fenster lauscht, seufzt. Das lässt sich einrichten."),
    ] },
  ] },
  { id: "c1.dream", kind: "say", next: "c1.dream_joseph", lines: [
    N("In der Nacht fliegt Gabriel noch einmal aus. Diesmal zu Josef, der tief und fest schläft."),
  ] },
  { id: "c1.dream_joseph", kind: "spotlight", group: "joseph", prompt: "Josef träumt", next: "c1.dream_roll" },
  { id: "c1.dream_roll", kind: "roll", prompt: "Versteht Josef den Traum?", need: 4,
    help: { traits: ["dreamer", "sleepyhead", "bible"], hinder: ["scaredy", "stubborn"], groups: ["joseph"] },
    success: "c1.census", fail: "c1.census",
    successLines: [G("Josef, fürchte dich nicht, Maria zu dir zu nehmen! Und Josef nickt im Schlaf und lächelt.")],
    failLines: [N("Josef träumt leider gerade von einem besonders schönen Brett aus Zedernholz. Gabriel muss dreimal rufen, bis er endlich zuhört.")],
    successEffects: [{ set: "joseph_loyal" }] },
  { id: "c1.gossip", kind: "say", next: "c1.census", effects: [{ set: "joseph_loyal" }], lines: [
    N("In Nazareth bleibt nichts geheim. Beim Brunnen weiß es die halbe Stadt, bevor Maria es selbst ganz glauben kann."),
    N("Josef erfährt es also von der Bäckersfrau. Er schluckt, geht zu Maria und sagt nur: Ich bleibe bei dir."),
  ] },
  { id: "c1.census", kind: "say", next: "c1.donkey_who", lines: [
    N("Ein paar Monate später kommt ein Bote des Kaisers Augustus: Alle müssen sich in Steuerlisten eintragen, und zwar in der Stadt ihrer Vorfahren. Für Josef heißt das: Bethlehem. Vier Tage zu Fuß."),
    G("Für so eine Reise braucht es einen Esel. Der Esel von Nazareth ist allerdings bekannt für seinen eigenen Kopf."),
  ] },
  { id: "c1.donkey_who", kind: "spotlight", fresh: true, prompt: "Wer holt den Esel aus dem Stall?",
    help: { traits: ["animal_lover", "foodie"], hinder: ["stubborn", "scaredy"], items: ["honig", "datteln", "wasser", "brot"] }, next: "c1.donkey_roll" },
  { id: "c1.donkey_roll", kind: "roll", prompt: "Kommt der Esel mit?", need: 4,
    help: { traits: ["animal_lover", "foodie"], hinder: ["stubborn", "scaredy"], items: ["honig", "datteln", "wasser", "brot"] },
    success: "c1.verse", fail: "c1.verse",
    successLines: [N("Der Esel schnuppert, überlegt und trottet dann gutmütig hinterher. Er hat beschlossen, euch zu mögen.")],
    failLines: [C(DONKEY, "Iii-aah!"), N("Der Esel stemmt alle vier Hufe in den Boden. Erst nach einer halben Stunde und viel gutem Zureden kommt er mit. Sichtlich beleidigt.")],
    successEffects: [{ set: "donkey_happy" }], failEffects: [{ set: "donkey_grumpy" }] },
  { id: "c1.verse", kind: "verse", verse: "annunciation", next: "c2.title" },
];
