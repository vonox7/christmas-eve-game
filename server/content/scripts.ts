// Station script schemas (shared by the Claude narrator and the offline narrator)
// plus hand-written fallback drafts. Placeholders like {Mary} or {shepherd} are resolved
// by template.ts against the actual cast; prepared drafts (drafts/*.json) use the same format.
import { z } from "zod";

const Option = z.object({ label: z.string(), outcome: z.string() });
const Innkeeper = z.object({ name: z.string(), greeting: z.string() });

export const SCHEMAS = {
  annunciation: z.object({
    intro: z.string(),
    gabriel_entrance: z.string(),
    mary_question: z.string(),
    suggestions: z.array(z.string()),
    ways_to_say: z.array(Option),
    closing: z.string(),
  }),
  journey: z.object({
    intro: z.string(),
    items: z.array(z.string()),
    obstacle: z.string(),
    solutions: z.array(Option),
    donkey_prompt: z.string(),
    suggestions: z.array(z.string()),
    closing: z.string(),
  }),
  inn: z.object({
    intro: z.string(),
    innkeeper1: Innkeeper,
    prompt1: z.string(),
    suggestions1: z.array(z.string()),
    price: z.number().int(),
    innkeeper2: Innkeeper,
    prompt2: z.string(),
    suggestions2: z.array(z.string()),
    closing: z.string(),
  }),
  shepherds: z.object({
    intro: z.string(),
    sheep: z.number().int(),
    hiding_places: z.array(z.string()),
    hiding_place: z.number().int(),
    angel_entrance: z.string(),
    shepherd_prompt: z.string(),
    suggestions: z.array(z.string()),
    choir_text: z.string(),
    closing: z.string(),
  }),
  star: z.object({
    intro: z.string(),
    lantern_text: z.string(),
    herod_entrance: z.string(),
    herod_prompt: z.string(),
    suggestions: z.array(z.string()),
    routes: z.array(Option),
    closing: z.string(),
  }),
  manger: z.object({
    intro: z.string(),
    gift_prompt: z.string(),
    closing: z.string(),
  }),
} as const;

export type StationId = keyof typeof SCHEMAS;
export const STATION_IDS = Object.keys(SCHEMAS) as StationId[];
/**
 * Prepared answers to the suggestions, in the same order (offline scripts only; Claude answers
 * live). replies belongs to suggestions, replies1/replies2 to suggestions1/suggestions2.
 */
export type PreparedReplies = { replies?: string[]; replies1?: string[]; replies2?: string[] };
export type StationScript<K extends StationId = StationId> = z.infer<(typeof SCHEMAS)[K]> & PreparedReplies;
export type AnyScript = { [K in StationId]: StationScript<K> }[StationId];

export const STATION_TITLES: Record<StationId, { title: string; subtitle: string; scene: string }> = {
  annunciation: { title: "Der Engel bei Maria", subtitle: "Nazareth, am Abend", scene: "nazareth" },
  journey: { title: "Unterwegs nach Bethlehem", subtitle: "Auf staubigen Wegen", scene: "road" },
  inn: { title: "Die Herbergssuche", subtitle: "Bethlehem, in der Nacht", scene: "town" },
  shepherds: { title: "Die Hirten auf dem Feld", subtitle: "Vor den Toren Bethlehems", scene: "field" },
  star: { title: "Dem Stern nach", subtitle: "Aus dem Morgenland", scene: "desert" },
  manger: { title: "An der Krippe", subtitle: "Im Stall von Bethlehem", scene: "stable" },
};

/** Minimum list sizes the engine relies on. Scripts that fall short are topped up from a fallback. */
export const LIST_MINIMUMS: Record<string, number> = {
  suggestions: 3, suggestions1: 3, suggestions2: 3, ways_to_say: 3, solutions: 3, routes: 3,
  items: 6, hiding_places: 6,
};

