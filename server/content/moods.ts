// How a line is spoken, on top of the speaker's own voice. Claude writes moods for the lines it
// writes; these are the moods of the fixed lines. Shared by server and TV so the voice rendered
// ahead is exactly the one the TV asks for. Moods are instructions for the voice, never shown.
export const MOODS = {
  welcome: "warm and a little excited, like a host greeting guests",
  introduction: "playful and affectionate, like introducing guests",
  title: "solemnly announcing, slow, with a short pause after",
  verse: "reverent and calm, slow, with small pauses",
  blessing: "tender and solemn, slow and warm",
  misheard: "completely convinced, does not notice he misheard",
  kept: "amused, with a shrug",
  repaired: "relieved and a little sheepish",
  end: "moved and warm",
  bibleInterjection: "proud to know better",
  bibleReply: "surprised and appreciative",
  result: "cheerful, like revealing an answer",
} as const;
