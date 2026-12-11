// Перерисовка экрана по событию игры (ход бота, таймер, чужой ход) не должна мешать печатать:
// поле, в котором сейчас пишут, и набранный текст чата переживают перерисовку.
const TEXT = /^(text|search|password|number|tel|email|url)$/;
const isTextField = (el) => !!el && (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && TEXT.test(el.type || 'text')));

// сейчас печатают (экранная клавиатура на телефоне открыта) - не перерисовывать по resize
export const typingNow = () => isTextField(document.activeElement);

export function keepTyping(render) {
  const ae = document.activeElement;
  const typing = isTextField(ae) && ae.id ? { id: ae.id, v: ae.value, s: ae.selectionStart, e: ae.selectionEnd } : null;
  const chat = document.getElementById('ci')?.value || '';
  render();
  if (chat) { const c = document.getElementById('ci'); if (c && !c.value) c.value = chat; }
  if (typing) {
    const el = document.getElementById(typing.id);
    if (el && el !== ae && isTextField(el)) {
      el.value = typing.v;
      el.focus({ preventScroll: true });
      try { el.setSelectionRange(typing.s, typing.e); } catch {}
    }
  }
}