// ---------------------------------------------------------------------------------------------
// Fallback drafts. Placeholders: {Mary} {Joseph} {shepherd}/{Shepherd} {magus}/{Magus} (with article,
// capitalised form for sentence starts), {name} (current speaker), {all}.

export const FALLBACK: { [K in StationId]: StationScript<K>[] } = {
  annunciation: [
    {
      intro: "Nazareth, an einem stillen Abend. Maria kehrt den Hof, Josef hobelt nebenan an einem Tisch, der einfach nicht gerade werden will. Und hoch oben über den Wolken macht sich ein Engel auf den Weg. Sein Name ist Gabriel, und er hat eine sehr wichtige Nachricht.",
      gabriel_entrance: "Ein helles Licht! Gabriel landet, etwas schief, mitten im Wäschekorb. „Fürchte dich nicht, Maria! Du hast Gnade bei Gott gefunden. Du wirst einen Sohn bekommen, und du sollst ihn Jesus nennen.“ Dann klopft er an seinen Heiligenschein. „Hallo? Hört man mich? Die Verbindung hier unten ist furchtbar.“",
      mary_question: "Gabriel fragt: „Maria, was sagst du zu dieser Nachricht?“",
      suggestions: ["Wie soll das zugehen?", "Mir geschehe, wie du gesagt hast.", "Darf ich das Josef selbst erzählen?"],
      replies: [
        "Der Heilige Geist wird über dich kommen. Bei Gott ist nichts unmöglich. Ehrlich gesagt verstehe ich es selbst nicht ganz, und ich bin ein Engel.",
        "Das ist die schönste Antwort, die ich je bekommen habe. Die meisten Leute schreien zuerst einmal, wenn ich auftauche.",
        "Bitte gern! Beim letzten Mal habe ich einem Priester eine Nachricht gebracht, und der hat danach monatelang kein Wort mehr herausgebracht. Mach du das lieber selbst.",
      ],
      ways_to_say: [
        { label: "Beim Abendessen", outcome: "Maria sagt es Josef beim Abendessen. Josef verschluckt sich am Brot, hustet, lächelt dann und sagt: „Dann bauen wir wohl eine Wiege.“" },
        { label: "Mit einem Strohstern", outcome: "Maria bastelt einen kleinen Stern aus Stroh und legt ihn Josef auf die Werkbank. Josef dreht ihn hin und her, und plötzlich versteht er. Er muss sich erst einmal setzen." },
        { label: "Gabriel soll es sagen", outcome: "Gabriel erscheint Josef im Traum. Leider mit schlechtem Empfang: Josef versteht nur „Kind“, „heiraten“ und „keine Angst“. Aber das reicht ihm völlig." },
      ],
      closing: "So beginnt die größte Geschichte der Welt in einem ganz kleinen Haus in Nazareth. Gabriel fliegt zurück in den Himmel und vergisst vor lauter Freude, den Wäschekorb wieder aufzustellen.",
    },
    {
      intro: "Es ist Abend in Nazareth. Die Hühner sind im Stall, die Lampen werden angezündet. Maria sitzt am Fenster. Sie ahnt nicht, dass gleich der wichtigste Besuch ihres Lebens kommt.",
      gabriel_entrance: "Es wird hell im Zimmer. Ein Engel steht da, ein bisschen außer Atem. „Sei gegrüßt, Maria! Fürchte dich nicht. Du wirst einen Sohn gebären und ihn Jesus nennen.“ Er schüttelt seine Flügel. „Entschuldigung, ich bin durch drei Wolken geflogen. Hast du alles verstanden?“",
      mary_question: "Gabriel beugt sich vor: „Maria, was möchtest du mir antworten?“",
      suggestions: ["Ich bin bereit.", "Das ist ja eine Überraschung!", "Muss ich das jetzt Josef sagen?"],
      replies: [
        "Dann ist es abgemacht. Der Himmel freut sich, und ich mich auch. Endlich einmal eine Botschaft ohne Rückfragen.",
        "Für mich auch, glaub mir! Ich habe den Auftrag erst heute in der Früh bekommen, mit dem Vermerk: sehr dringend.",
        "Das wäre lieb von dir. Sonst muss ich ihm im Traum erscheinen, und im Traum ist mein Empfang noch schlechter.",
      ],
      ways_to_say: [
        { label: "Bei einem Spaziergang", outcome: "Auf einem Spaziergang durch die Felder erzählt Maria es Josef. Josef bleibt stehen, schaut lange in den Himmel und nimmt dann ihre Hand." },
        { label: "Mit einem Brief", outcome: "Maria schreibt einen Brief. Josef liest ihn dreimal, dann holt er sein bestes Holz. Er will eine Wiege bauen, die schönste in ganz Galiläa." },
        { label: "Über die Nachbarin", outcome: "Die Nachbarin hat zufällig alles mitgehört und erzählt es Josef schneller, als Maria es könnte. Josef ist erst verwirrt, dann gerührt. In Nazareth bleibt eben nichts geheim." },
      ],
      closing: "Gabriel verabschiedet sich mit einer Verbeugung und stößt dabei an den Türrahmen. „Alles Gute, Maria! Wir sehen uns wieder, spätestens in Bethlehem.“",
    },
  ],
  journey: [
    {
      intro: "Kaiser Augustus hat befohlen: Alle müssen sich zählen lassen, jeder in seiner Heimatstadt. Für Josef heißt das: Bethlehem. Gut einhundertfünfzig Kilometer, zu Fuß, mit einem Esel, der eigene Pläne hat.",
      items: ["Brot", "Wolldecke", "Laterne", "Honigtopf", "Wasserschlauch", "Flöte"],
      obstacle: "Am zweiten Tag versperrt ein umgestürzter Feigenbaum den Weg. Der Esel setzt sich davor und frisst die Feigen. Er hat offensichtlich nicht vor, sich zu bewegen.",
      solutions: [
        { label: "Esel mit Honig locken", outcome: "Ein Löffel Honig, und der Esel ist wie verwandelt. Er springt fast über den Baum. Nur kleben jetzt seine Ohren." },
        { label: "Baum gemeinsam wegrollen", outcome: "Alle packen an. Mit vereinten Kräften rollt der Baum zur Seite. Der Esel schaut zu und nickt, als hätte er geholfen." },
        { label: "Einen Umweg nehmen", outcome: "Der Umweg führt durch ein Dorf, in dem gerade Hochzeit gefeiert wird. Es gibt Brot und Wein, und der Esel bekommt eine Blume hinters Ohr." },
      ],
      donkey_prompt: "Der Esel bleibt am steilen Pass stehen und schaut dich an. Was sagst du ihm, damit er weitergeht?",
      suggestions: ["Komm, nur noch ein kleines Stück!", "Du bist der tapferste Esel der Welt.", "In Bethlehem gibt es frisches Heu."],
      replies: [
        "Ein kleines Stück? Das hast du vor drei Hügeln auch schon gesagt. Ich zähle mit, weißt du.",
        "Der tapferste? Hm. Das stimmt natürlich. Ein tapferer Esel kann nicht einfach sitzen bleiben. Also gut.",
        "Frisches Heu? Nicht das vom letzten Jahr? Dann bin ich schon unterwegs. Haltet euch fest!",
      ],
      closing: "Nach vielen Tagen sehen sie es endlich in der Ferne: Bethlehem, die Stadt Davids. Die Füße tun weh, der Esel ist beleidigt, aber alle sind angekommen.",
    },
    {
      intro: "Ein Bote ruft auf dem Marktplatz: „Befehl des Kaisers! Jeder lasse sich zählen in seiner Stadt!“ Josef seufzt und holt den Esel aus dem Stall. Der Esel seufzt auch. Es geht nach Bethlehem.",
      items: ["Fladenbrot", "Warmer Mantel", "Öllampe", "Datteln", "Wasserkrug", "Holzspielzeug"],
      obstacle: "Mitten auf dem Weg steht ein römischer Zöllner mit einer langen Liste. „Halt! Wer hier durch will, muss erst Formular sieben ausfüllen. In dreifacher Ausfertigung.“",
      solutions: [
        { label: "Höflich alles ausfüllen", outcome: "Es dauert eine Stunde. Am Ende stempelt der Zöllner alles ab und schenkt ihnen eine Dattel. „Ihr seid die Ersten, die es richtig gemacht haben.“" },
        { label: "Etwas zu essen anbieten", outcome: "Ein Stück Brot und ein freundliches Wort wirken Wunder. Der Zöllner winkt sie durch und ruft: „Gute Reise! Und grüßt mir Bethlehem!“" },
        { label: "Den Esel vorschicken", outcome: "Der Esel trottet einfach los. Der Zöllner ruft „Halt!“, aber der Esel hört nicht. Alle anderen folgen ihm. Manchmal ist Sturheit eben eine Gabe." },
      ],
      donkey_prompt: "Der Esel will nicht über den steinigen Pass. Er schaut dich mit großen Augen an. Was sagst du zu ihm?",
      suggestions: ["Bitte, lieber Esel!", "Du schaffst das, ich glaube an dich.", "Oben gibt es eine Karotte."],
      replies: [
        "Lieber Esel, das hört man gern. Aber einmal bitten ist zu wenig. Ich will es dreimal hören. Na gut, zweimal.",
        "Du glaubst an mich? Das hat noch nie jemand zu mir gesagt. Ich muss mich kurz schnäuzen. Dann gehen wir.",
        "Eine Karotte? Eine ganze? Für mich allein? Ich bin praktisch schon oben.",
      ],
      closing: "Am Abend des letzten Tages leuchten die Lichter von Bethlehem. Die Stadt ist voller Menschen und Stimmen. Jetzt brauchen sie nur noch ein Dach über dem Kopf.",
    },
  ],
  inn: [
    {
      intro: "Bethlehem ist überfüllt. Überall Reisende, überall Gedränge. Maria ist müde, Josef ist besorgt, und der Esel ist hungrig. Sie brauchen dringend eine Herberge.",
      innkeeper1: { name: "Wirt Ezechiel", greeting: "Die Tür geht einen Spalt auf. Ein Wirt mit Schlafmütze schaut heraus. „Was ist denn? Es ist spät! Wir sind voll bis unters Dach. Sogar in der Badewanne schläft einer.“" },
      prompt1: "Was sagst du dem müden Wirt Ezechiel?",
      suggestions1: ["Wir brauchen dringend ein Zimmer.", "Meine Frau bekommt bald ein Kind.", "Gibt es nicht irgendeinen kleinen Platz?"],
      replies1: [
        "Dringend? Heute ist alles dringend! Der Mann in der Badewanne hat auch gesagt, dass es dringend ist.",
        "Ein Kind? Ach du meine Güte. Ich würde ja gern helfen, aber bei mir schlafen sogar die Hühner schon im Stehen. Fragt weiter unten in der Gasse.",
        "Einen kleinen Platz? Im Kasten schläft schon meine Schwiegermutter. Nein, es geht wirklich nicht. Tut mir leid.",
      ],
      price: 12,
      innkeeper2: { name: "Wirtin Rahel", greeting: "An der nächsten Tür öffnet eine Wirtin mit Mehl an den Händen. Sie schaut Maria an und wird ganz still. „Ach, du liebe Zeit. Kommt erst einmal herein aus der Kälte.“" },
      prompt2: "Was sagst du der freundlichen Wirtin Rahel?",
      suggestions2: ["Danke, Sie schickt der Himmel!", "Haben Sie vielleicht einen Stall?", "Wir sind mit allem zufrieden."],
      replies2: [
        "Der Himmel? Na, dann soll er mir einmal beim Abwasch helfen. Kommt, kommt, hinten im Stall ist es warm.",
        "Einen Stall habe ich, mit einem Ochsen und frischem Stroh. Für einen König reicht es nicht, aber für heute Nacht schon.",
        "Gut, denn mehr als den Stall habe ich nicht. Aber ich bringe euch eine Suppe, die ist besser als jedes Zimmer.",
      ],
      closing: "Im Haus ist kein Platz mehr, aber hinten im Stall, bei Ochs und Esel, liegt frisches Stroh. Rahel bringt eine Decke und eine Laterne. Und in dieser Nacht wird dort, in einer Futterkrippe, ein Kind geboren.",
    },
    {
      intro: "In Bethlehem ist kein Durchkommen. Die Volkszählung hat die ganze Verwandtschaft Davids in die Stadt gespült. Mit jeder Gasse wird die Hoffnung auf ein Bett ein bisschen kleiner.",
      innkeeper1: { name: "Wirt Benjamin", greeting: "„Ausgebucht!“, ruft ein Wirt, bevor die Tür ganz offen ist. „Ausgebucht, ausgebucht, ausgebucht. Ich habe heute schon zweihundert Mal ausgebucht gesagt.“" },
      prompt1: "Wie überredest du Wirt Benjamin?",
      suggestions1: ["Bitte, nur für eine Nacht!", "Wir zahlen auch gut.", "Sehen Sie nicht, wie dringend es ist?"],
      replies1: [
        "Eine Nacht, das sagen alle, und dann bleiben sie bis Ostern. Ausgebucht, tut mir leid.",
        "Gut zahlen? Das hat der Römer vor euch auch gesagt, und der hat mit Steuerbescheiden bezahlt. Nein, ausgebucht.",
        "Ich sehe es ja, und mir tut das Herz weh. Aber wo nichts frei ist, kann ich nichts hergeben. Probiert es weiter hinten.",
      ],
      price: 20,
      innkeeper2: { name: "Wirtin Hanna", greeting: "Die letzte Tür in der Gasse. Eine alte Wirtin öffnet und lächelt. „Ich habe euch schon kommen sehen. Ein Zimmer habe ich nicht. Aber vielleicht etwas Besseres.“" },
      prompt2: "Was antwortest du der alten Wirtin Hanna?",
      suggestions2: ["Etwas Besseres? Zeigen Sie es uns!", "Wir nehmen alles, was trocken ist.", "Danke, dass Sie uns helfen."],
      replies2: [
        "Kommt mit, hinter das Haus. Es ist nur ein Stall, aber heute Nacht ist er etwas ganz Besonderes. Das spüre ich.",
        "Trocken ist er, und warm vom Ochsen. Nur der Ochs schnarcht. Aber euer Esel wohl auch.",
        "Gern. Wer heute an meine Tür klopft, den schickt der Himmel. Das hat schon meine Mutter gesagt.",
      ],
      closing: "Hanna führt sie in den Stall hinter dem Haus. Es riecht nach Heu, der Ochse schnauft freundlich. Und genau hier, wo niemand ein Kind erwarten würde, kommt Jesus zur Welt.",
    },
  ],
  shepherds: [
    {
      intro: "Auf den Feldern vor Bethlehem ist es kalt und still. Die Hirten wachen bei ihren Herden. Das Feuer knistert, jemand gähnt sehr laut. Es ist die Nacht, in der alles anders wird.",
      sheep: 23,
      hiding_places: ["Hinter dem Busch", "Am Brunnen", "Unter dem Olivenbaum", "Hinter dem Felsen", "Beim Lagerfeuer", "Im Heuhaufen"],
      hiding_place: 2,
      angel_entrance: "Plötzlich wird die Nacht taghell. Ein Engel steht über dem Feld, und die Hirten fürchten sich sehr. Es ist Gabriel, diesmal mit voller Leuchtkraft. „Fürchtet euch nicht! Ich verkündige euch große Freude. Euch ist heute der Heiland geboren, in der Stadt Davids!“",
      shepherd_prompt: "Der Engel schaut dich an. Was antwortest du ihm?",
      suggestions: ["Wo finden wir das Kind?", "Wir machen uns sofort auf den Weg!", "Bitte nicht so laut, die Schafe schlafen."],
      replies: [
        "In Bethlehem, in einem Stall, in einer Futterkrippe. Ihr könnt es nicht verfehlen. Folgt einfach dem Licht.",
        "Sehr gut! Ich passe solange auf die Schafe auf. Wie schwer kann das schon sein?",
        "Entschuldigung! Im Himmel gibt es keinen Leiseknopf. Ich flüstere ab jetzt. Also: Ein Kind ist geboren.",
      ],
      choir_text: "Und auf einmal ist der ganze Himmel voller Engel. Sie singen: „Ehre sei Gott in der Höhe, und Friede auf Erden!“ Sogar die Schafe hören andächtig zu.",
      closing: "Die Hirten lassen das Feuer brennen, nehmen das kleinste Lamm auf den Arm und eilen nach Bethlehem.",
    },
    {
      intro: "Nacht auf dem Hirtenfeld. Die Sterne funkeln, die Schafe blöken leise im Schlaf. Die Hirten erzählen sich Geschichten, und keiner ahnt, dass sie gleich selbst Teil der größten Geschichte werden.",
      sheep: 31,
      hiding_places: ["Im Gebüsch", "Hinter der Mauer", "Am Bach", "Unter dem Karren", "Beim Feigenbaum", "Hinter dem Zelt"],
      hiding_place: 4,
      angel_entrance: "Ein Licht, heller als tausend Lagerfeuer. Ein Engel! Die Hirten werfen sich ins Gras. „Fürchtet euch nicht!“, ruft Gabriel. „Euch ist heute der Retter geboren. Ihr findet das Kind in Windeln gewickelt und in einer Krippe liegend.“",
      shepherd_prompt: "Gabriel wartet auf eine Antwort. Was sagst du?",
      suggestions: ["Ein Kind in einer Krippe? Das müssen wir sehen!", "Bist du wirklich ein Engel?", "Danke für die gute Nachricht!"],
      replies: [
        "Genau so! Lauft los, die Nacht ist kurz, und das Kind wartet schon auf euch.",
        "Erzengel Gabriel, mit Ausweis. Nur das Foto darauf ist schon ein paar hundert Jahre alt.",
        "Gern geschehen. Gute Nachrichten zu bringen ist das Schönste an meiner Arbeit. Der Empfang ist das Schlimmste.",
      ],
      choir_text: "Der Himmel öffnet sich, und ein ganzer Chor singt: „Ehre sei Gott in der Höhe!“ Es klingt so schön, dass sogar der älteste Hirte eine Träne verdrückt.",
      closing: "Die Hirten sehen sich an. Dann laufen sie los, so schnell sie können, über die Felder nach Bethlehem.",
    },
  ],
  star: [
    {
      intro: "Weit im Osten haben Sterndeuter einen neuen, hellen Stern entdeckt. Sie packen Gold, Weihrauch und Myrrhe ein und folgen ihm, Nacht für Nacht, durch die Wüste.",
      lantern_text: "Von Hand zu Hand wandert die Laterne, und jeder trägt sie ein Stück des Weges. So kommen alle sicher durch die dunkle Wüste.",
      herod_entrance: "In Jerusalem empfängt sie König Herodes. Er lächelt, aber seine Augen lächeln nicht mit. „Ein neugeborener König, sagt ihr? Wie interessant. Wo genau finde ich ihn denn?“",
      herod_prompt: "König Herodes will wissen, wohin ihr geht. Was sagst du ihm?",
      suggestions: ["Wir folgen nur dem Stern.", "Das wissen wir selbst noch nicht.", "Wir sagen es Ihnen später."],
      replies: [
        "Dem Stern, soso. Wie romantisch. Dann folgt ihm ruhig, und kommt bitte zurück, um mir zu berichten.",
        "Ihr reist durch die halbe Welt und wisst nicht, wohin? Interessant. Sagt es mir, sobald ihr es wisst.",
        "Später. Wie schön. Ich warte so gern. Meine Diener halten euch die Tür auf, wenn ihr wiederkommt.",
      ],
      routes: [
        { label: "Zurück über Jerusalem", outcome: "Doch im Traum werden die Sterndeuter gewarnt: Geht nicht zurück zu Herodes! Also nehmen sie still einen anderen Weg." },
        { label: "Einen anderen Weg nehmen", outcome: "Die Sterndeuter haben ein ungutes Gefühl bei Herodes. Sie kehren auf einem anderen Weg heim. Eine kluge Entscheidung." },
        { label: "Den Stern entscheiden lassen", outcome: "Sie schauen zum Himmel. Der Stern zieht weiter, vorbei an Jerusalem, direkt nach Bethlehem. Herodes wird lange auf Nachricht warten." },
      ],
      closing: "Und siehe, der Stern bleibt stehen, genau über einem kleinen Stall in Bethlehem. Die Sterndeuter sind überglücklich.",
    },
    {
      intro: "Im Morgenland schaut ein Sterndeuter in den Himmel und lässt vor Schreck den Tee fallen. Ein neuer Stern, so hell! Das kann nur eines bedeuten: Ein König ist geboren.",
      lantern_text: "Die Laterne geht reihum. Wer sie trägt, geht vorne. So findet die kleine Karawane ihren Weg durch die Nacht.",
      herod_entrance: "König Herodes lädt sie in seinen Palast ein. Es gibt süßen Wein und noch süßere Worte. „Sagt mir Bescheid, wenn ihr das Kind gefunden habt. Ich möchte es auch anbeten.“",
      herod_prompt: "Herodes schaut dich durchdringend an. Was antwortest du?",
      suggestions: ["Natürlich, Majestät.", "Wir müssen jetzt leider weiter.", "Der Stern weiß den Weg, nicht wir."],
      replies: [
        "Wunderbar. Ich sehe, wir verstehen uns. Gute Reise, meine Freunde.",
        "Schon? Ihr habt den Wein ja kaum angerührt. Nun gut, aber vergesst mich nicht.",
        "Dann soll mir der Stern eine Nachricht schicken. Ich bin für jeden Hinweis dankbar.",
      ],
      routes: [
        { label: "Herodes vertrauen", outcome: "Ein Traum warnt sie in der Nacht: Herodes meint es nicht gut. Am Morgen packen sie leise und nehmen einen anderen Weg." },
        { label: "Lieber vorsichtig sein", outcome: "Etwas stimmt nicht mit diesem König. Die Sterndeuter verlassen Jerusalem noch vor Sonnenaufgang, auf einem Umweg." },
        { label: "Den Kamelen folgen", outcome: "Die Kamele weigern sich, zurück nach Jerusalem zu gehen. Kamele wissen manchmal mehr als Könige. Also geht es auf anderem Weg nach Hause." },
      ],
      closing: "Der Stern zieht vor ihnen her bis nach Bethlehem und bleibt über dem Stall stehen. Die Sterndeuter sind am Ziel.",
    },
  ],
  manger: [
    {
      intro: "Der Stall in Bethlehem. Ochs und Esel schauen neugierig zur Krippe. Darin liegt ein kleines Kind, in Windeln gewickelt. Maria und Josef lächeln. Und nach und nach kommen alle, die in dieser Nacht unterwegs waren.",
      gift_prompt: "{name}, du stehst an der Krippe. Was schenkst du dem Kind, oder was wünschst du dir für diese Familie?",
      closing: "Es ist ganz still im Stall. Nur der Esel kaut zufrieden. Draußen leuchtet der Stern, und für einen Moment scheint die ganze Welt den Atem anzuhalten.",
    },
    {
      intro: "Warmes Licht fällt aus dem Stall in die kalte Nacht. Drinnen schläft ein Kind in einer Futterkrippe. Hirten, Sterndeuter und sogar der Esel werden ganz leise. Hier sind sie alle angekommen.",
      gift_prompt: "{name}, du trittst an die Krippe. Was möchtest du dem Kind schenken, oder was wünschst du dir für uns alle?",
      closing: "Maria behält alles in ihrem Herzen. Und wer genau hinhört, kann draußen noch ganz leise die Engel singen hören.",
    },
  ],
};

