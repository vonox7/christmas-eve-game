// The keepsake page: the evening's story, printable, opened at /story and saved to stories/.
export interface StoryData {
  title: string;
  story: string;
  players: { name: string; role?: string; trait?: string }[];
  blessings: Record<string, string>;
  mishears: string[];
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export function storyPage(d: StoryData): string {
  const date = new Date().toLocaleDateString("de-AT", { day: "numeric", month: "long", year: "numeric" });
  const paragraphs = d.story.split(/\n\s*\n/).map((p) => `<p>${esc(p.trim())}</p>`).join("\n");
  const cast = d.players.map((p) => `<li><b>${esc(p.name)}</b> als ${esc(p.role ?? "Gast")}${p.trait ? ` · ${esc(p.trait)}` : ""}</li>`).join("");
  const blessings = Object.values(d.blessings).map((b) => `<li>${esc(b)}</li>`).join("");
  const gags = d.mishears.length ? `<h2>Gabriels Verhörer</h2><ul class="gags">${d.mishears.map((m) => `<li>„${esc(m)}“</li>`).join("")}</ul>` : "";
  return `<!doctype html><html lang="de-AT"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(d.title)}</title>
<style>
  body{margin:0;background:#f4ead8;color:#2b2118;font:19px/1.65 Georgia,"Times New Roman",serif}
  main{max-width:680px;margin:0 auto;padding:56px 28px 80px}
  .kicker{letter-spacing:.2em;text-transform:uppercase;font:600 12px system-ui,sans-serif;color:#9a5b2a}
  h1{font-size:40px;line-height:1.15;margin:.3em 0 .2em}
  h2{font:600 14px system-ui,sans-serif;letter-spacing:.14em;text-transform:uppercase;color:#9a5b2a;margin-top:48px}
  .date{color:#7a6a58;margin-bottom:36px}
  p:first-of-type::first-letter{float:left;font-size:64px;line-height:.9;margin:6px 10px 0 0;color:#9a5b2a}
  ul{padding-left:1.1em} li{margin:.35em 0}
  .gags li{font-style:italic}
  .star{display:block;margin:48px auto 0;width:40px;fill:#c98a2b}
  @media print{body{background:#fff}main{padding:0}}
</style></head><body><main>
<div class="kicker">Heiligabend · ${esc(date)}</div>
<h1>${esc(d.title)}</h1>
<div class="date">Die Reise nach Bethlehem, wie wir sie gespielt haben</div>
${paragraphs}
<h2>Wer dabei war</h2><ul>${cast}</ul>
<h2>Segenswünsche</h2><ul>${blessings}</ul>
${gags}
<svg class="star" viewBox="0 0 24 24"><path d="M12 1l2.6 7.4H22l-6 4.6 2.3 7.5L12 16l-6.3 4.5L8 13 2 8.4h7.4z"/></svg>
</main></body></html>`;
}
