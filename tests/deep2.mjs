import { newGame, play, viewFor, playSab, autoPass } from '../src/game.js';
import { validPlacements, key } from '../public/shared/rules.js';
const st = { mode:'deep', players:['A','B','C'].map((n,i)=>({id:'p'+i,token:'t'+i,name:n})), log:[], chat:[] };
newGame(st);
const cur=()=>st.players[st.turn]; const give=(p,t)=>{const c={id:st.nextId++,t}; p.hand.push(c); return c;};
const ok=(e,l)=>console.log((e?'FAIL ':'ok   ')+l+(e?': '+e:''));
const sab=st.players.find(q=>q.role==='sab');
sab.sab=[{id:999,t:'S_TRAP'}];
ok(!playSab(st,st.players.indexOf(sab),{cardId:999,x:1,y:0},{})?'should fail':null,'trap near start rejected');
const ex={}; ok(playSab(st,st.players.indexOf(sab),{cardId:999,x:3,y:0},ex),'trap at 3,0 '+ex.private);
console.log('   owner sees', JSON.stringify(viewFor(st,sab.token,new Set()).traps), 'other sees', viewFor(st,st.players.find(q=>q!==sab).token,new Set()).traps.length);
// build to 1,0 then 2,0 triggers
for (const x of [1,2]) { const p=cur(); p.broken={pick:false,lamp:false,cart:false}; const c=give(p,'IH'); ok(play(st,st.turn,{type:'play',action:'path',cardId:c.id,x,y:0,rot:0}),'IH at '+x+' cart broken='+p.broken.cart); }
// crumble + shore
let p=cur(); p.broken={pick:false,lamp:false,cart:false}; let c=give(p,'CRUMBLE'); const v=validPlacements(st.board,'CRUMBLE','deep')[0];
ok(play(st,st.turn,{type:'play',action:'path',cardId:c.id,...v}),'crumble');
p=cur(); c=give(p,'F_CART'); ok(play(st,st.turn,{type:'play',action:'shore',cardId:c.id,x:v.x,y:v.y}),'shore');
for(let i=0;i<5;i++) autoPass(st); console.log('   collapsed after shore:', !!st.board[key(v.x,v.y)].collapsed);
// portal
p=cur(); p.broken={pick:false,lamp:false,cart:false}; c=give(p,'PORTAL'); const pv=validPlacements(st.board,'PORTAL','deep')[0];
ok(play(st,st.turn,{type:'play',action:'path',cardId:c.id,...pv}),'portal exit '+JSON.stringify(st.history.at(-1).exit));
const vo=viewFor(st,st.players[0].token,new Set());
console.log('   view: history',vo.history.length,'log',vo.log.map(l=>l.text).join(' | ').slice(0,200),'cards',vo.players.map(q=>q.cards).join(),'by',Object.values(vo.board).some(b=>b.by));
