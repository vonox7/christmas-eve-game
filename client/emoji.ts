// Every emoji on the page becomes the same Apple picture (public/emoji/, made by scripts/emoji.ts),
// so a Samsung phone shows the same Brot as the iPhone and the TV.
import { EMOJI_KEYS } from "./emoji-list.ts";

const RE = /\p{Extended_Pictographic}(?:️|‍\p{Extended_Pictographic}️?|[\u{1F3FB}-\u{1F3FF}])*/gu;
const keyOf = (s: string) => [...s].map((c) => c.codePointAt(0)!.toString(16)).filter((h) => h !== "fe0f").join("-");
const SKIP = new Set(["SCRIPT", "STYLE", "TEXTAREA", "INPUT", "TITLE", "OPTION"]);

function swap(text: Text) {
  const s = text.data;
  RE.lastIndex = 0;
  if (!RE.test(s)) return;
  const parent = text.parentElement;
  if (!parent || SKIP.has(parent.tagName) || parent.closest("svg")) return;
  const frag = document.createDocumentFragment();
  let last = 0, changed = false;
  for (const m of s.matchAll(RE)) {
    const key = keyOf(m[0]);
    if (!EMOJI_KEYS.has(key)) continue;
    if (m.index! > last) frag.append(s.slice(last, m.index));
    const img = document.createElement("img");
    img.className = "emo";
    img.src = `/emoji/${key}.png`;
    img.alt = m[0];
    img.draggable = false;
    frag.append(img);
    last = m.index! + m[0].length;
    changed = true;
  }
  if (!changed) return;
  if (last < s.length) frag.append(s.slice(last));
  text.replaceWith(frag);
}

function walk(root: Node) {
  if (root.nodeType === Node.TEXT_NODE) return swap(root as Text);
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const found: Text[] = [];
  for (let n = w.nextNode(); n; n = w.nextNode()) found.push(n as Text);
  found.forEach(swap);
}

/** Keeps swapping emoji for pictures in everything the page draws from now on. */
export function appleEmoji() {
  const style = document.createElement("style");
  style.textContent = "img.emo { height: 1.15em; width: auto; vertical-align: -0.2em; display: inline-block; }";
  document.head.append(style);
  walk(document.body);
  new MutationObserver((list) => {
    for (const m of list) {
      if (m.type === "characterData") walk(m.target);
      else m.addedNodes.forEach(walk);
    }
  }).observe(document.body, { childList: true, subtree: true, characterData: true });
}
