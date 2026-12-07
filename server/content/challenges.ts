// Group challenges: small tasks that can fail. After a miss the group tries again; the third try
// always counts, so nobody gets stuck. All lines are fixed, so their voices are rendered ahead.

export const MAX_ATTEMPTS = 3;

export interface ChallengeLines {
  /** Before the task, read by Gabriel. */
  intro?: string;
  /** After a miss, one per retry (Gabriel). Empty for tasks that cannot fail. */
  fail: string[];
  /** After the third miss: Gabriel helps out. */
  rescue: string;
  /** After a success. */
  success: string[];
}

export const CHALLENGES = {
  candles: {
    intro: "Gabriel findet nur zu einem Haus, in dem alle Kerzen gleichzeitig aufleuchten. Wartet, bis alle bereit sind, und dann zählt gemeinsam: eins, zwei, drei!",
    fail: [
      "Die Flammen flackern durcheinander, und Gabriel fliegt eine Runde zu viel um den Kirchturm. Noch einmal, diesmal alle auf drei!",
      "Fast! Aber eine Kerze war zu spät dran. Zählt laut mit: eins, zwei, drei!",
    ],
    rescue: "Gabriel kneift die Augen zusammen. „Gut, das reicht mir. Ich sehe euch!“",
    success: ["Alle Kerzen leuchten auf einmal! Gabriel sieht das Licht schon von den Wolken aus.", "Wunderbar, wie ein einziges Licht! Gabriel nimmt Kurs auf Nazareth."],
  },
  donkey: {
    intro: "Jetzt heißt es gemeinsam antreiben! Der Esel geht nur, wenn ihr zusammen genug Schritte schafft, bevor die Zeit um ist.",
    fail: [
      "Der Esel bleibt mitten am Hang stehen und schaut beleidigt. Das war zu langsam. Noch einmal, schneller!",
      "Wieder nicht ganz oben! Der Esel rutscht ein Stück zurück. Ein letzter Anlauf, alle zusammen!",
    ],
    rescue: "Der Esel seufzt tief, dreht sich um und trottet dann doch hinauf. Er wollte nur zeigen, wer hier der Chef ist.",
    success: ["Geschafft! Der Esel steht oben auf dem Pass und schaut stolz ins Tal.", "Hü! Der Esel trabt über den Pass, als wäre es seine eigene Idee gewesen."],
  },
  password: {
    fail: [
      "Die Tür bleibt zu. Von drinnen ruft es: „Falsches Losungswort!“ Erklärt es noch einmal, mit anderen Worten!",
      "„Wieder falsch!“, ruft es durch die Tür. Noch ein Versuch!",
    ],
    rescue: "Die Tür geht trotzdem auf. „Ach, kommt halt herein. Bei dieser Kälte frage ich nicht so genau.“",
    success: ["„Richtig!“, ruft es von drinnen, und der Riegel wird zurückgeschoben.", "Das stimmt! Die Tür öffnet sich einen Spalt."],
  },
  lostSheep: {
    fail: [
      "Dort ist kein Schaf, nur ein verdutzter Igel. Hört noch einmal genau auf eure Hinweise und redet miteinander!",
      "Wieder leer! Aber jetzt hat jeder einen neuen Hinweis bekommen. Sagt sie laut!",
    ],
    rescue: "Da blökt es plötzlich ganz laut. Das Schaf kommt von selbst heraus, es hatte genug vom Verstecken.",
    success: ["Gefunden! Das Schaf ist sehr erleichtert und ein bisschen beleidigt.", "Da ist es! Das Schaf wird sofort ins Warme gebracht."],
  },
  sheepCount: {
    intro: "Zählt die Schafe auf dem Fernseher! Aber Achtung, sie laufen herum. Wer am Ende höchstens eins daneben liegt, hat gut gezählt.",
    fail: [
      "Da haben sich ein paar Schafe doppelt zählen lassen. Die Herde läuft noch einmal vorbei, zählt neu!",
      "Wieder daneben! Die Schafe kichern. Ein letztes Mal, ganz langsam zählen!",
    ],
    rescue: "Der älteste Hirte brummt: „Ich weiß es eh. Es sind alle da, bis auf eines.“",
    success: ["Genau gezählt! Kein Schaf ist euch entwischt.", "Stimmt! Ihr seid geborene Hirten."],
  },
  choir: {
    intro: "Die Engel brauchen Verstärkung. Singt mit, aber alle gleichzeitig! Zählt gemeinsam bis drei, dann tippt alle auf Halleluja.",
    fail: [
      "Das klang eher wie ein Kanon. Noch einmal, alle zusammen auf drei!",
      "Schon besser, aber jemand hat nachgeklappert. Ein letztes Mal!",
    ],
    rescue: "Die Engel lachen und singen einfach lauter. Im Himmel zählt auch das Mitmachen.",
    success: ["Ein einziges Halleluja, so laut, dass sogar die Schafe aufwachen!", "Perfekt im Takt. Die Engel sind begeistert."],
  },
  lantern: {
    fail: [],
    rescue: "",
    success: ["Die Laterne war bei jedem einmal. Jetzt kennt ihr die Reihenfolge für den Weg."],
  },
  starPath: {
    intro: "Der Stern zeigt euch kurz den Weg durch die Wüste. Merkt ihn euch gut! Danach tippt ihr ihn reihum ein, jeder einen Schritt. Helft einander!",
    fail: [
      "Falsch abgebogen! Die Kamele stehen vor einer Sanddüne. Der Stern zeigt den Weg noch einmal.",
      "Wieder im Kreis gelaufen! Schaut genau hin, der Stern zeigt es ein letztes Mal.",
    ],
    rescue: "Das älteste Kamel kennt den Weg auswendig und geht einfach voraus.",
    success: ["Genau richtig! Die Karawane findet sicher durch die Nacht.", "Kein einziger Umweg! Der Stern funkelt zufrieden."],
  },
} satisfies Record<string, ChallengeLines>;

