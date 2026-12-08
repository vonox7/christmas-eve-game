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
  herding: {
    intro: "Jeder von euch passt auf eine Seite der Weide auf, das steht auf eurem Handy. Läuft ein Schaf zu eurer Seite, tippt schnell auf den Hund! Kein einziges Schaf darf entwischen. Am Anfang sind sie noch gemütlich, aber dann werden sie immer schneller.",
    fail: [
      "Da ist ein Schaf in die Nacht entwischt. Der Hirte pfeift es zurück. Noch einmal, schaut gut auf den Fernseher!",
      "Wieder eines entwischt! Die Schafe finden das sehr lustig. Ein letztes Mal, gut aufpassen!",
    ],
    rescue: "Der alte Hirtenhund seufzt, dreht eine große Runde und bringt alle Schafe ganz allein zurück.",
    success: ["Die Herde ist beisammen! Die Hirten staunen, was für gute Hunde ihr habt.", "Alle wieder im Pferch! Ihr seid echte Hirten."],
  },
  sheepCount: {
    intro: "Jetzt wird geschätzt! Zum Zählen sind es viel zu viele Schafe, und sie laufen auch noch herum. Jeder tippt am Handy ein, wie viele es sind. Wer höchstens fünf daneben liegt, hat einen echten Hirtenblick.",
    fail: [
      "Daneben! Die Schafe drängeln sich zusammen und stellen sich neu auf. Schätzt noch einmal!",
      "Wieder daneben! Die Schafe kichern. Ein letztes Mal schätzen!",
    ],
    rescue: "Der älteste Hirte brummt: „Ich weiß es eh. Es sind alle da, ich kenn jedes beim Namen.“",
    success: ["Gut geschätzt! Ihr habt einen echten Hirtenblick.", "Fast aufs Schaf genau! Ihr seid geborene Hirten."],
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

/** Sides of the field for the herding game, in the order they are handed out. */
export const HERD_SIDES = ["Links", "Rechts", "Hinten", "Vorne"];
