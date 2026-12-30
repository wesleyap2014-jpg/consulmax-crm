import assert from "node:assert/strict";
import { parseJobsRows, findJobsControl } from "../dist/jobsPortal.js";
import { bbGroupIdentityKey } from "../dist/groupIdentity.js";
const siglas = ["AI","AU","EE","TC","MO","IM-180","IM-240"];
const fixture = siglas.map((sigla,i)=>[i===0?0:1825+i,100,9040,sigla,2073+i,"LANCE LIVRE EMBUTIDO FIXO 20",22.32,3,0,50000,626.6,46384,46366,50.3805,400]);
const rows = parseJobsRows(fixture,7);
assert.equal(rows[0].grupo,"000000");
assert.equal(rows[0].bem,"02073");
assert.equal(rows[0].taxaAdmPct,0.2232);
assert.equal(rows[0].assembleia,"28/12/2026");
assert.equal(rows[0].permiteLanceEmbutido,true);
assert.deepEqual(rows[0].lanceFixoPcts,[20]);
assert.equal(rows[0].parcelaFutura,400);
assert.equal(rows[5].segmento,"imoveis");
assert.equal(rows[6].segmento,"imoveis");
assert.equal(bbGroupIdentityKey(rows[0]),"bb:auto_ipca:provisorio:venda-padrao:prazo-100:adm-0.22320000:fr-0.03000000:seguro-0.00000000");
assert.throws(()=>parseJobsRows(fixture,8),/incompleta/);
assert.throws(()=>parseJobsRows(fixture.slice(1),6),/segmentos/);
// A byte-for-byte-equivalent row may repeat in a complete export.
assert.deepEqual(parseJobsRows([...fixture,[...fixture[0]]],8),rows);
// The original raw count must still match the portal, before deduplication.
assert.throws(()=>parseJobsRows([...fixture,fixture[0]],7),/incompleta/);
// Collision with different omitted fields is not an exact duplicate.
for (const [col,value] of [[2,9039],[5,"LANCE LIVRE"],[11,46385],[12,46367],[13,51],[14,401]]) {
  const conflicting=[...fixture[0]]; conflicting[col]=value;
  assert.throws(()=>parseJobsRows([...fixture,conflicting],8),/duplicado com dados divergentes/);
}
// Duplicate rows must not disguise absent categories or an invalid unique row.
assert.throws(()=>parseJobsRows([...fixture.slice(1),fixture[1]],7),/segmentos/);
assert.throws(()=>parseJobsRows([...fixture,[...fixture[0]],fixture[1].map((v,i)=>i===9?0:v)],9),/Valor inválido/);
assert.equal(parseJobsRows(fixture.map(r=>r.map((v,i)=>i===5?"LANCE LIVRE":v)),7)[0].permiteLanceEmbutido,false);
console.log("BBC+ parser: validações aprovadas");

// Regression: the portal can expose an uppercase accessible name or use a link.
function fakePage(entries) {
  const loc = (list) => ({
    count: async () => list.length,
    nth: i => ({ isVisible: async () => list[i].visible !== false, isEnabled: async () => list[i].enabled !== false, id: list[i].id }),
    filter: ({hasText}) => loc(list.filter(x => hasText.test(x.text))),
  });
  return {
    getByRole: (role, {name}) => loc(entries.filter(x => x.role === role && name.test(x.text))),
    locator: () => loc(entries.filter(x => x.role === "button" || x.role === "link")),
    getByText: name => loc(entries.filter(x => name.test(x.text))),
    waitForTimeout: async () => {},
  };
}
assert.equal((await findJobsControl(fakePage([{role:"button",text:"ATUALIZAR DADOS",id:"upper"}]),"Atualizar Dados")).id,"upper");
assert.equal((await findJobsControl(fakePage([{role:"link",text:" Atualizar   Dados ",id:"link"}]),"Atualizar Dados")).id,"link");
assert.equal((await findJobsControl(fakePage([{role:"button",text:"EXCEL",visible:false,id:"hidden"},{role:"other",text:"Excel",id:"text"}]),"Excel")).id,"text");
console.log("BBC+ controles: regressões de capitalização, link e texto aprovadas.");


