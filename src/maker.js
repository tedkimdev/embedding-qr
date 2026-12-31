// From a link and ranked icons to a finished code that has been read back.
import * as drawing from "./drawing.js";
import * as qr from "./qr.js";
import * as scan from "./scan.js";

export const SHOWN = 18, USED = 8;
const ATTEMPTS = 4;

// A problem the visitor can fix, in both languages.
export class BadInput extends Error {
  constructor(ko, en) { super(en); this.ko = ko; this.en = en; }
}
export const tooLong = () => new BadInput("링크가 길어서 그림 자리가 없어요. 짧은 링크로 바꿔 주세요.", "The link is too long to leave room for drawings. Please use a shorter link.");

export function cleanLink(text) {
  text = text.trim();
  if (!text) throw new BadInput("링크를 넣어 주세요.", "Please enter a link.");
  let url;
  try { url = new URL(text.includes("://") ? text : "https://" + text); } catch { throw new BadInput("링크 주소를 확인해 주세요.", "Please check the link."); }
  if (!["http:", "https:"].includes(url.protocol) || url.username || !url.hostname.includes(".")) throw new BadInput("https://로 시작하는 링크를 넣어 주세요.", "Please enter a link that starts with https://.");
  return url.href;
}

export function thumbnail(icon) {
  return drawing.toSvg(drawing.place(icon.drawing, 0, 0, 9, 0, false, { ink: "#111111", pale: "#ffffff" }, qr.STROKE), [-5.4, -5.4, 10.8], "none");
}

// Draw a few layouts and keep the first that passes every simulated camera, or the best one with what failed.
export async function make(link, icons, seed) {
  let best = null;
  for (let attempt = 0; attempt < ATTEMPTS && best?.failed.length !== 0; attempt++) {
    // Let the page repaint between layouts.
    await new Promise(done => setTimeout(done));
    let made;
    try { made = qr.compose(link, icons.map(i => i.drawing), seed * ATTEMPTS + attempt); } catch (e) { throw e instanceof qr.LinkTooLong ? tooLong() : e; }
    const failed = await scan.failures(qr.image(made.shapes), link);
    if (!best || failed.length < best.failed.length) best = { ...made, failed };
  }
  return { svg: qr.svg(best.shapes), count: best.count, failed: best.failed, checks: Object.keys(scan.CONDITIONS).length };
}
