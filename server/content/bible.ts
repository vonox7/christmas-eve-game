// Bible verses: Menge-Bibel (Hermann Menge, 1939; public domain), a clear modern German
// translation. To read another translation (for example the Einheitsübersetzung from your own
// Bible), put the texts into bible.local.json next to package.json: { "inn": { "ref": "Lukas 2,7",
// "text": "…" }, … }. That file stays on the laptop. Carol lyrics are public domain.
// Only these two carols exist in the game, on purpose.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { HOME } from "../paths.ts";

export interface Verse {
  ref: string;
  text: string;
}

export const VERSES: Record<string, Verse> = {
  annunciation: {
    ref: "Lukas 1,30–31",
    text: "Da sagte der Engel zu ihr: Fürchte dich nicht, Maria, denn du hast Gnade bei Gott gefunden! Wisse wohl: du wirst guter Hoffnung werden und Mutter eines Sohnes, dem du den Namen Jesus geben sollst.",
  },
  journey: {
    ref: "Lukas 2,4–5",
    text: "So zog denn auch Joseph von Galiläa aus der Stadt Nazareth nach Judäa hinauf nach der Stadt Davids, die Bethlehem heißt, weil er aus Davids Hause und Geschlecht stammte, um sich daselbst mit Maria, seiner jungen Ehefrau, die guter Hoffnung war, einschätzen zu lassen.",
  },
  inn: {
    ref: "Lukas 2,7",
    text: "Und sie gebar ihren ersten Sohn, den sie in Windeln wickelte und in eine Krippe legte, weil es sonst keinen Platz in der Herberge für sie gab.",
  },
  shepherds: {
    ref: "Lukas 2,10–11",
    text: "Der Engel aber sagte zu ihnen: Fürchtet euch nicht! Denn wisset wohl: ich verkündige euch große Freude, die dem ganzen Volke widerfahren wird; denn euch ist heute ein Retter geboren, welcher ist Christus, der Herr, in der Stadt Davids.",
  },
  star: {
    ref: "Matthäus 2,9–10",
    text: "Und siehe da, der Stern, den sie im Osten gesehen hatten, ging vor ihnen her, bis er endlich über dem Ort stehen blieb, wo das Kindlein sich befand. Als sie den Stern erblickten, wurden sie hoch erfreut.",
  },
  manger: {
    ref: "Matthäus 2,11",
    text: "Sie traten in das Haus ein und sahen das Kindlein bei seiner Mutter Maria, warfen sich vor ihm nieder und huldigten ihm; alsdann taten sie ihre Schatzbeutel auf und brachten ihm Geschenke dar: Gold, Weihrauch und Myrrhe.",
  },
  closing: {
    ref: "Lukas 2,19",
    text: "Maria aber bewahrte alle diese Mitteilungen im Gedächtnis und bedachte sie in ihrem Herzen.",
  },
};

/** Texts from bible.local.json replace the built-in ones, verse by verse. */
const LOCAL = join(HOME, "bible.local.json");
if (existsSync(LOCAL)) {
  try {
    const own = JSON.parse(readFileSync(LOCAL, "utf8")) as Record<string, Partial<Verse>>;
    for (const [k, v] of Object.entries(own)) if (VERSES[k] && v?.text?.trim()) VERSES[k] = { ref: v.ref?.trim() || VERSES[k].ref, text: v.text.trim() };
  } catch (e) {
    console.warn(`[bible] bible.local.json ignored: ${e instanceof Error ? e.message : e}`);
  }
}

export interface Song {
  id: string;
  title: string;
  verses: string[][];
}

export const SONGS: Record<string, Song> = {
  come_little_children: {
    id: "come_little_children",
    title: "Ihr Kinderlein, kommet",
    verses: [
      ["Ihr Kinderlein, kommet, o kommet doch all!", "Zur Krippe her kommet in Bethlehems Stall", "und seht, was in dieser hochheiligen Nacht", "der Vater im Himmel für Freude uns macht."],
      ["O seht in der Krippe im nächtlichen Stall,", "seht hier bei des Lichtleins hellglänzendem Strahl", "in reinlichen Windeln das himmlische Kind,", "viel schöner und holder, als Engel es sind."],
      ["Da liegt es, ihr Kinder, auf Heu und auf Stroh;", "Maria und Josef betrachten es froh;", "die redlichen Hirten knien betend davor,", "hoch oben schwebt jubelnd der Engelein Chor."],
    ],
  },
  o_how_joyfully: {
    id: "o_how_joyfully",
    title: "O du fröhliche",
    verses: [
      ["O du fröhliche, o du selige,", "gnadenbringende Weihnachtszeit!", "Welt ging verloren, Christ ist geboren:", "Freue, freue dich, o Christenheit!"],
      ["O du fröhliche, o du selige,", "gnadenbringende Weihnachtszeit!", "Christ ist erschienen, uns zu versühnen:", "Freue, freue dich, o Christenheit!"],
      ["O du fröhliche, o du selige,", "gnadenbringende Weihnachtszeit!", "Himmlische Heere jauchzen dir Ehre:", "Freue, freue dich, o Christenheit!"],
    ],
  },
};