import { assemblyDateKey, compareAssemblyVersion, canReuseAssembly, latestAssemblyRow } from "../dist/assemblyFreshness.js";
const saved = { dataAssembleia:"25/11/2026", assembleia:"016", maiorPct:0.7, menorPct:0.4, medianaPct:0.55, qtdeContemplados:50, updatedAt:"2026-11-26T12:00:00Z" };
assert.equal(canReuseAssembly({dataAssembleia:"25/11/2026",assembleia:"16"},saved),true);
assert.equal(canReuseAssembly({dataAssembleia:"25/12/2026",assembleia:"017"},saved),false);
assert.equal(canReuseAssembly({dataAssembleia:"25/11/2026",assembleia:"017"},saved),false);
assert.equal(canReuseAssembly(saved,{...saved,menorPct:undefined}),false);
assert.equal(compareAssemblyVersion({dataAssembleia:"25/10/2026",assembleia:"015"},saved),-1);
assert.equal(assemblyDateKey("31/11/2026"),null);
assert.equal(assemblyDateKey("25/11/2026"),assemblyDateKey("2026-11-25"));
assert.deepEqual(latestAssemblyRow([["001800","099","26/12/2026","1","50","40"],["001765","016","25/11/2026","50","70","40"],["1765","015","25/10/2026","49","60","30"]],"001765"),["001765","016","25/11/2026","50","70","40"]);
assert.equal(latestAssemblyRow([["001800","099","26/12/2026","1","50","40"]],"001765"),null);
console.log("BB: comparação de data, número, integridade e seleção da assembleia aprovadas.");


import { AssemblySession } from "../dist/assemblySession.js";
let opened=0, closed=0;
const session=new AssemblySession(async()=>({id:++opened}),async()=>{closed++});
assert.deepEqual(await session.acquire(async()=>{}),{item:{id:1},reused:false});
assert.deepEqual(await session.acquire(async()=>{}),{item:{id:1},reused:true});
assert.deepEqual(await session.acquire(async()=>{throw Error("expired")}),{item:{id:2},reused:false});
assert.equal(closed,1);
assert.deepEqual(session.stats,{logins:2,reuses:1,resets:1});
await session.reset(true);
assert.equal(closed,2);
assert.deepEqual(await session.acquire(async()=>{}),{item:{id:3},reused:false});
await session.reset();
await session.reset();
assert.equal(closed,3);
assert.deepEqual(session.stats,{logins:3,reuses:1,resets:2});
console.log("BB: reutilização, recuperação de sessão e encerramento aprovados.");

import {jobsFailureReason,jobsStage} from "../dist/jobsPortal.js";
assert.equal(jobsFailureReason(Error("page.goto: Timeout 90000ms exceeded")),"tempo limite de carregamento excedido");
assert.equal(jobsFailureReason(Error("HTTP 403")),"acesso recusado ou limitado pelo portal");
assert.equal(jobsFailureReason(Error("Credenciais recusadas.")),"credenciais recusadas");
assert.equal(await jobsStage("abrir_portal",async()=>123),123);
await assert.rejects(()=>jobsStage("aguardar_autenticacao",async()=>{throw Error("Timeout secret value");}),e=>e.message==="BBC_STAGE:aguardar_autenticacao: tempo limite de carregamento excedido");
assert.equal((await findJobsControl(fakePage([{role:"button",text:"Excel (XLSX)",id:"literal"}]),"Excel (XLSX)")).id,"literal");

