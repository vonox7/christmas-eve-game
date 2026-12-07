// Bible verses (Luther 1912, public domain) and carol lyrics (public domain).
// Only these two carols exist in the game, on purpose.

export interface Verse {
  ref: string;
  text: string;
}

export const VERSES: Record<string, Verse> = {
  annunciation: {
    ref: "Lukas 1,30–31",
    text: "Und der Engel sprach zu ihr: Fürchte dich nicht, Maria! du hast Gnade bei Gott gefunden. Siehe, du wirst schwanger werden im Leibe und einen Sohn gebären, des Namen sollst du Jesus heißen.",
  },
  journey: {
    ref: "Lukas 2,4–5",
    text: "Da machte sich auf auch Joseph aus Galiläa, aus der Stadt Nazareth, in das jüdische Land zur Stadt Davids, die da heißt Bethlehem, darum daß er von dem Hause und Geschlechte Davids war, auf daß er sich schätzen ließe mit Maria, seinem vertrauten Weibe, die war schwanger.",
  },
  inn: {
    ref: "Lukas 2,7",
    text: "Und sie gebar ihren ersten Sohn und wickelte ihn in Windeln und legte ihn in eine Krippe; denn sie hatten sonst keinen Raum in der Herberge.",
  },
  shepherds: {
    ref: "Lukas 2,10–11",
    text: "Und der Engel sprach zu ihnen: Fürchtet euch nicht! siehe, ich verkündige euch große Freude, die allem Volk widerfahren wird; denn euch ist heute der Heiland geboren, welcher ist Christus, der HERR, in der Stadt Davids.",
  },
  star: {
    ref: "Matthäus 2,9–10",
    text: "Und siehe, der Stern, den sie im Morgenland gesehen hatten, ging vor ihnen hin, bis daß er kam und stand oben über, da das Kindlein war. Da sie den Stern sahen, wurden sie hocherfreut.",
  },
  manger: {
    ref: "Matthäus 2,11",
    text: "Und gingen in das Haus und fanden das Kindlein mit Maria, seiner Mutter, und fielen nieder und beteten es an und taten ihre Schätze auf und schenkten ihm Gold, Weihrauch und Myrrhe.",
  },
  closing: {
    ref: "Lukas 2,19",
    text: "Maria aber behielt alle diese Worte und bewegte sie in ihrem Herzen.",
  },
};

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