/** Optional one-liners that colour a station intro when a player with that personality is present. {character} = their character. */
export const TRAIT_LINES: Record<string, string[]> = {
  joker: ["{Character} flüstert: „Wenigstens müssen wir keine Koffer tragen. Ach nein, doch.“", "{Character} hat schon den dritten Eselwitz erzählt. Der Esel lacht nicht."],
  bible: ["{Character} murmelt leise den passenden Bibelvers mit, Wort für Wort.", "{Character} weiß genau, wie es weitergeht, und sagt es auch."],
  grumbler: ["{Character} brummt: „Volkszählung! Als hätte man im Winter nichts Besseres zu tun.“", "{Character} meckert über den Staub, die Kälte und den Esel. In dieser Reihenfolge."],
  scaredy: ["{Character} zuckt bei jedem Rascheln zusammen. War das ein Löwe? Nein, ein Huhn.", "{Character} fragt zum fünften Mal, ob es hier Räuber gibt."],
  foodie: ["{Character} fragt, ob es in Bethlehem gute Bäckereien gibt.", "{Character} hat schon wieder Hunger und teilt trotzdem das letzte Stück Brot."],
  dreamer: ["{Character} schaut in den Himmel und sagt: „Da oben tut sich etwas. Ich spüre es.“", "{Character} hat letzte Nacht etwas Seltsames geträumt, von einem Stern."],
  organizer: ["{Character} hat eine Karte gezeichnet, mit drei Rastplätzen und einem Notfallplan.", "{Character} zählt nach: Proviant, Decken, Esel. Alles da."],
  animal_lover: ["{Character} unterhält sich angeregt mit dem Esel. Der Esel scheint zuzuhören.", "{Character} hat schon jedem Schaf einen Namen gegeben."],
  bargainer: ["{Character} rechnet aus, wie viel die Reise kostet, und seufzt sehr tief.", "{Character} hat unterwegs zwei Datteln für den Preis von einer ausgehandelt."],
  sleepyhead: ["{Character} ist im Gehen kurz eingenickt und gegen den Esel gelaufen.", "{Character} gähnt so laut, dass die Vögel auffliegen."],
  chatterbox: ["{Character} hat schon allen Leuten am Weg erzählt, was in Nazareth passiert ist.", "{Character} kennt nach fünf Minuten die halbe Karawane beim Namen."],
  unlucky: ["{Character} ist in die einzige Pfütze weit und breit getreten. Mit beiden Füßen.", "{Character} wollte nur kurz die Sandale binden, und schon ist der Esel losgelaufen."],
  stubborn: ["{Character} und der Esel starren sich an. Keiner gibt nach.", "{Character} besteht darauf, dass der Weg links herum kürzer ist."],
};

/** Prepared, short narrator lines for engine events. */
export const LINES = {
  bibleInterjection: "So steht's aber nicht geschrieben!",
  bibleReply: [
    "Oh. Ihr habt recht. Zurück zur Geschichte, wie sie geschrieben steht.",
    "Gabriel räuspert sich verlegen. „Stimmt. Ich halte mich wieder an das Original.“",
  ],
  welcome: "Willkommen zu unserer Reise nach Bethlehem. Heute Abend seid ihr Teil der Weihnachtsgeschichte. Gabriel, der Engel, erzählt. Er hat allerdings manchmal schlechten Empfang.",
  end: "Frohe Weihnachten! Und Gabriel lässt ausrichten: Danke, dass ihr so gut zugehört habt. Besser als er.",
};