import { openJobsPortal, openJobsSalesPage } from "../dist/jobsPortal.js";
const portal = new URL("https://jobs.consorcios.app/");
const sales = new URL("https://jobs.consorcios.app/cartas?adm=BBC");
const denied = async status => ({status:()=>status});
await openJobsPortal({
  url:()=>portal.href,
  goto:async (href,opts)=>{assert.equal(href,portal.href);assert.equal(opts.waitUntil,"commit");return denied(200);},
},portal);
await assert.rejects(()=>openJobsPortal({url:()=>portal.href,goto:async()=>denied(403)},portal),/HTTP 403/);
await assert.rejects(()=>openJobsPortal({url:()=>"https://example.invalid",goto:async()=>denied(200)},portal),/Destino inesperado/);
let observed=portal.href, navigated=false;
const tablePage=fakePage([{role:"button",text:"Todos",id:"all"}]);
const baseRole=tablePage.getByRole;
tablePage.getByRole=(role,opts)=>{
  const loc=baseRole(role,opts);
  return role==="link" ? {...loc,first:()=>({waitFor:async()=>{},getAttribute:async()=>"/cartas/"})} : loc;
};
tablePage.url=()=>observed;
tablePage.goto=async (href,opts)=>{
  assert.equal(new URL(href).pathname,"/cartas/");
  assert.equal(opts.waitUntil,"commit");
  navigated=true;observed=href;return denied(200);
};
await openJobsSalesPage(tablePage,portal.hostname);
assert(navigated);
await openJobsSalesPage(tablePage,portal.hostname);
await assert.rejects(()=>openJobsSalesPage({...tablePage,url:()=>"https://example.invalid"},portal.hostname),/Destino inesperado/);
await assert.rejects(()=>openJobsSalesPage({...tablePage,url:()=>portal.href,getByRole:()=>({first:()=>({waitFor:async()=>{},getAttribute:async()=>"/cartas?adm=OTHER"})})},portal.hostname),/Destino inesperado/);
console.log("BBC+: navegação pelo link real e validação de origem e administradora aprovadas.");

// All diagnostic labels must preserve rejection of invalid data without logging worksheet values.
const diagnosticCases = [
  [fixture,8,"CONTAGEM_DIVERGENTE","portal=8 xlsx=7"],
  [fixture.slice(1),6,"SEGMENTO_AUSENTE","categorias_presentes=6 categorias_esperadas=7"],
  [[...fixture,fixture[0].map((v,i)=>i===5?"SECRET_COLLISION":v)],8,"DUPLICADO_DIVERGENTE",""],
  [fixture.map((r,i)=>i===0?r.map((v,j)=>j===3?"SECRET_SEGMENT":v):r),7,"SEGMENTO_DESCONHECIDO",""],
  [fixture.map((r,i)=>i===0?r.map((v,j)=>j===9?"CONFIDENTIAL_CELL":v):r),7,"NUMERO_INVALIDO","campo=crédito tipo=string"],
  [fixture.map((r,i)=>i===0?r.map((v,j)=>j===0?0.5:v):r),7,"INTEIRO_INVALIDO","campo=grupo"],
  [fixture.map((r,i)=>i===0?r.map((v,j)=>j===5?"":v):r),7,"BEM_REF_AUSENTE",""],
  [fixture.map((r,i)=>i===0?r.slice(0,14):r),7,"LINHA_INVALIDA","colunas=14"],
];
for (const [data,count,code,detail] of diagnosticCases) {
  const output=[]; const original=console.log;
  console.log=(...args)=>output.push(args.join(" "));
  try { await assert.rejects(()=>jobsStage("validar_excel",async()=>parseJobsRows(data,count)),/BBC_STAGE:validar_excel:/); }
  finally { console.log=original; }
  assert(output.some(line=>line.includes("validacao="+code)&&line.includes(detail)),code);
  for (const secret of ["SECRET_COLLISION","SECRET_SEGMENT","CONFIDENTIAL_CELL"]) assert(!output.join(" ").includes(secret));
}
console.log("BB: deduplicação exata e bloqueio de conflitos, contagem e demais validações aprovados.");
