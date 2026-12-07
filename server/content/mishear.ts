// Offline mishearing: Gabriel's bad reception without Claude.
// Replaces one word with a similar-sounding, harmless, funny word.

const PAIRS: [string, string][] = [
  ["zimmer", "Zimmermann"], ["stern", "Stirn"], ["esel", "Wiesel"], ["krippe", "Klippe"],
  ["engel", "Bengel"], ["weg", "Weck"], ["herberge", "Herr Berger"], ["schafe", "Schlafe"],
  ["schaf", "Schlaf"], ["gold", "Golf"], ["myrrhe", "Möhre"], ["weihrauch", "Weißkraut"],
  ["licht", "Gedicht"], ["kind", "Rind"], ["platz", "Spatz"], ["bitte", "Butter"],
  ["bett", "Brett"], ["brot", "Boot"], ["haus", "Maus"], ["tür", "Tier"], ["könig", "Honig"],
  ["stall", "Ball"], ["wirt", "Wurst"], ["geld", "Zelt"], ["bethlehem", "Bettlaken"],
  ["nacht", "Macht"], ["himmel", "Schimmel"], ["hirten", "Birnen"], ["hirte", "Birne"],
  ["freude", "Feuer"], ["friede", "Fliege"], ["frieden", "Fliegen"], ["danke", "Tanke"],
  ["heu", "Heulen"], ["decke", "Schnecke"], ["laterne", "Kaserne"], ["honig", "Hornisse"],
  ["sohn", "Mohn"], ["nachricht", "Nachtisch"], ["reise", "Meise"], ["karotte", "Kakerlake"],
  ["wunder", "Plunder"], ["segen", "Regen"], ["glück", "Glucke"], ["liebe", "Rübe"],
  ["mann", "Kahn"], ["frau", "Pfau"], ["baby", "Bagger"], ["wiege", "Ziege"], ["gesundheit", "Gesangsverein"],
  ["essen", "Hessen"], ["wasser", "Wasserkocher"], ["schnell", "Schnitzel"], ["gerne", "Birne"],
  ["ja", "Jacke"], ["nein", "Wein"], ["gut", "Hut"], ["warm", "Wurm"], ["kalt", "Wald"],
];

const FALLBACK_TAILS = [" mit Senf", " auf Rollschuhen", " im Pyjama", ", aber rückwärts", " mit Sahne"];

export interface Misheard {
  heard: string;
  /** Which word was changed, for the TV highlight. */
  from?: string;
  to?: string;
}

/** Deterministic for a given rng. */
export function offlineMishear(said: string, rand: () => number): Misheard {
  const text = said.trim();
  if (!text) return { heard: "Rauschen … Knistern … Halleluja?" };
  const words = text.split(/(\s+)/);
  const candidates: number[] = [];
  words.forEach((w, i) => {
    const key = w.toLowerCase().replace(/[^a-zäöüß]/g, "");
    if (PAIRS.some(([a]) => a === key)) candidates.push(i);
  });
  if (candidates.length) {
    const i = candidates[Math.floor(rand() * candidates.length)];
    const w = words[i];
    const key = w.toLowerCase().replace(/[^a-zäöüß]/g, "");
    const to = PAIRS.find(([a]) => a === key)![1];
    const lead = w.match(/^[^A-Za-zÄÖÜäöüß]*/)?.[0] ?? "";
    const trail = w.match(/[^A-Za-zÄÖÜäöüß]*$/)?.[0] ?? "";
    words[i] = lead + to + trail;
    return { heard: words.join(""), from: w.replace(/[^A-Za-zÄÖÜäöüß]/g, ""), to };
  }
  const tail = FALLBACK_TAILS[Math.floor(rand() * FALLBACK_TAILS.length)];
  const stripped = text.replace(/[.!?…]+$/, "");
  const punct = text.slice(stripped.length) || ".";
  return { heard: stripped + tail + punct, to: tail.trim() };
}
