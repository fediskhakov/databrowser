/* The page's own frame: the panel's edge dragged to a new width, and the save key
   writing the JSON file out instead of letting the browser save the viewer. */
const { spawn } = require("child_process");
const fs = require("fs"), os = require("os"), path = require("path");
const { chromeBin, profileDir } = require("./lib.js");
const PORT = process.argv[2], CDP = 9358;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const dlDir = fs.mkdtempSync(path.join(os.tmpdir(), "json-browser-dl-"));
const chrome = spawn(chromeBin(),
  ["--headless","--disable-gpu",`--remote-debugging-port=${CDP}`,"--window-size=1400,900",
   "--user-data-dir=" + profileDir("shell"),
   `http://127.0.0.1:${PORT}/json-browser.html?file=copy-test.json`],{stdio:"ignore"});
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
  const ev=async e=>(await send("Runtime.evaluate",{expression:e,returnByValue:true,userGesture:true})).result.result.value;
  await send("Runtime.enable",{}); await send("Page.enable",{});
  await send("Page.setDownloadBehavior",{behavior:"allow",downloadPath:dlDir});
  const loaded = async () => { for(let i=0;i<60;i++){ if(await ev(`document.querySelectorAll('#cards .card').length`)) break; await sleep(200); } };
  await loaded();
  const sideW = () => ev(`Math.round(document.querySelector('#side').getBoundingClientRect().width)`);
  const mouse = (type,x,y,extra) => send("Input.dispatchMouseEvent",{type,x,y,button:"left",buttons:type==="mouseReleased"?0:1,clickCount:1,...extra});
  const gripAt = async () => JSON.parse(await ev(`(()=>{ const b=document.querySelector('#sideGrip').getBoundingClientRect();
      return JSON.stringify({x:Math.round(b.left+b.width/2), y:Math.round(b.top+200)}); })()`));

  console.log("\n== dragging the panel's edge ==");
  ok(await sideW()===310, "the panel starts at its stylesheet width");
  let g = await gripAt();
  ok(Math.abs(g.x-310)<=4, "the grip sits on the panel's right edge");
  /* a real pointer, pressed and moved: synthetic events would skip the pointer capture */
  await mouse("mousePressed",g.x,g.y); await mouse("mouseMoved",400,g.y); await mouse("mouseMoved",450,g.y);
  ok(await sideW()===450, `the panel follows the pointer while it is down (${await sideW()}px)`);
  await mouse("mouseReleased",450,g.y); await sleep(100);
  await mouse("mouseMoved",520,g.y,{buttons:0}); await sleep(100);
  ok(await sideW()===450, "and stays put once it is released");
  ok(await ev(`!document.body.classList.contains('resizing')`), "the drag state is cleaned up");
  ok(!(await ev(`location.search`)).includes("450"), "the width is not in the URL");
  g = await gripAt();
  await mouse("mousePressed",g.x,g.y); await mouse("mouseMoved",20,g.y); await mouse("mouseReleased",20,g.y);
  ok(await sideW()===200, "it cannot be dragged shut — there is a minimum");
  await send("Page.reload",{}); await sleep(500); await loaded();
  ok(await sideW()===200, "the width is remembered across a reload");
  g = await gripAt();
  await mouse("mousePressed",g.x,g.y); await mouse("mouseReleased",g.x,g.y);
  await mouse("mousePressed",g.x,g.y,{clickCount:2}); await mouse("mouseReleased",g.x,g.y,{clickCount:2}); await sleep(100);
  ok(await sideW()===310, "double-click gives the default back");
  ok(await ev(`localStorage.getItem("jsonBrowser.sideWidth")`)===null, "and forgets the stored one");
  await ev(`document.querySelector('#sideToggle').click()`);
  ok(await ev(`getComputedStyle(document.querySelector('#sideGrip')).display`)==="none", "no grip while the panel is folded away");
  await ev(`document.querySelector('#sideToggle').click()`);

  console.log("\n== the save key ==");
  const press = mods => ev(`(()=>{ const e=new KeyboardEvent('keydown',{key:'s',bubbles:true,cancelable:true,...${JSON.stringify(mods)}});
      document.body.dispatchEvent(e); return e.defaultPrevented; })()`);
  const files = () => fs.readdirSync(dlDir).filter(f=>!f.endsWith(".crdownload"));
  ok(await press({})===false && files().length===0, "a bare s is just a letter");
  ok(await press({metaKey:true})===true, "Cmd+S is taken from the browser");
  for(let i=0;i<30&&!files().length;i++) await sleep(100);
  ok(same(files(),["copy-test.json"]), "and the JSON file comes down under its own name: " + files().join(", "));
  const plain = JSON.parse(fs.readFileSync(path.join(dlDir,"copy-test.json"),"utf8"));
  ok(JSON.stringify(plain)===JSON.stringify(await (await fetch(`http://127.0.0.1:${PORT}/copy-test.json`)).json()),
     "with nothing written on it, the file as it was loaded");
  ok((await ev(`document.querySelector('#copyStatus').textContent`))==="Saved copy-test.json", "and the status line says so");
  fs.unlinkSync(path.join(dlDir,"copy-test.json"));
  await ev(`document.querySelector('#noteBtn').click()`); await sleep(200);
  await ev(`(()=>{ const t=document.querySelector('#cards .note'); t.value="kept"; t.dispatchEvent(new Event('input',{bubbles:true})); t.focus(); })()`);
  ok(await ev(`document.querySelector('#noteBtn').classList.contains('dirty')`), "a note makes the file unsaved");
  ok(await press({ctrlKey:true})===true, "Ctrl+S works from inside a note box too");
  for(let i=0;i<30&&!files().length;i++) await sleep(100);
  const noted = JSON.parse(fs.readFileSync(path.join(dlDir,"copy-test.json"),"utf8"));
  ok(Object.values(noted.people[0]).includes("kept"), "and the note is in the file that comes down");
  ok(await ev(`!document.querySelector('#noteBtn').classList.contains('dirty')`), "which counts as saving it");

  console.log("\n== the views ==");
  const go = async q => { await send("Page.navigate",{url:`http://127.0.0.1:${PORT}/json-browser.html?file=color-test.json${q}`});
    await sleep(600); await loaded(); };
  const setView = async v => { await ev(`(()=>{ const s=document.querySelector('#viewMode'); s.value=${JSON.stringify(v)};
      s.dispatchEvent(new Event('change',{bubbles:true})); })()`); await sleep(250); };
  /* how many cards share the first row */
  const across = () => ev(`(()=>{ const c=[...document.querySelectorAll('#cards .card')], t=c[0].getBoundingClientRect().top;
      return c.filter(x=>x.getBoundingClientRect().top===t).length; })()`);
  await send("Emulation.setDeviceMetricsOverride",{width:2200,height:1000,deviceScaleFactor:1,mobile:false});
  await go("");
  ok(same(JSON.parse(await ev(`JSON.stringify([...document.querySelectorAll('#viewMode option')].map(o=>o.value))`)),
          ["cards","cards2","cards3","full"]), "four views are offered");
  const auto = await across();
  ok(auto>3, `on a wide screen plain cards take as many columns as fit (${auto})`);
  await setView("cards3");
  ok(await across()===3, "three columns is an upper bound of three");
  await setView("cards2");
  ok(await across()===2, "two columns, of two");
  ok((await ev(`location.search`)).includes("view=cards2"), "and the URL carries the view");
  await send("Emulation.setDeviceMetricsOverride",{width:1100,height:1000,deviceScaleFactor:1,mobile:false});
  await setView("cards3");
  ok(await across()===2, "a bound, not a count: a narrower window still drops to what fits");
  await send("Emulation.setDeviceMetricsOverride",{width:1400,height:1000,deviceScaleFactor:1,mobile:false});
  await go("&view=cards3");
  ok(await ev(`document.querySelector('#viewMode').value`)==="cards3" && await across()===3, "a ?view=cards3 link opens in it");
  await go("&view=nonsense");
  ok(await ev(`document.querySelector('#viewMode').value`)==="cards", "an unknown view is ignored");

  console.log("\n== full-width rows: aligned columns ==");
  await setView("full");
  /* every label's right edge and every value's left edge, for the first record */
  const cols = async () => JSON.parse(await ev(`(()=>{ const c=document.querySelector('#cards .card');
      const r=x=>Math.round(x.getBoundingClientRect().right), l=x=>Math.round(x.getBoundingClientRect().left);
      return JSON.stringify({k:[...c.querySelectorAll('.kvwrap .k')].map(r), v:[...c.querySelectorAll('.kvwrap .v')].map(l),
        top:[...c.querySelectorAll('.kvwrap .k')].map(x=>Math.round(x.getBoundingClientRect().top)),
        names:[...c.querySelectorAll('.kvwrap .k')].map(x=>x.textContent)}); })()`));
  let c = await cols();
  ok(same(c.names, ["rank","city","status","tenured","dept","tags"]), "the scalar fields and the badge row, in field order");
  ok(new Set(c.k).size===3, `three columns of labels at this width (${[...new Set(c.k)].join(", ")})`);
  ok(c.k[0]===c.k[3] && c.k[1]===c.k[4] && c.k[2]===c.k[5], "labels share one track down each column");
  ok(c.v[0]===c.v[3] && c.v[1]===c.v[4] && c.v[2]===c.v[5], "and the values start together after them");
  ok(c.top[0]===c.top[1] && c.top[1]===c.top[2] && c.top[3]>c.top[0], "filled row by row");
  /* the label is the card's label, to the pixel: read both and compare */
  const label = () => ev(`(()=>{ const k=document.querySelector('#cards .kv .k'), cs=getComputedStyle(k);
      return JSON.stringify([cs.color, cs.fontSize, cs.textAlign, Math.round(k.getBoundingClientRect().width),
        getComputedStyle(k,'::after').content, getComputedStyle(k.parentNode).borderTopStyle,
        getComputedStyle(document.querySelectorAll('#cards .kv')[3]).borderTopWidth]); })()`);
  const fullLabel = await label();
  await setView("cards"); const cardLabel = await label(); await setView("full");
  ok(fullLabel===cardLabel, "a field name looks exactly as it does on a card: " + fullLabel);
  ok(await ev(`(()=>{ const d=[...document.querySelectorAll('#cards details.cf')];
      return d.length>0 && d.every(x=>x.dataset.field==="works"); })()`), "a nested field is the same expander a card shows");
  await ev(`document.querySelector('#sideToggle').click()`); await sleep(200);
  await send("Emulation.setDeviceMetricsOverride",{width:800,height:1000,deviceScaleFactor:1,mobile:false}); await sleep(300);
  c = await cols();
  ok(new Set(c.k).size===2, "a narrower record has two columns");
  await send("Emulation.setDeviceMetricsOverride",{width:500,height:1000,deviceScaleFactor:1,mobile:false}); await sleep(300);
  c = await cols();
  ok(new Set(c.k).size===1 && new Set(c.v).size===1, "and a phone-width one a single aligned column");

  ok(errors.length===0, "no exceptions: "+JSON.stringify(errors.slice(0,2)));
  console.log(`\n${pass} passed, ${fail} failed\n`);
  ws.close(); chrome.kill(); process.exit(fail?1:0);
})().catch(e=>{console.error(e);chrome.kill();process.exit(1);});
function same(a,b){ return JSON.stringify(a)===JSON.stringify(b); }
