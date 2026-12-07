// Short helpers to write story lines.
import type { Gendered, Line } from "./types.ts";

/** The narrator. */
export const N = (text: Gendered, mood?: string): Line => ({ who: "Erzähler", voice: "narrator", text, mood });
/** Gabriel, the game master. */
export const G = (text: Gendered, mood?: string): Line => ({ who: "Gabriel", voice: "gabriel", text, mood });
/** A character of the story (innkeepers, Herod, the donkey …). */
export const C = (who: string, text: Gendered, mood?: string): Line => ({ who, voice: "character", text, mood });

export const EZECHIEL = "Wirt Ezechiel";
export const RAHEL = "Wirtin Rahel";
export const JAKOB = "Der kleine Jakob";
export const HEROD = "König Herodes";
export const DONKEY = "Der Esel";
export const FERRYMAN = "Der Fährmann";
