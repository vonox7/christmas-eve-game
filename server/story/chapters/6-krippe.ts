// Chapter 6: at the manger. Who comes depends on the whole evening (Jakob, the ox, the donkey);
// everyone gives something, Gabriel blesses everyone, and Herod is avoided if he got suspicious.
// Uses: cozy, boy_friend, ox_friend, donkey_friend, herod_knows, herod_suspicious.
import { C, G, JAKOB, N } from "../lines.ts";
import type { StoryNode } from "../types.ts";

export const chapter6: StoryNode[] = [
  { id: "c6.title", kind: "title", chapter: 6, title: "An der Krippe", subtitle: "Alle kommen zusammen", next: "c6.room" },
  { id: "c6.room", kind: "branch", cases: [{ if: { flag: "cozy" }, next: "c6.cozy" }], else: "c6.plain" },
  { id: "c6.cozy", kind: "say", next: "c6.boy_check", effects: [{ log: "Im warmen Stall kamen alle zusammen, und in der Krippe schlief das Kind." }], lines: [
    N("Im Stall ist es warm und hell. Alle, die heute unterwegs waren, sind hier versammelt: Maria und Josef, die Hirten, die Sterndeuter. Und in der Krippe schläft das Kind."),
  ] },
  { id: "c6.plain", kind: "say", next: "c6.boy_check", effects: [{ log: "Im engen Stall kamen alle zusammen, und in der Krippe schlief das Kind." }], lines: [
    N("Im Stall ist es eng und ein bisserl zugig. Aber alle sind da: Maria und Josef, die Hirten, die Sterndeuter. Und in der Krippe schläft das Kind."),
  ] },
  { id: "c6.boy_check", kind: "branch", cases: [{ if: { flag: "boy_friend" }, next: "c6.boy" }], else: "c6.ox_check" },
  { id: "c6.boy", kind: "say", next: "c6.ox_check", effects: [{ log: "Der kleine Jakob brachte ein Lamm zur Krippe." }], lines: [
    N("Da steckt der kleine Jakob den Kopf zur Tür herein. Unterm Arm trägt er ein Lamm."),
    C(JAKOB, "Das ist für das Kind. Weil ihr so gut zu mir wart."),
  ] },
  { id: "c6.ox_check", kind: "branch", cases: [{ if: { flag: "ox_friend" }, next: "c6.ox" }], else: "c6.donkey_check" },
  { id: "c6.ox", kind: "say", next: "c6.donkey_check", effects: [{ log: "Der Ochs wärmte das Kind mit seinem Atem." }], lines: [
    N("Der Ochs legt sich ganz nah an die Krippe und wärmt das Kind mit seinem Atem."),
  ] },
  { id: "c6.donkey_check", kind: "branch", cases: [{ if: { flag: "donkey_friend" }, next: "c6.donkey" }], else: "c6.song" },
  { id: "c6.donkey", kind: "say", next: "c6.song", effects: [{ log: "Der Esel hielt Wache neben der Krippe." }], lines: [
    N("Und der Esel? Der stellt sich gleich daneben und passt auf, dass der Ochs nicht zu nah kommt. Ein bisserl eifersüchtig ist er nämlich auch."),
  ] },
  { id: "c6.song", kind: "song", song: "come_little_children", next: "c6.verse_gifts" },
  { id: "c6.verse_gifts", kind: "verse", verse: "manger", next: "c6.gifts_intro" },
  { id: "c6.gifts_intro", kind: "say", next: "c6.gifts", lines: [
    G("Jetzt darf jeder von euch dem Kind etwas schenken. Schaut in eure Taschen: Was ist euch geblieben?"),
  ] },
  { id: "c6.gifts", kind: "gifts", next: "c6.blessing_intro" },
  { id: "c6.blessing_intro", kind: "say", next: "c6.blessings", lines: [
    G("Und jetzt möchte ich, Gabriel, jedem von euch etwas mitgeben."),
  ] },
  { id: "c6.blessings", kind: "blessings", next: "c6.warning" },
  { id: "c6.warning", kind: "branch", cases: [{ if: { any: [{ flag: "herod_knows" }, { flag: "herod_suspicious" }] }, next: "c6.dream" }], else: "c6.song2" },
  { id: "c6.dream", kind: "say", next: "c6.song2", effects: [{ log: "Im Traum gewarnt, zogen die Sterndeuter auf einem anderen Weg heim." }], lines: [
    G("Eines noch: Herodes meint es nicht gut. Zieht morgen auf einem anderen Weg heim, nicht über Jerusalem."),
    N("Und so geschieht es. Herodes wartet umsonst."),
  ] },
  { id: "c6.song2", kind: "song", song: "o_how_joyfully", next: "c6.closing" },
  { id: "c6.closing", kind: "say", next: "c6.verse", lines: [
    G("Das war unsere Reise nach Bethlehem. Danke, dass ihr mitgespielt habt. Frohe Weihnachten!"),
  ] },
  { id: "c6.verse", kind: "verse", verse: "closing", next: "end" },
  { id: "end", kind: "end" },
];
