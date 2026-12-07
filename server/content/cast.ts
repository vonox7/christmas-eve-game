// Roles and personality cards. All player-facing text is German.

export interface Role {
  id: string;
  name: string;
  /** Short description for the phone. */
  info: string;
  /** Roles that can stand in when a station needs this role and nobody has it. */
  group: "mary" | "joseph" | "shepherd" | "magus";
  /** The story speaks of the role, so its forms follow the role, not the person playing it. */
  gender: "m" | "f";
  /** "der Hirte", "die Hirtin", "Maria" */
  the: string;
}

/** Order matters: with n players, the first n roles are on offer. 4 players = the classic cast. */
export const ROLES: Role[] = [
  { id: "mary", name: "Maria", info: "Bekommt Besuch von einem Engel.", group: "mary", gender: "f", the: "Maria" },
  { id: "joseph", name: "Josef", info: "Zimmermann, führt den Esel.", group: "joseph", gender: "m", the: "Josef" },
  { id: "shepherd", name: "Hirte", info: "Hütet nachts die Schafe.", group: "shepherd", gender: "m", the: "der Hirte" },
  { id: "magus", name: "Sterndeuter", info: "Folgt dem Stern aus dem Morgenland.", group: "magus", gender: "m", the: "der Sterndeuter" },
  { id: "shepherdess", name: "Hirtin", info: "Kennt jedes Schaf beim Namen.", group: "shepherd", gender: "f", the: "die Hirtin" },
  { id: "wise_woman", name: "Sterndeuterin", info: "Liest den Himmel wie ein Buch.", group: "magus", gender: "f", the: "die Sterndeuterin" },
  { id: "shepherd_boy", name: "Hirtenbub", info: "Der Jüngste auf dem Feld.", group: "shepherd", gender: "m", the: "der Hirtenbub" },
];

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 7;

export function rolesFor(playerCount: number): Role[] {
  return ROLES.slice(0, Math.max(MIN_PLAYERS, Math.min(MAX_PLAYERS, playerCount)));
}

export function roleById(id: string | undefined): Role | undefined {
  return ROLES.find((r) => r.id === id);
}

export interface Trait {
  id: string;
  name: string;
  /** Name for a female role, where German has one ("Träumerin"). */
  female?: string;
  sub: string;
  /** Good side, shown on the card. */
  good: string;
  /** Weak side, shown on the card. */
  bad: string;
}

export const TRAITS: Trait[] = [
  { id: "joker", name: "Spaßvogel", sub: "bringt alle zum Lachen", good: "Findet in jeder Lage etwas zum Lachen.", bad: "Macht auch dann Witze, wenn es gerade ernst ist." },
  { id: "bible", name: "Bibelkenner", female: "Bibelkennerin", sub: "kennt das Original", good: "Kennt die Geschichte genau und weiß, was als Nächstes kommt.", bad: "Verbessert alle, sogar den Engel." },
  { id: "grumbler", name: "Brummbär", female: "Brummbärin", sub: "meckert gern", good: "Ehrlich, verlässlich, packt mit an.", bad: "Meckert über Kälte, Esel und Volkszählung." },
  { id: "scaredy", name: "Angsthase", sub: "leicht zu erschrecken", good: "Bemerkt jede Gefahr als Erstes.", bad: "Erschrickt vor allem, sogar vor Engeln." },
  { id: "foodie", name: "Genießer", female: "Genießerin", sub: "denkt ans Essen", good: "Hat immer Proviant dabei und teilt gern.", bad: "Lässt sich von jedem Duft ablenken." },
  { id: "dreamer", name: "Träumer", female: "Träumerin", sub: "sieht Zeichen zuerst", good: "Sieht den Stern, hört die Engel, träumt das Richtige.", bad: "Übersieht, was direkt vor der Nase liegt." },
  { id: "organizer", name: "Organisator", female: "Organisatorin", sub: "hat die Karte", good: "Plant, packt und weiß immer den Weg.", bad: "Gerät ins Schwimmen, wenn der Plan platzt." },
  { id: "animal_lover", name: "Tierfreund", female: "Tierfreundin", sub: "spricht mit Tieren", good: "Esel, Ochs und Schafe hören aufs Wort.", bad: "Bleibt bei jedem Lamm stehen." },
  { id: "bargainer", name: "Sparfuchs", sub: "handelt gern", good: "Holt bei jedem Wirt den besten Preis heraus.", bad: "Knausert auch, wo Großzügigkeit gefragt wäre." },
  { id: "sleepyhead", name: "Schlafmütze", sub: "immer müde", good: "Bleibt in jeder Aufregung ganz ruhig.", bad: "Schläft im entscheidenden Moment fast ein." },
  { id: "chatterbox", name: "Plaudertasche", sub: "kann nichts für sich behalten", good: "Findet überall sofort Freunde.", bad: "Kann kein Geheimnis für sich behalten." },
  { id: "unlucky", name: "Pechvogel", sub: "Pech, aber gutes Herz", good: "Steht nach jedem Missgeschick fröhlich wieder auf.", bad: "Kleine Pannen sind immer mit dabei." },
  { id: "stubborn", name: "Sturkopf", sub: "stur wie der Esel", good: "Gibt niemals auf.", bad: "Lässt sich nichts sagen, nicht einmal vom Esel." },
];

export function traitById(id: string | undefined): Trait | undefined {
  return TRAITS.find((t) => t.id === id);
}

/** Cards whose name is a feminine noun in every form ("die Schlafmütze"). */
const FEMININE_NOUNS = new Set(["sleepyhead", "chatterbox"]);

/** "unser Träumer", "unsere Träumerin", "unsere Schlafmütze" */
export function ourTrait(traitId: string | undefined, roleId: string | undefined): string {
  const t = traitById(traitId);
  if (!t) return "";
  const fem = FEMININE_NOUNS.has(t.id) || (roleById(roleId)?.gender === "f" && !!t.female);
  return `${fem ? "unsere" : "unser"} ${traitName(traitId, roleId)}`;
}

/** The trait's name in the form that fits the role ("Träumerin" for Maria). */
export function traitName(traitId: string | undefined, roleId: string | undefined): string {
  const t = traitById(traitId);
  if (!t) return "";
  return roleById(roleId)?.gender === "f" && t.female ? t.female : t.name;
}

/** Cards each player draws. */
export const HAND_SIZE = 3;
