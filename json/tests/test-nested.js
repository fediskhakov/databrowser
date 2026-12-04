/* Filtering on nested fields — arrays and objects — through the same panels as the
   scalar ones: the values are the field's scalar leaves, a record matches when any
   one of them does, and a value counts once per record. nested-test.json. */
const { spawn } = require("child_process");
const { chromeBin, profileDir } = require("./lib.js");
const PORT = process.argv[2], CDP = 9356;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const chrome = spawn(chromeBin(),
  ["--headless","--disable-gpu",`--remote-debugging-port=${CDP}`,"--window-size=1400,900",
   "--user-data-dir=" + profileDir("nested"),
   `http://127.0.0.1:${PORT}/json-browser.html?file=nested-test.json`],{stdio:"ignore"});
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
  await send("Runtime.enable",{});
  const loaded = async () => { for(let i=0;i<60;i++){ if(await ev(`document.querySelectorAll('#cards .card').length`)) break; await sleep(200); } };
  await loaded();

  const openField = async k => { await ev(`document.querySelector('.ffield[data-field="${k}"]').open=true`); await sleep(300); };
  const rows = async k => JSON.parse(await ev(
    `JSON.stringify([...document.querySelectorAll('.ffield[data-field="${k}"] .vrow')]
       .map(r=>[r.querySelector('.vtxt').textContent, +r.querySelector('.vc').textContent]))`));
  const obj = a => Object.fromEntries(a.slice().sort((x,y)=>x[0]<y[0]?-1:1));   // order-free, for comparing
  /* a real click, so the delegated change handler runs as it does for a reader */
  const tick = async (k,v) => { await ev(
    `[...document.querySelectorAll('.ffield[data-field="${k}"] .vals input')].find(c=>c.dataset.val===${JSON.stringify(v)}).click()`);
    await sleep(300); };
  const flag = async (k,kind) => { await ev(
    `document.querySelector('.ffield[data-field="${k}"] input[data-kind="${kind}"]').click()`); await sleep(300); };
  const names = async () => JSON.parse(await ev(`JSON.stringify(state.filtered.map(r=>r.name))`));
  const same = (a,b) => JSON.stringify(a)===JSON.stringify(b);
  const count = async (k,c) => +(await ev(`document.querySelector('.ffield[data-field="${k}"] .vc[data-c="${c}"]').textContent`));

  console.log("\n== nested fields get panels ==");
  const panels = JSON.parse(await ev(`JSON.stringify([...document.querySelectorAll('.ffield')].map(d=>d.dataset.field))`));
  ok(same(panels, ["name","city","tags","years","works","affil","mixed"]),
     "scalar fields first, then the nested ones: " + panels.join(", "));
  ok(await ev(`document.querySelector('#filterHint').textContent`) === "(7 fields)", "and the hint counts them all");
  ok(await ev(`document.querySelector('.ffield[data-field="tags"]').classList.contains("nested")
               && !document.querySelector('.ffield[data-field="city"]').classList.contains("nested")`),
     "a nested panel is marked as one, a scalar panel is not");
  ok((await ev(`document.querySelector('#metaBody').textContent`)).includes("2 one-to-one, 5 nested"),
     "the metadata panel says how the fields split");
  ok(await ev(`!state.scalarFields.includes("tags") &&
               ![...document.querySelectorAll('#sortbox option')].some(o=>o.value==="tags")`),
     "a nested field is still not a sort key");

  console.log("\n== the values are the elements, once per record ==");
  await openField("tags");
  const tags = obj(await rows("tags"));
  ok(same(tags, {econ:2, math:2, stats:1}),
     "a tag repeated inside one record counts that record once: " + JSON.stringify(tags));
  ok(await ev(`document.querySelector('.ffield[data-field="tags"] summary .n').textContent`) === "3",
     "three distinct values in the summary");
  ok(await count("tags","present") === 3 && await count("tags","missing") === 3,
     "[], [null, \"\"] and an absent field are all missing");

  console.log("\n== any one value is enough ==");
  await tick("tags","math");
  ok(same(await names(), ["Ann","Cy"]), "math: the two records holding it among other tags");
  await tick("tags","stats");
  ok(same(await names(), ["Ann","Cy"]), "values within the field are OR-ed, and Cy is not counted twice");
  await tick("tags","stats"); await tick("tags","math"); await tick("tags","econ");
  ok(same(await names(), ["Ann","Bob"]), "econ");

  console.log("\n== AND across fields, honest counts ==");
  await openField("city");
  ok(same(obj(await rows("city")), {Oslo:2}), "city now offers only what co-occurs with econ");
  await tick("tags","econ"); await tick("city","Bergen");
  ok(same(await names(), ["Cy","Dan","Fay"]), "a scalar filter alone");
  ok(same(obj(await rows("tags")), {math:1, stats:1}), "and the nested panel narrows to it");
  ok(await count("tags","missing") === 2, "with its missing count following");
  await tick("tags","math");
  ok(same(await names(), ["Cy"]), "nested AND scalar");
  await tick("tags","math"); await tick("city","Bergen");

  console.log("\n== missing / not missing ==");
  await flag("tags","missing");
  ok(same(await names(), ["Dan","Eve","Fay"]), "missing: an empty array, an array of nothing, no field");
  await flag("tags","missing"); await flag("tags","present");
  ok(same(await names(), ["Ann","Bob","Cy"]), "not missing");
  await flag("tags","present");

  console.log("\n== numbers in an array are a scale ==");
  await openField("years");
  const years = await rows("years");
  ok(same(years, [["2019",2],["2020",2],["2021",1],["2100",1]]),
     "ascending by value, not by count: " + JSON.stringify(years));
  await tick("years","2019");
  ok(same(await names(), ["Ann","Cy"]), "and a number filters like any value");
  await tick("years","2019");

  console.log("\n== objects: the leaves are the values ==");
  await openField("works");
  const works = obj(await rows("works"));
  ok(same(Object.keys(works).sort(), ["2019","2020","Alpha","Beta","Delta","Gamma","JPE"]),
     "titles, years and a value two levels down, keys dropped: " + Object.keys(works).join(", "));
  await tick("works","JPE");
  ok(same(await names(), ["Ann"]), "a leaf inside an object inside an array matches its record");
  await tick("works","JPE");
  await openField("affil");
  ok(same(obj(await rows("affil")), {Economics:2, IO:2, Labor:1, Statistics:1}), "an object with an array inside");
  ok(await count("affil","missing") === 3, "{} is missing, like []");

  console.log("\n== scalar in one record, array in another ==");
  await openField("mixed");
  ok(same(obj(await rows("mixed")), {duo:2, solo:2}), "the bare scalar and the element are one value");
  await tick("mixed","solo");
  ok(same(await names(), ["Ann","Bob"]), "and both records match it");
  await tick("mixed","solo");

  console.log("\n== the URL carries it ==");
  await tick("tags","stats");
  const url = await ev(`location.search`);
  ok(url.includes("f.tags=stats"), "written like any field's filter: " + url);
  await send("Page.enable", {});
  await send("Page.reload", {}); await sleep(500); await loaded();
  ok(same(await names(), ["Cy"]), "and read back on reload");
  ok(await ev(`document.querySelector('.ffield[data-field="tags"]').dataset.active`) === "1", "the panel shows as active");

  console.log("\n== switching the field off suspends its filter ==");
  await ev(`document.querySelector('#metaBody input[data-fieldtog="tags"]').click()`); await sleep(300);
  ok((await names()).length === 6, "all six are back");
  ok(await ev(`document.querySelector('.ffield[data-field="tags"]').style.display`) === "none", "and the panel is gone");
  await ev(`document.querySelector('#metaBody input[data-fieldtog="tags"]').click()`); await sleep(300);
  ok(same(await names(), ["Cy"]), "switched back on, the filter applies again");

  console.log("\n== a saved OR set ==");
  await ev(`document.querySelector('#orFilter').click()`); await sleep(300);
  ok(same(await names(), ["Cy"]), "the set keeps matching once saved");
  await openField("years"); await tick("years","2020");
  ok(same(await names(), ["Ann","Bob","Cy"]), "stats, or 2020 among the years");
  const desc = await ev(`describeFilters()`);
  ok(desc.includes("tags: stats") && desc.includes("years: 2020"), "and the description names both");

  ok(errors.length===0, "no exceptions: "+JSON.stringify(errors.slice(0,2)));
  console.log(`\n${pass} passed, ${fail} failed\n`);
  ws.close(); chrome.kill(); process.exit(fail?1:0);
})().catch(e=>{console.error(e);chrome.kill();process.exit(1);});
