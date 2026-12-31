// Language switch shared by both pages. Text blocks hold a Korean and an English span; CSS hides one.
let lang = 'ko';
try { if (localStorage.getItem('lang') === 'en') lang = 'en'; } catch {}
document.documentElement.lang = lang;
const T = (ko, en) => lang === 'en' ? en : ko;

function applyLang() {
  document.documentElement.lang = lang;
  for (const e of document.querySelectorAll('[data-attr]'))
    for (const name of e.dataset.attr.split(' ')) e.setAttribute(name, e.getAttribute(`data-${name}-${lang}`));
  document.title = document.querySelector('title').getAttribute(`data-${lang}`);
  for (const b of document.querySelectorAll('.lang button')) b.setAttribute('aria-pressed', b.dataset.lang === lang);
}
document.addEventListener('DOMContentLoaded', () => {
  document.head.append(Object.assign(document.createElement('style'), { textContent: `
    html[lang=ko] [data-l=en], html[lang=en] [data-l=ko] { display: none; }
    .lang { display: flex; gap: 6px; justify-content: flex-end; }
    .lang button { padding: 4px 12px; font-size: .875rem; }
    .lang button[aria-pressed=true] { border-color: var(--accent); color: var(--accent); font-weight: 600; }` }));
  const box = Object.assign(document.createElement('div'), { className: 'lang' });
  box.setAttribute('role', 'group'); box.setAttribute('aria-label', 'Language');
  for (const [key, name] of [['en', 'EN'], ['ko', '한국어']]) {
    const b = Object.assign(document.createElement('button'), { type: 'button', textContent: name });
    b.dataset.lang = key;
    b.onclick = () => { lang = key; try { localStorage.setItem('lang', key); } catch {} applyLang(); document.dispatchEvent(new Event('langchange')); };
    box.append(b);
  }
  document.querySelector('main').prepend(box);
  applyLang();
});
