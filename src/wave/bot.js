// «Шкала»: боты тестировщика. Ведущий берёт первую шкалу и молчит, угадывающий ставит стрелку случайно.
export const botPick = (st) => ({ idx: st.offers[0] });
export const botClue = () => ({ text: '' });
export const botMove = () => ({ v: Math.round(Math.random() * 1000) / 10 });
// ход угадывающего: в solo своя стрелка и «готово»; в coop общую стрелку двигает, только если её ещё никто не трогал, иначе «согласен»
export const botGuessMoves = (st) => (st.settings.mode === 'coop' ? (st.shared?.by ? [] : [botMove()]) : [botMove()]);
