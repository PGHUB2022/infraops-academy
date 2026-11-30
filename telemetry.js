"use strict";
function validateTelemetry(x){
 if(!x||x.schema!=="infraops.telemetry.v1"||x.source!=="local-snapshot")throw Error("Unsupported telemetry schema.");
 if(typeof x.labId!=="string"||!/^[A-Za-z0-9-]{1,32}$/.test(x.labId))throw Error("Invalid lab identifier.");
 if(!["Windows Server 2019","Windows Server 2022"].includes(x.osVersion)||typeof x.capturedAt!=="string"||!Number.isFinite(Date.parse(x.capturedAt)))throw Error("Invalid server version or capture time.");
 const pct=v=>v===null||typeof v==="number"&&Number.isFinite(v)&&v>=0&&v<=100;
 const str=v=>typeof v==="string"&&v.length<=200;
 const array=(v,max,fn)=>Array.isArray(v)&&v.length<=max&&v.every(fn);
 if(!pct(x.cpuPercent)||!pct(x.memoryPercent)||!array(x.adapters,100,a=>a&&str(a.name)&&str(a.status)&&array(a.addresses,100,i=>i&&["IPv4","IPv6"].includes(i.family)&&str(i.address)&&Number.isInteger(i.prefix)&&i.prefix>=0&&i.prefix<=(i.family==="IPv4"?32:128)))||!array(x.disks,100,d=>d&&str(d.drive)&&pct(d.usedPercent))||!array(x.services,100,s=>s&&str(s.name)&&str(s.status))||!array(x.events,100,e=>e&&str(e.log)&&(e.count===null||Number.isSafeInteger(e.count)&&e.count>=0))||!array(x.warnings,100,str))throw Error("Invalid or oversized telemetry fields.");
 return x;
}
if(typeof module!=="undefined")module.exports={validateTelemetry};
if(typeof document!=="undefined"){
 const el=id=>document.getElementById(id);let snapshots=new Map();
 const node=(tag,text)=>{const n=document.createElement(tag);n.textContent=text;return n;};
 const pct=v=>v===null?"Unavailable":v+"%";
 function table(title,head,rows){const t=node("table",""),c=node("caption",title),h=node("thead",""),tr=node("tr",""),b=node("tbody","");head.forEach(v=>{const th=node("th",v);th.scope="col";tr.append(th);});h.append(tr);rows.forEach(r=>{const row=node("tr","");r.forEach(v=>row.append(node("td",String(v))));b.append(row);});t.append(c,h,b);return t;}
 function render(){const root=el("telemetry-results");root.replaceChildren();const family=el("telemetry-family").value;if(!snapshots.size){root.append(node("p","No local snapshots imported."));return;}
 for(const x of snapshots.values()){const card=node("article","");card.className="telemetry-card";card.append(node("h3",x.labId+" — "+x.osVersion),node("p","Imported snapshot · captured "+new Date(x.capturedAt).toLocaleString()+" · not a live feed"),node("p","CPU: "+pct(x.cpuPercent)+" | Memory: "+pct(x.memoryPercent)));
 const rows=x.adapters.flatMap(a=>{const ips=a.addresses.filter(i=>family==="both"||i.family===family);return ips.length?ips.map(i=>[a.name,a.status,i.family,i.address+"/"+i.prefix]):[[a.name,a.status,"—","No address in selected view"]];});
 card.append(table("Network adapters",["Adapter","Status","Protocol","Address"],rows),table("Disk utilisation",["Drive","Used"],x.disks.map(d=>[d.drive,pct(d.usedPercent)])),table("Service states",["Service","Status"],x.services.map(s=>[s.name,s.status])),table("Critical, error and warning events — previous 24 hours",["Log","Count"],x.events.map(e=>[e.log,e.count===null?"Unavailable":e.count])));
 if(x.warnings.length)card.append(node("p","Collection warnings: "+x.warnings.join("; ")));root.append(card);}
 }
 el("telemetry-import").addEventListener("submit",async e=>{e.preventDefault();const f=el("telemetry-file").files[0];if(!f)return;try{if(f.size>1048576)throw Error("File exceeds 1 MiB.");const x=validateTelemetry(JSON.parse((await f.text()).replace(/^\uFEFF/,"")));if(!snapshots.has(x.labId)&&snapshots.size>=20)throw Error("Maximum 20 lab snapshots. Clear before adding more.");const old=snapshots.get(x.labId);if(old&&Date.parse(old.capturedAt)>Date.parse(x.capturedAt))throw Error("A newer snapshot already exists for this lab ID.");snapshots.set(x.labId,x);render();el("telemetry-status").textContent="Imported "+x.labId+" locally. Nothing uploaded.";}catch(err){el("telemetry-status").textContent="Import rejected: "+err.message;}});
 el("telemetry-family").addEventListener("change",render);el("telemetry-clear").addEventListener("click",()=>{snapshots.clear();el("telemetry-file").value="";render();el("telemetry-status").textContent="Local snapshots cleared.";});render();
}