export type ChallengeId = keyof typeof CHALLENGES;

/** Where the lost sheep can hide (the TV numbers them 1 to 6). */
export const HIDING_PLACES = ["Hinter dem Busch", "Am Brunnen", "Unter dem Olivenbaum", "Hinter dem Felsen", "Beim Lagerfeuer", "Im Heuhaufen"];

/** Steps of the star path: twice as long as it used to be, a little shorter for two. */
export function starPathLength(players: number) {
  return players > 2 ? 10 : 8;
}

/** Words for the inn's password game: easy to describe, all of them fit the story. */
export const PASSWORDS = [
  "Sternschnuppe", "Lebkuchen", "Strohhalm", "Kerze", "Glocke", "Laterne", "Honig", "Kamel",
  "Feigenbaum", "Brunnen", "Wiege", "Mantel", "Krippe", "Schaf", "Esel", "Brot", "Trompete", "Engel",
  "Ofen", "Decke", "Schlüssel", "Leiter", "Apfel", "Nuss",
];

/** Directions for the star path (TV and phones show the arrows). */
export const DIRECTIONS = ["Links", "Geradeaus", "Rechts"];
export const ARROWS = ["←", "↑", "→"];

/** "Hinter dem Busch" → "Nicht hinter dem Busch." */
export function notThere(place: string): string {
  const p = place.trim().replace(/[.!]+$/, "");
  return `Nicht ${p[0].toLowerCase()}${p.slice(1)}.`;
}

/**
 * Splits hints about the hiding place among the players: every hint rules out one wrong place.
 * The first try leaves two places open, so the group has to talk; later tries rule out all but one.
 */
export function sheepClues(places: string[], answer: number, playerIds: string[], attempt: number, order: number[]): Record<string, string[]> {
  const wrong = order.filter((i) => i !== answer && i < places.length);
  const shown = attempt === 1 ? wrong.slice(0, Math.max(1, wrong.length - 1)) : wrong;
  const out: Record<string, string[]> = Object.fromEntries(playerIds.map((id) => [id, [] as string[]]));
  // Round robin; with more players than hints, hints are shared.
  const n = Math.max(shown.length, playerIds.length);
  for (let k = 0; k < n; k++) {
    const id = playerIds[k % playerIds.length];
    const hint = notThere(places[shown[k % shown.length]]);
    if (!out[id].includes(hint)) out[id].push(hint);
  }
  return out;
}
