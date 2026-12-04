/* Cards coloured by a field, and the values that print as badges. color-test.json. */
const { spawn } = require("child_process");
const fs = require("fs");
const { chromeBin, profileDir } = require("./lib.js");
const PORT = process.argv[2], CDP = 9357;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const chrome = spawn(chromeBin(),
  ["--headless","--disable-gpu",`--remote-debugging-port=${CDP}`,"--window-size=1400,1000",
   "--user-data-dir=" + profileDir("color"),
   `http://127.0.0.1:${PORT}/json-browser.html?file=color-test.json`],{stdio:"ignore"});
let pass=0, fail=0;
const ok=(c,m)=>{ if(c) pass++; else { fail++; console.log("  FAIL "+m); } };
(async()=>{
  let tg=null;
  for(let i=0;i<100&&!tg;i++){ await sleep(200);
    try{ tg=(await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json())
            .find(x=>x.type==="page"&&x.url.includes("json-browser")); }catch(e){} }
  const ws=new WebSocket(tg.webSocketDebuggerUrl);
  await new Promise(r=>ws.addEventListener("open",r));
  let id=0; const pend=new Map(); const errors=[];
  ws.addEventListener("message",e=>{const m=JSON.parse(e.data);
    if(m.method==="Runtime.exceptionThrown")
      errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    if(m.id&&pend.has(m.id)){pend.get(m.id)(m);pend.delete(m.id);}});
  const send=(mth,p)=>new Promise(r=>{const i=++id;pend.set(i,r);ws.send(JSON.stringify({id:i,method:mth,params:p}));});
  const ev=async e=>(await send("Runtime.evaluate",{expression:e,returnByValue:true})).result.result.value;
  const evj=async e=>JSON.parse(await ev(`JSON.stringify(${e})`));
  await send("Runtime.enable",{}); await send("Page.enable",{});
  const loaded = async () => { for(let i=0;i<60;i++){ if(await ev(`document.querySelectorAll('#cards .card').length`)) break; await sleep(200); } };
  await loaded();
  const same = (a,b) => JSON.stringify(a)===JSON.stringify(b);
  const shot = async name => { if(!process.env.SHOT) return;
    const r=await send("Page.captureScreenshot",{format:"png"});
    fs.writeFileSync(process.env.SHOT+"/"+name+".png", Buffer.from(r.result.data,"base64")); };
  /* what each card on the page wears: its title, and the colour it resolves to */
  const cards = () => evj(`[...document.querySelectorAll('#cards .card')].map(c=>[
      c.querySelector('h3').textContent.trim(), c.classList.contains('tint') ? c.style.getPropertyValue('--tint') : null])`);
  const pick = async v => { await ev(`(()=>{ const s=document.querySelector('#colorField'); s.value=${JSON.stringify(v)};
      s.dispatchEvent(new Event('change',{bubbles:true})); })()`); await sleep(200); };
  /* open a value's palette, then click the swatch — "" is the struck-through "none" */
  const openPal = async v => { await ev(`[...document.querySelectorAll('#colorVals .crow')].find(x=>x.dataset.cval===${JSON.stringify(v)}).click()`); await sleep(150); };
  const paint = async (v,c) => { await openPal(v);
    await ev(`[...document.querySelectorAll('#colorVals .cpal .csw')].find(x=>x.dataset.cpick===${JSON.stringify(c)}).click()`); await sleep(200); };
  const clear = v => paint(v,"");
  const T = await evj(`PALETTE`);
  const rgb = h => "rgb("+[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)).join(", ")+")";

  console.log("\n== badges ==");
  ok(same((await evj(`[...state.badgeFields]`)).sort(), ["city","status","tags","tenured"]),
     "few, one-word, repeating values make a badge field: " + (await evj(`[...state.badgeFields]`)).join(", "));
  const row = k => evj(`(()=>{ const kv=[...document.querySelector('#cards .card').querySelectorAll('.kv')]
      .find(x=>x.querySelector('.k').textContent===${JSON.stringify(k)}); if(!kv) return null;
      return {chips:[...kv.querySelectorAll('.chip')].map(c=>c.textContent), text:kv.querySelector('.v').textContent}; })()`);
  ok(same((await row("city")).chips, ["Oslo"]), "a scalar badge field keeps its label and wears a chip");
  ok(same((await row("tenured")).chips, ["true"]) &&
     await ev(`!!document.querySelector('#cards .card .chip .bool.b-true')`), "a boolean keeps its colour inside the chip");
  ok(same((await row("tags")).chips, ["io","labor"]), "a nested one is a row of chips in plain sight");
  ok(await ev(`![...document.querySelectorAll('#cards details.cf')].some(d=>d.dataset.field==="tags")`),
     "and no longer an expander");
  ok(await ev(`[...document.querySelectorAll('#cards details.cf')].some(d=>d.dataset.field==="works")`),
     "a field holding objects still is one");
  ok((await row("dept")).chips.length===0, "a field with a two-word value is not a badge field");
  ok((await row("rank")).chips.length===0, "nor one whose values never repeat");
  ok((await ev(`document.querySelector('#metaBody').textContent`)).includes("badge fields"), "the metadata panel lists them");
  await shot("badges");
  await ev(`(()=>{ const s=document.querySelector('#badges'); s.value="0"; s.dispatchEvent(new Event('change',{bubbles:true})); })()`);
  await sleep(200);
  ok(await ev(`document.querySelectorAll('#cards .kv .chip').length`)===0, "switched off, no row wears a chip");
  ok(await ev(`[...document.querySelectorAll('#cards details.cf')].some(d=>d.dataset.field==="tags")`),
     "and the nested field is an expander again");
  ok((await ev(`location.search`)).includes("badges=0"), "which the URL records");
  await ev(`(()=>{ const s=document.querySelector('#badges'); s.value="1"; s.dispatchEvent(new Event('change',{bubbles:true})); })()`);
  await sleep(200);
  ok(!(await ev(`location.search`)).includes("badges"), "back on, it writes nothing");

  console.log("\n== colouring by a field ==");
  ok((await cards()).every(c=>c[1]===null), "no card is coloured until a field is picked");
  ok(await ev(`document.querySelector('#colorVals').children.length`)===0, "and the panel lists nothing");
  await pick("city");
  const rows = await evj(`[...document.querySelectorAll('#colorVals .crow')].map(r=>[
      r.querySelector('.vtxt').textContent, +r.querySelector('.vc').textContent, r.querySelector('.csw').style.background])`);
  ok(same(rows, [["Oslo",5,rgb(T[0])],["Bergen",4,rgb(T[1])],["Paris",2,rgb(T[2])]]),
     "its values, commonest first, each with a default tint: " + JSON.stringify(rows));
  let cs = await cards();
  ok(cs.filter(c=>c[1]===T[0]).length===5 && cs.filter(c=>c[1]===T[1]).length===4 && cs.filter(c=>c[1]===T[2]).length===2,
     "every card takes its value's colour");
  ok(cs.find(c=>c[0]==="Lea")[1]===null, "a record with no value stays plain");
  ok(await ev(`getComputedStyle(document.querySelector('#cards .card.tint')).backgroundColor`)===rgb(T[0]),
     "and the colour is the card's background");
  ok(await ev(`location.search`)==="?file=color-test.json&rec=people&cf=city", "defaults cost the URL nothing but the field: " + await ev(`location.search`));
  await ev(`document.querySelector('#side').scrollTop=1e5`);     // the colour panel, for the picture
  await shot("colors");

  console.log("\n== the colour belongs to the value ==");
  await ev(`document.querySelector('.ffield[data-field="status"]').open=true`); await sleep(200);
  await ev(`[...document.querySelectorAll('.ffield[data-field="status"] .vals input')].find(c=>c.dataset.val==="retired").click()`);
  await sleep(300);
  cs = await cards();
  ok(cs.length===4 && cs.find(c=>c[0]==="Gus")[1]===T[1] && cs.find(c=>c[0]==="Ann")[1]===T[0],
     "filtering repaints nothing: " + JSON.stringify(cs));
  await ev(`[...document.querySelectorAll('.ffield[data-field="status"] .vals input')].find(c=>c.dataset.val==="retired").click()`);
  await sleep(300);

  console.log("\n== picking colours ==");
  await openPal("Oslo");
  const pal = await evj(`[...document.querySelectorAll('#colorVals .cpal .csw')].map(b=>b.dataset.cpick)`);
  await shot("palette");
  ok(same(pal, [...T, ""]), "a click on a row opens the palette under it: twelve pale colours and none");
  ok(await ev(`document.querySelectorAll('#colorVals input[type=color]').length`)===0, "and there is no free picker");
  ok(await ev(`document.querySelector('#colorVals .cpal .csw.cur').dataset.cpick`)===T[0], "the value's present colour is marked");
  ok(await evj(`PALETTE.map(isDarkColor)`).then(a=>a.every(x=>!x)), "every palette colour is pale enough for dark text");
  await openPal("Oslo");
  ok(await ev(`document.querySelector('#colorVals .cpal')`)===null, "a second click folds it away");
  await paint("Oslo",T[3]);
  ok((await cards()).filter(c=>c[1]===T[3]).length===5, "a picked colour reaches the cards");
  ok(await ev(`document.querySelector('#colorVals .cpal')`)===null, "and the palette closes behind it");
  await clear("Bergen");
  ok((await cards()).filter(c=>c[1]===null).length===5, "none takes a value's colour away");
  ok(await ev(`[...document.querySelectorAll('#colorVals .crow')].find(x=>x.dataset.cval==="Bergen").querySelector('.csw').classList.contains('none')`),
     "and its swatch shows as empty");
  await paint("Paris",T[7]);
  const url = await ev(`location.search`);
  ok(url.includes("cf=city") && url.includes("cc=3~Oslo,-~Bergen,7~Paris"),
     "only the changes are written, colour first, one character each: " + url);
  await shot("picked");

  console.log("\n== the link carries it ==");
  await send("Page.reload",{}); await sleep(500); await loaded();
  cs = await cards();
  ok(cs.filter(c=>c[1]===T[3]).length===5 && cs.filter(c=>c[1]===T[7]).length===2 &&
     cs.filter(c=>c[1]===null).length===5, "the same colours after a reload");
  ok(await ev(`document.querySelector('#colorField').value`)==="city" &&
     await ev(`document.querySelectorAll('#colorVals .crow').length`)===3, "and the panel is drawn for them");
  await paint("Oslo",T[0]);
  ok(!(await ev(`location.search`)).includes("Oslo"), "picking the default colour back stops writing it");
  await ev(`document.querySelector('#colorReset').click()`); await sleep(200);
  ok(await ev(`location.search`)==="?file=color-test.json&rec=people&cf=city", "reset drops every change");
  ok(await ev(`document.querySelector('#colorReset')`)===null, "and the button with them");

  console.log("\n== a value full of separators, a colour from outside the palette ==");
  await ev(`(()=>{ state.colorOver.set("a,b~c & d","#ffcc00"); state.colorOver.set("Paris","#102030"); syncURL(); })()`);
  const odd = await ev(`location.search`);
  ok(odd.includes("fc0~a") && odd.includes("102030~Paris"), "a hand-written colour travels as the shortest hex: " + odd);
  await send("Page.reload",{}); await sleep(500); await loaded();
  ok(await ev(`state.colorOver.get("a,b~c & d")`)==="#ffcc00", "and survives the round trip");
  ok(await ev(`[...document.querySelectorAll('#cards .card.tint.dark')].length`)===2, "a dark one is marked as dark");
  ok(await ev(`getComputedStyle(document.querySelector('#cards .card.tint.dark')).color`)==="rgb(255, 255, 255)",
     "and turns the card's text light");
  await ev(`document.querySelector('#colorReset').click()`); await sleep(200);

  console.log("\n== it yields to the note being written ==");
  await ev(`document.querySelector('#noteBtn').click()`); await sleep(300);
  await ev(`document.querySelector('#cards .note').focus()`); await sleep(200);
  ok(await ev(`(()=>{ const c=document.querySelector('#cards .card.noting');
      return !!c && c.classList.contains('tint') && getComputedStyle(c).backgroundColor!==${JSON.stringify(rgb(T[0]))}; })()`),
     "the card being written on is green, whatever its colour");
  await ev(`document.activeElement.blur()`);

  console.log("\n== another field, another array ==");
  await paint("Oslo",T[3]);
  await pick("status");
  ok(await ev(`state.colorOver.size`)===0 && (await ev(`location.search`)).endsWith("cf=status"),
     "a different field starts from its own defaults");
  await pick("");
  ok((await cards()).every(c=>c[1]===null) && !(await ev(`location.search`)).includes("cf="), "(none) clears the cards and the URL");
  await pick("city");
  await ev(`setRecordSource("archive",false)`); await sleep(300);
  ok(await ev(`state.colorSel`)===null && await ev(`document.querySelector('#colorField').value`)==="" &&
     (await cards()).every(c=>c[1]===null), "changing the record array drops the colours");

  ok(errors.length===0, "no exceptions: "+JSON.stringify(errors.slice(0,2)));
  console.log(`\n${pass} passed, ${fail} failed\n`);
  ws.close(); chrome.kill(); process.exit(fail?1:0);
})().catch(e=>{console.error(e);chrome.kill();process.exit(1);});
