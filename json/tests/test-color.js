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
  console.log("  -- each badge text has its own colour --");
  /* every badge on the page: its text and the three colours it wears */
  const worn = await evj(`[...document.querySelectorAll('#cards .chip.bc')].map(c=>{ const cs=getComputedStyle(c);
      return [c.textContent, cs.color, cs.backgroundColor, cs.borderTopColor]; })`);
  const byText = new Map(); let consistent = true;
  for(const [t,...c] of worn){ const k=c.join("|"); if(byText.has(t) && byText.get(t)!==k) consistent=false; byText.set(t,k); }
  ok(consistent, "the same text wears the same colours on every card");
  ok(byText.size===11 && new Set(byText.values()).size===11,
     `and no two different texts share them (${byText.size} texts, ${new Set(byText.values()).size} colourings)`);
  const lum = c => { const [r,g,b]=c.match(/[\d.]+/g).map(Number); return (0.2126*r+0.7152*g+0.0722*b)/255; };
  ok(worn.every(([,fg,bg,bd])=>lum(fg)<0.45 && lum(bg)>0.85 && lum(bd)<lum(bg) && lum(bd)>lum(fg)),
     "dark text, a light fill, and a border in between");
  const hueOf = t => ev(`(state.badgeColor.get(${JSON.stringify(t)})||{fg:""}).fg`);
  ok((await hueOf("true")).startsWith("hsl(140 ") && (await hueOf("false")).startsWith("hsl(0 "), "true and false stay green and red");
  ok((await hueOf("active")).startsWith("hsl(215 "), "the commonest other badge takes the first standard colour: " + await hueOf("active"));
  ok(await ev(`(()=>{ const b=document.querySelector('#cards .chip.bc .bool'); return getComputedStyle(b).color===getComputedStyle(b.parentNode).color; })()`),
     "a boolean's own colour gives way to its badge's");
  const std = await evj(`BADGE_HUES`);
  ok(std.length>=11 && [...byText.keys()].every(t=>t), "eleven texts fit within the standard hues");
  /* more texts than standard hues: the rest are generated, and still all different */
  const many = await evj(`(()=>{ const keep=state.values.city, bf=state.badgeFields, bc=state.badgeColor;
      state.values.city=new Map(Array.from({length:40},(_,i)=>["v"+i,40-i])); state.badgeFields=new Set(["city"]);
      colorBadges(); const out=[...state.badgeColor.values()].map(c=>c.fg+c.bg);
      const first=state.badgeColor.get("v0").fg;
      state.values.city=keep; state.badgeFields=bf; state.badgeColor=bc; return [out.length, new Set(out).size, first]; })()`);
  ok(many[0]===40 && many[1]===40, "forty texts get forty colourings");
  ok(many[2].startsWith("hsl(215 "), "with the standard ones going to the most frequent");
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

  console.log("\n== changing a badge by hand ==");
  /* a real click with the modifier held, on the first card's badge for a field */
  const cyc = async (k,mod,card=0) => { await ev(`(()=>{ const c=document.querySelectorAll('#cards .card')[${card}];
      const chip=[...c.querySelectorAll('.chip[data-bfield]')].find(x=>x.dataset.bfield===${JSON.stringify(k)});
      chip.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,...${JSON.stringify(mod||{})}})); })()`); await sleep(250); };
  const valOf = (name,k) => ev(`state.records.find(r=>r.name===${JSON.stringify(name)})[${JSON.stringify(k)}]`);
  await cyc("city",{});
  ok(await valOf("Ann","city")==="Oslo" && await ev(`state.edits`)===0, "a plain click changes nothing");
  ok(await ev(`[...document.querySelectorAll('#cards .kv .chip')].filter(c=>!c.dataset.bfield).length>0 &&
               [...document.querySelectorAll('#cards .chip[data-bfield]')].every(c=>c.dataset.bfield!=="tags")`),
     "only scalar badges take the click — a nested field's chips do not");
  await cyc("city",{metaKey:true});
  ok(await valOf("Ann","city")==="Bergen", "Cmd-click moves the record on to the field's next value");
  ok(await ev(`(()=>{ const c=[...document.querySelectorAll('#cards .card')[0].querySelectorAll('.chip[data-bfield]')].find(x=>x.dataset.bfield==="city");
      return c.style.color===document.createElement('span').style.color ? false : getComputedStyle(c).color; })()`)
     === await ev(`(()=>{ const p=document.createElement('span'); p.style.color=state.badgeColor.get("Bergen").fg; document.body.appendChild(p);
      const c=getComputedStyle(p).color; p.remove(); return c; })()`), "and the badge takes the new value's colour");
  ok(same((await row("city")).chips, ["Bergen"]), "and the card shows it");
  ok(await ev(`document.querySelector('#noteBtn').classList.contains('dirty')`), "the file is now unsaved, as after a note");
  ok((await ev(`document.querySelector('#noteBtn').title`)).includes("1 changed value"), "and the button says what it would write");
  await ev(`document.querySelector('.ffield[data-field="city"]').open=true`); await sleep(200);
  ok(same(await evj(`[...document.querySelectorAll('.ffield[data-field="city"] .vrow')].map(r=>[r.querySelector('.vtxt').textContent,+r.querySelector('.vc').textContent])`),
          [["Bergen",5],["Oslo",4],["Paris",2]]), "the filter counts follow the data");
  await cyc("city",{ctrlKey:true}); 
  ok(await valOf("Ann","city")==="Paris", "Ctrl-click does the same");
  await cyc("city",{metaKey:true});
  ok(await valOf("Ann","city")==="Oslo", "and past the last value it comes round to the first");
  await cyc("tenured",{metaKey:true});
  ok(await valOf("Ann","tenured")===false, "a boolean stays a boolean, not the word");
  await cyc("tenured",{metaKey:true});
  ok(await valOf("Ann","tenured")===true && await ev(`state.edits`)===5, "every change is counted");

  console.log("  -- not into a value the filter disallows --");
  const tickCity = async v => { await ev(`[...document.querySelectorAll('.ffield[data-field="city"] .vals input')].find(c=>c.dataset.val===${JSON.stringify(v)}).click()`); await sleep(250); };
  await tickCity("Oslo"); await tickCity("Paris");
  ok((await cards()).length===7 && (await cards())[0][0]==="Ann", "city filtered to Oslo or Paris");
  await cyc("city",{metaKey:true});
  ok(await valOf("Ann","city")==="Paris", "the cycle passes over Bergen, which the filter would hide");
  ok((await cards()).some(c=>c[0]==="Ann"), "so the card that was clicked is still there");
  await cyc("city",{metaKey:true});
  ok(await valOf("Ann","city")==="Oslo", "and round again within the allowed values");
  await tickCity("Paris");
  await cyc("city",{metaKey:true});
  ok(await valOf("Ann","city")==="Oslo", "with one value allowed there is nowhere to go");
  const before = await ev(`state.edits`);
  await cyc("status",{metaKey:true});
  ok(await valOf("Ann","status")==="active" && await ev(`state.edits`)===before+1, "another field is free to move under that filter");
  await cyc("status",{metaKey:true});
  await tickCity("Oslo");
  ok((await cards()).length===12, "filter cleared");
  await ev(`(()=>{ const g=document.querySelector('#globalSearch'); g.value="retired"; g.dispatchEvent(new Event('input',{bubbles:true})); })()`);
  await sleep(700);
  await cyc("status",{metaKey:true});
  ok(await valOf("Ann","status")==="retired", "the search box counts as a filter too");
  await ev(`(()=>{ const g=document.querySelector('#globalSearch'); g.value=""; g.dispatchEvent(new Event('input',{bubbles:true})); })()`);
  await sleep(700);

  console.log("  -- and the save writes it --");
  await cyc("status",{metaKey:true});
  ok(await valOf("Ann","status")==="active", "one last change, to be saved");
  const dl = fs.mkdtempSync(require("path").join(require("os").tmpdir(),"json-browser-dl-"));
  await send("Page.setDownloadBehavior",{behavior:"allow",downloadPath:dl});
  await send("Runtime.evaluate",{expression:`document.querySelector('#noteBtn').click()`,userGesture:true});
  for(let i=0;i<30&&!fs.readdirSync(dl).filter(f=>f.endsWith(".json")).length;i++) await sleep(100);
  const saved = JSON.parse(fs.readFileSync(dl+"/color-test.json","utf8"));
  ok(saved.people[0].status==="active" && saved.people[0].city==="Oslo" && saved.people[0].tenured===true,
     "the downloaded file carries the values as they now stand");
  ok(await ev(`!document.querySelector('#noteBtn').classList.contains('dirty')`) && await ev(`state.edits`)===0,
     "and the file is saved again");
  ok(/changed value/.test(await ev(`document.querySelector('#copyStatus').textContent`)), "the status line counts the changes");
  /* put the record back as the fixture has it, for the sections below */
  await cyc("status",{metaKey:true});
  ok(await valOf("Ann","status")==="retired", "back to the fixture's value");
  await ev(`(()=>{ state.edits=0; renderNoteBtn(); })()`);

  console.log("\n== dot scales ==");
  ok(same(await evj(`Object.keys(state.scaleInfo)`), ["rank"]), "only a whole-number field over a short range is offered");
  /* where the stops start, for values the fixture does not have: the detector run on a stand-in tally */
  const origin = vals => evj(`(()=>{ const keep=state.values.rank;
    state.values.rank=new Map(${JSON.stringify(vals)}.map(v=>[String(v),1])); detectScaleFields();
    const i=state.scaleInfo.rank||null; state.values.rank=keep; detectScaleFields(); return i; })()`);
  ok(same(await origin([3,4,5]), {lo:1,hi:5,zero:true}), "a largest value of 12 or below starts the scale at 0, whatever the smallest is");
  ok(same(await origin([7,12]), {lo:1,hi:12,zero:true}), "12 itself included");
  ok(same(await origin([2021,2026]), {lo:2021,hi:2026,zero:false}), "a larger one runs from the smallest value");
  ok(same(await origin([-2,3]), {lo:-2,hi:3,zero:false}), "and so does a field with a negative value");
  ok(same(await origin([5,13]), {lo:5,hi:13,zero:false}), "one past 12 is already a larger one");
  ok(await origin([0,13])===null, "and a range that needs more than twelve stops is still not offered");
  ok(same(await evj(`state.scaleInfo.rank`), {lo:1,hi:12,zero:true}), "the fixture's own field is back as it was");
  ok(same(await evj(`[...document.querySelectorAll('#scaleFields input')].map(i=>[i.dataset.scale,i.checked])`), [["rank",false]]),
     "in the Display panel, and not switched on by itself");
  ok(await ev(`document.querySelectorAll('#cards .dots').length`)===0, "so nothing is drawn as a scale yet");
  await ev(`document.querySelector('#scaleFields input').click()`); await sleep(250);
  /* a card's scale: how many stops, how many filled, and the number printed beside it */
  const scale = name => evj(`(()=>{ const c=[...document.querySelectorAll('#cards .card')].find(c=>c.querySelector('h3').textContent.trim()===${JSON.stringify(name)});
      const d=c.querySelector('.dots[data-sfield="rank"]'); if(!d) return null;
      const dots=[...d.querySelectorAll('.dot')];
      return {stops:dots.length, on:dots.filter(x=>x.classList.contains('on')).length,
              left:dots.every((x,i)=>x.classList.contains('on')===(i<dots.filter(y=>y.classList.contains('on')).length)),
              n:c.querySelector('.dotn').textContent}; })()`);
  ok(same(await scale("Cy"), {stops:12, on:3, left:true, n:"3"}), "a stop per value of the range, filled from the left up to the record's: " + JSON.stringify(await scale("Cy")));
  ok(same(await scale("Lea"), {stops:12, on:12, left:true, n:"12"}) && (await scale("Ann")).on===1, "from one stop to all of them");
  ok(await ev(`(()=>{ const d=document.querySelector('#cards .dots'), on=d.querySelector('.dot.on'), off=d.querySelector('.dot:not(.on)');
      const r=x=>getComputedStyle(x); return r(on).borderRadius==="50%" && r(on).backgroundColor!==r(off).backgroundColor &&
        parseFloat(getComputedStyle(off,'::before').height)<=2; })()`), "round stops on a thin line, filled ones in the accent colour");
  ok((await ev(`location.search`)).includes("sc=rank"), "the URL carries the designation");
  await shot("scale");
  const stop = async (name,n,mod) => { await ev(`(()=>{ const c=[...document.querySelectorAll('#cards .card')].find(c=>c.querySelector('h3').textContent.trim()===${JSON.stringify(name)});
      c.querySelector('.dots .dot[data-n="${n}"]').dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,...${JSON.stringify(mod||{})}})); })()`); await sleep(250); };
  await stop("Cy",7);
  ok(await valOf("Cy","rank")===3, "a plain click on a stop changes nothing");
  await stop("Cy",7,{metaKey:true});
  ok(await valOf("Cy","rank")===7 && (await scale("Cy")).on===7, "Cmd-click on a stop sets the record to it, as a number");
  ok(await ev(`document.querySelector('#noteBtn').classList.contains('dirty')`), "and the file is unsaved, as after a badge change");
  await stop("Cy",7,{ctrlKey:true});
  ok(await valOf("Cy","rank")===6, "on the stop it already ends at, it steps one back");
  await stop("Ann",1,{metaKey:true});
  ok(await valOf("Ann","rank")===0 && same(await scale("Ann"), {stops:12, on:0, left:true, n:"0"}), "which is the way down to nothing filled");
  await stop("Ann",1,{metaKey:true});
  ok(await valOf("Ann","rank")===1, "and back");
  /* an edit redraws the cards; the expanders a reader had open must come back open */
  await ev(`[...document.querySelectorAll('#cards details.cf')].filter(d=>d.dataset.field==="works").slice(0,2).forEach(d=>{ d.open=true; })`); await sleep(250);
  const layout = () => evj(`({open:[...document.querySelectorAll('#cards details.cf')].map(d=>d.open && d.querySelector('.cf-body').children.length>0),
      h:[...document.querySelectorAll('#cards .card')].map(c=>Math.round(c.getBoundingClientRect().height)), y:window.scrollY})`);
  const laid = await layout();
  ok(laid.open.filter(Boolean).length===2, "two expanders open, their bodies drawn");
  await stop("Ann",2,{metaKey:true});
  ok(await valOf("Ann","rank")===2 && same(await layout(), laid), "a Cmd-click on a stop leaves the open expanders open and every card its height");
  await stop("Ann",2,{metaKey:true});
  await cyc("status",{metaKey:true});
  ok(same(await layout(), laid), "and so does one on a badge");
  await ev(`(()=>{ const r=state.records.find(r=>r.name==="Ann"); r.status="retired"; state.dataRev++; apply(); })()`); await sleep(250);
  ok(await valOf("Ann","rank")===1 && await valOf("Ann","status")==="retired" && !(await layout()).open.some(Boolean),
     "the fixture's values are back, and an ordinary redraw closes them as before");
  await ev(`document.querySelector('.ffield[data-field="rank"]').open=true`); await sleep(200);
  /* one at a time, found afresh: each click repaints the list the next box is in */
  const tickRank = async v => { await ev(`[...document.querySelectorAll('.ffield[data-field="rank"] .vals input')].find(c=>c.dataset.val===${JSON.stringify(v)}).click()`); await sleep(250); };
  await tickRank("5"); await tickRank("6");
  ok(same((await cards()).map(c=>c[0]).sort(), ["Cy","Eve","Fay"]), "rank filtered to 5 or 6");
  await stop("Cy",9,{metaKey:true});
  ok(await valOf("Cy","rank")===6, "a stop the filter would hide the record at is refused");
  await stop("Cy",5,{metaKey:true});
  ok(await valOf("Cy","rank")===5, "one it allows is taken");
  await tickRank("5"); await tickRank("6");
  await stop("Cy",3,{metaKey:true});
  ok(await valOf("Cy","rank")===3, "filter cleared, and the fixture's value restored");
  /* unsaved changes would stop the reload at the browser's own "leave site?" prompt */
  await ev(`(()=>{ state.edits=0; renderNoteBtn(); })()`);
  await send("Page.reload",{}); await sleep(500); await loaded();
  ok(await ev(`document.querySelectorAll('#cards .dots').length`)===12 && await ev(`document.querySelector('#scaleFields input').checked`),
     "a link with sc= opens with the scale drawn");
  await ev(`document.querySelector('#scaleFields input').click()`); await sleep(250);
  ok(await ev(`document.querySelectorAll('#cards .dots').length`)===0 && !(await ev(`location.search`)).includes("sc="), "unticked, it is a number again");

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
  console.log("  -- the colour field gives up its badge --");
  const cityCell = () => evj(`(()=>{ const kv=[...document.querySelector('#cards .card').querySelectorAll('.kv')].find(x=>x.querySelector('.k').textContent==="city");
      return {chips:kv.querySelectorAll('.chip').length, text:kv.querySelector('.v').textContent, plain:!!kv.querySelector('.bplain[data-bfield]')}; })()`);
  ok(same(await cityCell(), {chips:0, text:"Oslo", plain:true}), "the field the card is coloured by prints as plain text");
  const others = () => evj(`[...document.querySelector('#cards .card').querySelectorAll('.chip.bc')].map(c=>[c.textContent,c.getAttribute('style')])`);
  const withField = await others();
  ok(withField.length===4, "the other badges are still badges: " + withField.map(x=>x[0]).join(", "));
  await pick("");
  const without = await others();
  ok((await cityCell()).chips===1, "with no colour field it is a badge again");
  ok(same(without.filter(x=>x[0]!=="Oslo"), withField), "and the other badges' colours are the same either way");
  await pick("city");
  await ev(`(()=>{ const c=document.querySelector('#cards .card .bplain[data-bfield]');
      c.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,metaKey:true})); })()`); await sleep(250);
  ok(await ev(`state.records[0].city`)==="Bergen" && (await cards())[0][1]===T[1], "Cmd-click still changes it, and the card changes colour");
  await ev(`(()=>{ const r=state.records[0]; cycleBadge(r,"city"); cycleBadge(r,"city"); state.edits=0; renderNoteBtn(); })()`); await sleep(250);
  ok(await ev(`state.records[0].city`)==="Oslo", "put back as the fixture has it");
  cs = await cards();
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
