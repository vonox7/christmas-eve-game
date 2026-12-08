// Chapter 3: Bethlehem is full. Ezechiel says no, the password opens Rahel's door, the stable is
// made cosy, the ox is won over, the child is born.
// Uses: early. Carries on: inn_friend (bread in ch. 4), cozy and ox_friend (ch. 6).
import { C, EZECHIEL, G, N, RAHEL } from "../lines.ts";
import type { StoryNode } from "../types.ts";

export const chapter3: StoryNode[] = [
  { id: "c3.title", kind: "title", chapter: 3, title: "Die Herbergssuche", subtitle: "Bethlehem ist voll", next: "c3.arrive" },
  { id: "c3.arrive", kind: "branch", cases: [{ if: { flag: "early" }, next: "c3.early" }], else: "c3.late" },
  { id: "c3.early", kind: "say", next: "c3.knock", lines: [
    N("Weil ihr so flott unterwegs wart, kommt ihr schon am Nachmittag in Bethlehem an. Trotzdem: Die Stadt ist voller Menschen. Alle wollen sich eintragen."),
  ] },
  { id: "c3.late", kind: "say", next: "c3.knock", lines: [
    N("Spät am Abend erreicht ihr Bethlehem. In jedem Fenster brennt Licht, und in jeder Stube schlafen schon Leute auf dem Boden."),
  ] },
  { id: "c3.knock", kind: "spotlight", group: "joseph", prompt: "Josef klopft an", next: "c3.ezechiel", lines: [
    G("Maria spürt: Lang dauert es nicht mehr. Ihr braucht ein Dach über dem Kopf, und zwar schnell. Josef klopft an die erste Tür."),
  ] },
  { id: "c3.ezechiel", kind: "dialogue", character: EZECHIEL, prompt: "Was sagt Josef zum Wirt?", lines: [
    C(EZECHIEL, "Was gibt's? Wenn ihr ein Zimmer wollt: voll. Wenn ihr ein Bett wollt: voll. Wenn ihr einen Sessel wollt: auch voll."),
  ], options: [
    { label: "Bitte, meine Frau bekommt bald ein Kind.", next: "c3.boy", lines: [
      C(EZECHIEL, "Das tut mir leid, wirklich. Aber ich kann niemanden auf die Straße setzen. Probiert es bei der Rahel, ganz hinten in der Gasse."),
    ] },
    { label: "Was kostet das billigste Eck?", if: { actorTrait: "bargainer" }, next: "c3.boy", lines: [
      C(EZECHIEL, "Das billigste Eck kostet zwanzig Silberlinge, und es ist auch schon vergeben. An einen Ziegenbock. Fragt die Rahel, hinten in der Gasse."),
    ] },
    { label: "Kennen Sie den Witz vom Esel und vom Wirt?", if: { actorTrait: "joker" }, next: "c3.boy", lines: [
      C(EZECHIEL, "Den kenn ich. Der Wirt sagt: Voll. Haha. Probiert es bei der Rahel, hinten in der Gasse."),
    ] },
    { label: "Mit dem Geldbeutel klimpern", if: { item: "geld" }, next: "c3.boy", lines: [
      C(EZECHIEL, "Geld hab ich selber, Platz hab ich keinen. Aber einen Tipp kriegt ihr gratis: die Rahel, hinten in der Gasse."),
    ] },
  ] },
  { id: "c3.boy", kind: "say", next: "c3.password", lines: [
    N("Vor Rahels Tür sitzt ein kleiner Bub. Er flüstert: Die Wirtin macht nur auf, wenn man das Losungswort kennt. Und er verrät es Josef, ganz leise ins Ohr."),
  ] },
  { id: "c3.password", kind: "challenge", challenge: "password", success: "c3.door", fail: "c3.door_grumpy" },
  { id: "c3.door", kind: "say", next: "c3.rahel_who", lines: [
    C(RAHEL, "Richtig! Kommt's herein aus der Kälte. Aber ich sag's gleich: Ein Zimmer hab ich keines mehr."),
  ] },
  { id: "c3.door_grumpy", kind: "say", next: "c3.rahel_who", lines: [
    C(RAHEL, "Mitten in der Nacht so ein Gerumpel! Na gut, kommt's halt herein. Aber ein Zimmer hab ich keines mehr."),
  ] },
  { id: "c3.rahel_who", kind: "spotlight", fresh: true, prompt: "Wer redet mit der Wirtin?",
    help: { traits: ["chatterbox", "bargainer", "joker"], hinder: ["grumbler"], items: ["geld", "floete"] }, next: "c3.rahel" },
  { id: "c3.rahel", kind: "dialogue", character: RAHEL, prompt: "Was sagst du zur Wirtin?", options: [
    { label: "Wir nehmen alles, Hauptsache ein Dach.", next: "c3.stable", lines: [
      C(RAHEL, "Alles? Dann hätt ich was. Einen Stall. Mit Ochs. Der Ochs ist ein bisserl eigen."),
    ] },
    { label: "Wir helfen Ihnen in der Küche.", next: "c3.kitchen" },
    { label: "Wir zahlen gut.", if: { item: "geld" }, next: "c3.stable", effects: [{ set: "inn_friend" }], lines: [
      C(RAHEL, "Zwei Silberlinge? Das ist mehr als genug. Dafür kriegt ihr den Stall, frisches Stroh und morgen eine Suppe."),
    ] },
    { label: "Wir spielen Ihnen ein Lied auf der Flöte.", if: { item: "floete" }, next: "c3.stable", effects: [{ set: "inn_friend" }], lines: [
      C(RAHEL, "Ach, das hat mir schon lang keiner mehr vorgespielt. Ihr kriegt meinen Stall, und morgen eine Suppe."),
    ] },
    { label: "Wie wär's mit einem Freundschaftspreis?", if: { actorTrait: "bargainer" }, next: "c3.stable", lines: [
      C(RAHEL, "Freundschaftspreis? Für einen Stall? Gratis, ihr Schlitzohren. Aber ausmisten müsst's selber."),
    ] },
  ] },
  { id: "c3.kitchen", kind: "roll", prompt: "Klappt die Hilfe in der Küche?", need: 4,
    help: { traits: ["foodie", "organizer", "grumbler"], hinder: ["unlucky", "sleepyhead"] },
    success: "c3.offer", fail: "c3.offer",
    successLines: [N("Im Handumdrehen ist das Geschirr gewaschen und die Suppe umgerührt. Die Wirtin ist begeistert.")],
    failLines: [N("Ein Teller fällt, dann noch einer. Die Wirtin nimmt euch sanft das Geschirrtuch aus der Hand.")],
    successEffects: [{ set: "inn_friend" }, { log: "In Rahels Küche wurde fleißig mitgeholfen." }] },
  { id: "c3.offer", kind: "say", next: "c3.stable", lines: [
    C(RAHEL, "Wisst's was? Ich hab einen Stall. Mit Ochs. Für heute Nacht gehört er euch."),
  ] },
  { id: "c3.stable", kind: "say", next: "c3.prepare", lines: [
    N("Der Stall ist klein und riecht nach Heu. In der Ecke steht ein Ochs und kaut. Er schaut euch an, als wärt ihr ihm eine Erklärung schuldig."),
  ] },
  { id: "c3.prepare", kind: "vote", prompt: "Wie macht ihr den Stall gemütlich?", mark: "Der Stall", options: [
    { label: "Mit der Decke ein Bett für Maria machen", if: { item: "decke" }, next: "c3.ox", effects: [{ set: "cozy" }], lines: [
      N("Die Decke kommt aufs frische Stroh. Das schönste Bett von ganz Bethlehem."),
    ] },
    { label: "Die Laterne an den Balken hängen", if: { item: "laterne" }, next: "c3.ox", effects: [{ set: "cozy" }], lines: [
      N("Die Laterne hängt am Balken und taucht alles in goldenes Licht."),
    ] },
    { label: "Die weiche Wolle in die Krippe legen", if: { item: "wolle" }, next: "c3.ox", effects: [{ set: "cozy" }, { log: "Mit der Wolle wurde die Krippe weich wie eine Wolke." }], lines: [
      N("Die Wolle kommt unter das Heu in der Krippe. Jetzt liegt man darin wie auf einer Wolke."),
    ] },
    { label: "Mit dem Seil eine Wäscheleine für die Windeln spannen", if: { item: "seil" }, next: "c3.ox", effects: [{ set: "cozy" }, { log: "Quer durch den Stall hing eine Wäscheleine für die Windeln." }], lines: [
      N("Quer durch den Stall hängt jetzt eine Wäscheleine. Die Windeln können kommen. Der Ochs findet das sehr verdächtig."),
    ] },
    { label: "Die Kerze anzünden", if: { item: "kerze" }, next: "c3.ox", effects: [{ set: "cozy" }], lines: [
      N("Die Kerze steht sicher auf einem Stein, weit weg vom Stroh. Ihr kleines Licht macht den ganzen Stall warm."),
    ] },
    { label: "Frisches Stroh aufschütteln", next: "c3.straw_who" },
  ] },
  { id: "c3.straw_who", kind: "spotlight", prompt: "Wer schüttelt das Stroh auf?",
    help: { traits: ["grumbler", "organizer", "stubborn"], hinder: ["sleepyhead", "foodie"] }, next: "c3.straw" },
  { id: "c3.straw", kind: "roll", prompt: "Wird das Stroh schön flaumig?", need: 3,
    help: { traits: ["grumbler", "organizer", "stubborn"], hinder: ["sleepyhead", "foodie"] },
    success: "c3.ox", fail: "c3.ox",
    successLines: [N("Das Stroh ist so flaumig, dass sogar der Ochs neidisch herüberschaut.")],
    failLines: [N("Ein Strohhalm landet in der Nase, ein Niesanfall, und das Stroh fliegt überall herum. Aber am Ende geht es schon.")],
    successEffects: [{ set: "cozy" }] },
  { id: "c3.ox", kind: "vote", prompt: "Und was macht ihr mit dem Ochs?", lines: [
    N("Der Ochs schnaubt. Er ist nicht begeistert über die späten Gäste."),
  ], options: [
    { label: "Freundlich mit ihm reden", if: { trait: "animal_lover" }, next: "c3.birth", effects: [{ set: "ox_friend" }], lines: [
      N("Nach ein paar freundlichen Worten legt sich der Ochs hin und macht Platz. Er wärmt sogar ein bisserl."),
    ] },
    { label: "Ihn am Honig schlecken lassen", if: { item: "honig" }, next: "c3.birth", effects: [{ set: "ox_friend" }], lines: [
      N("Der Ochs schleckt einmal quer über den Honigtopf und ist ab sofort ein ganz anderer Ochs."),
    ] },
    { label: "Ihm ein Stück Brot geben", if: { item: "brot" }, next: "c3.birth", effects: [{ set: "ox_friend" }], lines: [
      N("Das Brot verschwindet mit einem Haps. Der Ochs brummt zufrieden und rückt zur Seite."),
    ] },
    { label: "Ihn einfach in Ruhe lassen", next: "c3.birth", lines: [
      N("Der Ochs und ihr einigt euch ohne Worte: Jeder bleibt in seiner Ecke."),
    ] },
  ] },
  { id: "c3.birth", kind: "say", next: "c3.verse", effects: [{ log: "In Rahels Stall kam das Kind zur Welt." }], lines: [
    N("Und in dieser Nacht, in diesem kleinen Stall, bringt Maria ihren Sohn zur Welt. Sie wickelt ihn in Windeln und legt ihn in die Krippe."),
    G("Jetzt wird es ganz still. Sogar der Ochs hört auf zu kauen."),
  ] },
  { id: "c3.verse", kind: "verse", verse: "inn", next: "c4.title" },
];
