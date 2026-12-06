import WebSocket from 'ws';
const PORT=process.env.PORT||8790; const B=`http://127.0.0.1:${PORT}`; const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const r=await (await fetch(B+'/api/rooms',{method:'POST',body:JSON.stringify({name:'T',isPublic:false})})).json();
const ws=new WebSocket(`ws://127.0.0.1:${PORT}/api/rooms/${r.code}/ws`); let st=null; const errs=[];
ws.on('message',d=>{const s=String(d); if(s==='pong')return; const m=JSON.parse(s); if(m.type==='state')st=m; if(m.type==='error')errs.push(m.text);});
await new Promise(r=>ws.on('open',r)); const send=o=>ws.send(JSON.stringify(o));
send({type:'join',token:'host1',name:'Артём'}); await sleep(300);
send({type:'settings',testMode:true,mode:'deep'}); send({type:'addBot'}); send({type:'addBot'}); send({type:'addBot',name:'Вася'}); await sleep(300);
send({type:'botName',id:st.players[1].id,name:'Боря'}); await sleep(200);
console.log('players', st.players.map(p=>p.name+(p.virtual?'(v,'+p.ctrl+')':'')).join(', '), 'mode', st.settings);
send({type:'start'}); await sleep(400);
console.log('phase', st.phase, 'puppets', Object.keys(st.puppets||{}).length, 'puppet hand', st.puppets?.[st.players[1].id]?.hand.length);
// host acts as current virtual if it's theirs
for (let i=0;i<3;i++){ const cur=st.players.find(p=>p.id===st.turn);
  if(cur.virtual){ const h=st.puppets[cur.id].hand; send({type:'discard',cardId:h[0].id,as:cur.id}); }
  else send({type:'discard',cardId:st.hand[0].id});
  await sleep(250); }
console.log('history after manual', st.history.length, 'errs', errs);
send({type:'botCtrl',id:'all',ctrl:'bot'}); await sleep(200);
console.log('ctrl', st.players.filter(p=>p.virtual).map(p=>p.ctrl).join());
// host plays own turns by passing; bots auto
let t0=Date.now();
while(st.phase==='playing' && Date.now()-t0<150000){ if(st.turn===st.meId) send({type:'discard',cardId:st.hand[0].id}); await sleep(300); }
console.log('end', st.phase, st.result?.winner, 'moves', st.history.length, 'errs', errs.slice(0,3));
send({type:'botCtrl',id:st.players[1].id,ctrl:'host'}); await sleep(200); console.log('switched', st.players[1].ctrl);
process.exit(0);
