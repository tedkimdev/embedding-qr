// The three ways of choosing icons, and the score table both pages show for them.
// A row says where the icon stood before the feedback or the subtraction, if that place was different.
const METHODS = {
  text: { name: ["글로 찾기", "By description"], how: ["문구를 그림의 설명 글과 비교해요", "Compares your words with each drawing's description"], uses: ["text"] },
  picture: { name: ["그림으로 찾기", "By picture"], how: ["문구를 그림의 모양과 바로 비교해요", "Compares your words with the drawing itself"], uses: ["picture"] },
  both: { name: ["둘 다 쓰기", "Both"], how: ["글 점수 75%와 그림 점수 25%를 섞어요", "Mixes 75% description score and 25% picture score"], uses: ["text", "picture"] },
};

function scoreTable(method, icons) {
  const table = document.createElement("table");
  table.className = "scores";
  const heads = { text: T("글 점수", "Description"), picture: T("그림 점수", "Picture") };
  const used = k => METHODS[method].uses.includes(k) ? ' class="used"' : "";
  table.innerHTML = `<thead><tr><th scope="col" colspan="2">${T("고른 그림", "Drawing")}</th>${Object.keys(heads).map(k => `<th scope="col"${used(k)}>${heads[k]}</th>`).join("")}</tr></thead><tbody></tbody>`;
  for (const i of icons) {
    const row = table.tBodies[0].insertRow();
    row.innerHTML = `<td>${i.svg}</td><th scope="row"></th>${Object.keys(heads).map(k => `<td${used(k)}>${i[k].toFixed(3)}</td>`).join("")}`;
    row.children[1].textContent = T(i.name, i.name_en);
    if (i.before !== i.place) row.children[1].append(Object.assign(document.createElement("small"), { textContent: T(`${i.steered ? "피드백" : "제거"} 전 ${i.before}위`, `was no. ${i.before}`) }));
  }
  return table;
}

function overlap(ways) {
  const ids = ways.text.map(i => i.id), same = ways.picture.filter(i => ids.includes(i.id)).length;
  return T(`글로 고른 ${ids.length}개와 그림으로 고른 ${ways.picture.length}개 중 겹치는 것은 ${same}개예요.`, `${same} of the ${ids.length} drawings are chosen by both description and picture.`);
}

document.head.append(Object.assign(document.createElement("style"), { textContent: `
  .ways { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; }
  .scores { width: 100%; border-collapse: collapse; font-size: 14px; line-height: 1.3; font-variant-numeric: tabular-nums; }
  .scores th, .scores td { padding: 3px 4px; text-align: right; font-weight: 400; color: #6a6660; }
  .scores thead th { font-size: 12px; vertical-align: bottom; border-bottom: 1px solid #d9d4ca; }
  .scores th:first-child, .scores tbody th { text-align: left; }
  .scores tbody th { color: #1b1b1b; }
  .scores small { display: block; font-size: 11px; color: #6a6660; }
  .scores .used { color: #b4491f; font-weight: 600; }
  .scores td:first-child { width: 30px; } .scores svg { display: block; width: 26px; height: 26px; }
  @media (max-width: 760px) { .ways { grid-template-columns: minmax(0, 1fr); } }` }));
