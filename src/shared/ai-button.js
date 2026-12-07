// "Use with AI" button: opens a modal with a prompt the user pastes into their AI assistant.
//   mountAiButton({ container, label = 'Use with AI', getPrompt: () => string, iconOnly = false })
//   (iconOnly: a round button with just the robot, the label as its tooltip;
//    button: use this existing element as the opener instead of making one, styled by the page. AI_ICON is the robot.)
// Styled with the page's CSS tokens (--accent, --panel, --text, ...), no dependencies.
const CSS = `
.aib-btn{font:inherit;display:inline-flex;align-items:center;gap:8px;cursor:pointer;border:1px solid var(--accent,#d9692b);
  background:var(--panel,#fff);color:var(--accent,#d9692b);font-weight:650;padding:10px 16px;border-radius:8px;box-shadow:var(--shadow,none)}
.aib-btn:hover{background:var(--accent,#d9692b);color:var(--accent-ink,#fff)}
.aib-icon{padding:0;width:46px;height:46px;border-radius:50%;justify-content:center}
.aib-icon svg{width:24px;height:24px}
.aib-btn:focus-visible,.aib-copy:focus-visible,.aib-x:focus-visible{outline:2px solid var(--accent,#d9692b);outline-offset:2px}
.aib-back{position:fixed;inset:0;z-index:1000;background:rgba(0,0,0,.5);display:flex;align-items:center;justify-content:center;padding:16px}
.aib-modal{background:var(--panel,#fff);color:var(--text,#222);border:1px solid var(--line,#ddd);border-radius:12px;box-shadow:0 12px 40px rgba(0,0,0,.35);
  width:min(680px,100%);max-height:calc(100vh - 32px);max-height:calc(100dvh - 32px);display:flex;flex-direction:column;gap:12px;padding:20px;font:15px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
.aib-head{display:flex;align-items:center;justify-content:space-between;gap:12px}
.aib-head h2{margin:0;font-size:18px;font-weight:700}
.aib-x{font:inherit;font-size:22px;line-height:1;width:34px;height:34px;border-radius:8px;border:1px solid var(--line,#ddd);background:var(--panel-2,#f5f5f5);color:var(--text,#222);cursor:pointer}
.aib-modal p{margin:0}
.aib-text{flex:1;min-height:140px;width:100%;resize:none;overflow:auto;font:12px/1.45 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;
  background:var(--panel-2,#f5f5f5);color:var(--text,#222);border:1px solid var(--line,#ddd);border-radius:8px;padding:10px}
.aib-foot{display:flex;align-items:center;gap:14px;flex-wrap:wrap}
.aib-copy{font:inherit;font-size:16px;cursor:pointer;border:none;background:var(--accent,#d9692b);color:var(--accent-ink,#fff);font-weight:700;padding:12px 28px;border-radius:10px;flex:1 1 180px}
.aib-copy:hover{filter:brightness(1.07)}
.aib-link{color:var(--accent,#d9692b);font-size:13px}
.aib-msg{color:var(--muted,#777);font-size:13px;flex-basis:100%;margin:0}
`;
export const AI_ICON = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<rect x="4" y="9" width="14" height="10" rx="2.5"/><path d="M11 9V6"/><circle cx="11" cy="5" r="1"/><circle cx="8.5" cy="14" r=".6" fill="currentColor"/><circle cx="13.5" cy="14" r=".6" fill="currentColor"/>' +
  '<path d="M20 2.5v4M18 4.5h4" /></svg>';

let styled = false;
function addStyle() {
  if (styled) return;
  styled = true;
  const s = document.createElement('style');
  s.textContent = CSS;
  document.head.append(s);
}

async function copyText(text, ta) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* fall through */ }
  try {
    ta.removeAttribute('readonly');
    ta.focus(); ta.select();
    const ok = document.execCommand('copy');
    ta.setAttribute('readonly', '');
    return ok;
  } catch { return false; }
}

export function mountAiButton({ container, label = 'Use with AI', getPrompt, iconOnly = false, button = null }) {
  addStyle();
  const btn = button || document.createElement('button');
  if (!button) {
    btn.type = 'button';
    btn.className = 'aib-btn';
    btn.setAttribute('aria-haspopup', 'dialog');
    if (iconOnly) {
      btn.classList.add('aib-icon');
      btn.innerHTML = AI_ICON;
      btn.setAttribute('aria-label', label);
      btn.title = label;
    } else {
      btn.innerHTML = AI_ICON + '<span></span>';
      btn.lastChild.textContent = label;
    }
    container.append(btn);
  }

  let back = null, onKey = null, opener = null;
  const close = () => {
    if (!back) return;
    back.remove(); back = null;
    document.removeEventListener('keydown', onKey, true);
    if (opener && opener.focus) opener.focus();
  };
  const open = () => {
    if (back) return;
    opener = document.activeElement;
    const prompt = String(getPrompt());
    back = document.createElement('div');
    back.className = 'aib-back';
    back.innerHTML =
      '<div class="aib-modal" role="dialog" aria-modal="true" aria-labelledby="aib-title">' +
      '<div class="aib-head"><h2 id="aib-title"></h2><button type="button" class="aib-x" aria-label="Close">&times;</button></div>' +
      '<p>Copy this and paste it into your AI assistant. It tells the AI how to design and share a model with this site.</p>' +
      '<textarea class="aib-text" readonly spellcheck="false" aria-label="Instructions for your AI assistant"></textarea>' +
      '<div class="aib-foot"><button type="button" class="aib-copy">Copy</button><a class="aib-link" target="_blank" rel="noopener">Open as text</a><p class="aib-msg" role="status" hidden></p></div>' +
      '</div>';
    const $ = (sel) => back.querySelector(sel);
    $('#aib-title').textContent = label;
    const ta = $('.aib-text'), copy = $('.aib-copy'), msg = $('.aib-msg'), link = $('.aib-link');
    ta.value = prompt;
    link.addEventListener('click', (e) => {
      e.preventDefault();
      const url = URL.createObjectURL(new Blob([prompt], { type: 'text/plain;charset=utf-8' }));
      window.open(url, '_blank', 'noopener');
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    });
    link.href = '#';
    copy.addEventListener('click', async () => {
      const ok = await copyText(prompt, ta);
      if (ok) {
        copy.textContent = 'Copied ✓';
        msg.hidden = true;
        setTimeout(() => { if (back) copy.textContent = 'Copy'; }, 2500);
      } else {
        ta.focus(); ta.select();
        msg.hidden = false;
        msg.textContent = 'Could not copy automatically. The text is selected: press Ctrl+C (Cmd+C on Mac).';
      }
    });
    $('.aib-x').addEventListener('click', close);
    back.addEventListener('mousedown', (e) => { if (e.target === back) close(); });
    onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); return; }
      if (e.key !== 'Tab') return;
      const f = [...back.querySelectorAll('button,a[href],textarea')];
      const i = f.indexOf(document.activeElement);
      if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && (i === f.length - 1 || i < 0)) { e.preventDefault(); f[0].focus(); }
    };
    document.addEventListener('keydown', onKey, true);
    document.body.append(back);
    copy.focus();
  };
  btn.addEventListener('click', open);
  return { button: btn, open, close };
}
