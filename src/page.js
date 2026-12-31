// What both pages share: loading the stored vectors, the example phrases, and asking before the model is downloaded.
import * as model from "./embed.js";
import { BadInput, thumbnail } from "./maker.js";
import { Picker } from "./pick.js";
import * as scan from "./scan.js";

export async function start() {
  const [picker] = await Promise.all([Picker.load(), scan.prepare()]);
  for (const i of picker.icons) i.svg = thumbnail(i);
  return picker;
}

// Buttons for phrases whose vectors are stored, so they work at once.
export function paintExamples(box, picker, pick) {
  box.replaceChildren(...picker.examples.map(pair => Object.assign(document.createElement("button"), { type: "button", textContent: T(...pair), onclick: () => pick(T(...pair)) })));
}

// The same example in the current language, or nothing for words the visitor wrote.
export const translated = (picker, phrase) => { const pair = picker.examples.find(e => e.includes(phrase)); return pair && T(...pair); };

// Resolves when the visitor agrees to the download. The panel follows the language switch.
function agreed(panel) {
  return new Promise(done => {
    panel.innerHTML = `<p><span data-l="ko" lang="ko">직접 쓴 문구를 계산하려면 AI 모델이 필요해요. 처음 한 번만 약 ${model.MEGABYTES}MB를 받고, 다음부터는 저장된 것을 써요. 문구와 링크는 어디에도 보내지 않아요.</span><span data-l="en" lang="en">Your own words need the AI model. It is a download of about ${model.MEGABYTES} MB, once, and is then kept in this browser. Your words and link are not sent anywhere.</span></p><button type="button"><span data-l="ko" lang="ko">모델 받고 계산하기</span><span data-l="en" lang="en">Download and continue</span></button>`;
    panel.hidden = false;
    panel.querySelector("button").onclick = () => { panel.hidden = true; done(); };
  });
}

let ready = false;

// The phrase as a vector. Stored examples need no model; other words load it, after asking the first time.
export async function vectorFor(picker, phrase, panel, say) {
  panel.hidden = true;
  if (picker.known.has(phrase)) return picker.known.get(phrase);
  if (!ready) {
    if (!await model.supported()) throw new BadInput("이 브라우저에서는 AI 모델을 돌릴 수 없어서(WebGPU 필요) 직접 쓴 문구는 계산하지 못해요. 예시 문구를 눌러 보거나, 컴퓨터의 최신 Chrome이나 Edge로 열어 주세요.", "This browser cannot run the AI model (it needs WebGPU), so only the example phrases work here. Try one of them, or open this page in a recent Chrome or Edge on a computer.");
    if (!await model.stored()) {
      say("모델을 받아야 계산할 수 있어요.", "The model is needed for these words.");
      await agreed(panel);
    }
    say("모델을 준비하는 중이에요…", "Getting the model ready…");
  }
  const progress = mb => say(`모델을 준비하는 중이에요… ${Math.round(mb)} / ${model.MEGABYTES}MB`, `Getting the model ready… ${Math.round(mb)} / ${model.MEGABYTES} MB`);
  let vector;
  try { vector = await model.embed(phrase, progress); } catch (e) {
    console.error(e);
    throw new BadInput("모델을 불러오지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.", "The model could not be loaded. Check your connection and try again.");
  }
  ready = true;
  picker.known.set(phrase, vector);
  return vector;
}

export function explainError(e, say) {
  if (e instanceof BadInput) return say(e.ko, e.en, true);
  console.error(e);
  say("문제가 생겨 만들지 못했어요. 페이지를 새로 고쳐 주세요.", "Something went wrong. Please reload the page.", true);
}

document.head.append(Object.assign(document.createElement("style"), { textContent: `
  .examples { display: flex; flex-wrap: wrap; gap: 6px; margin: 10px 0 0; }
  .examples button { padding: 5px 10px; border: 1.5px solid var(--line); border-radius: 8px; background: none; color: inherit; font-size: 13px; font-weight: 400; }
  .model { margin: 14px 0; padding: 14px; border: 1.5px solid var(--accent); border-radius: 10px; background: #fff; font-size: 15px; }
  .model p { margin: 0 0 10px; }
  .model button { padding: 10px 14px; border: 0; border-radius: 8px; background: var(--accent); color: #fff; font-weight: 600; }
  .model[hidden] { display: none; }` }));
