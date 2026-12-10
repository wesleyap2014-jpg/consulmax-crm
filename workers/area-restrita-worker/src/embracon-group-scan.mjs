import fs from "node:fs/promises";
import path from "node:path";
import { SEGMENTS,norm,parseGroupText,consolidate } from "./embracon-group-model.mjs";
import { isConvertPortal } from "./embracon-portal-state.mjs";
const SIM="https://www.convertmais.com.br/AdminConvertMais/ConvertMaisWeb/simulacao/";
const clean=s=>String(s??"").replace(/\s+/g," ").trim();
const escape=s=>s.replace(/[.*+?^$\x7b\x7d()|[\]\\]/g,"\\$&");
function exact(s) {return new RegExp("^\\s*"+escape(s).replace(/ /g,"\\s+")+"\\s*$","i");}
async function visible(locator) {
  for(let i=0;i<await locator.count();i++) if(await locator.nth(i).isVisible().catch(()=>false)) return locator.nth(i);
  return null;
}
async function clickText(page,label) {
  const rx=exact(label);
  await page.getByText(rx).first().waitFor({state:"attached",timeout:12000}).catch(()=>null);
  const target=await visible(page.getByRole("button",{name:rx}).or(page.getByRole("link",{name:rx})).or(page.getByText(rx)));
  if(!target) throw Error("Controle ausente: "+label);
  await target.click({timeout:10000});
}
function assertRoute(page,route){
  const u=new URL(page.url());
  if(!isConvertPortal(u.href)||!route.test(u.pathname)) throw Error("Tela Convert+ inesperada; consulta interrompida.");
}
async function waitRoute(page,route){
  await page.waitForURL(u=>isConvertPortal(u.href)&&route.test(u.pathname),{timeout:25000});
  assertRoute(page,route);
}
async function selectOption(page,placeholder,wanted){
  const targetNorm=norm(wanted);
  for(const select of await page.locator("select").all()) {
    if(!await select.isVisible()) continue;
    const options=await select.locator("option").evaluateAll(els=>els.map(e=>({label:e.textContent,value:e.value,disabled:e.disabled})));
    if(!options.some(o=>norm(o.label)===norm(placeholder))) continue;
    const choice=options.find(o=>norm(o.label)===targetNorm&&!o.disabled);
    if(!choice) throw Error("Opção não encontrada: "+wanted);
    await select.selectOption(choice.value);
    return;
  }
  await clickText(page,placeholder);
  const choice=await visible(page.getByText(exact(wanted)).or(page.getByRole("option",{name:exact(wanted)})));
  if(!choice) {
    // Accent differences between portal labels and the configured reference are allowed; no fuzzy selection.
    const list=page.locator('[role="option"],li,option,button,a,span,div');
    const matches=await list.evaluateAll((els,n)=>els.map((e,i)=>({i,t:(e.innerText||e.textContent||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/\s+/g," ").trim().toUpperCase()})).filter(e=>e.t===n).map(e=>e.i),targetNorm);
    for(const i of matches){const el=list.nth(i);if(await el.isVisible()){await el.click({timeout:10000});return;}}
    throw Error("Opção não encontrada: "+wanted);
  }
  await choice.click({timeout:10000});
}
async function settle(page){
  await page.waitForLoadState("domcontentloaded").catch(()=>null);
  await page.waitForTimeout(900);
}
async function openSearch(page,cfg){
  await page.goto(SIM,{waitUntil:"domcontentloaded",timeout:35000});
  await page.getByText(exact("Bem desejado")).first().waitFor({timeout:25000});
  assertRoute(page,/\/simulacao\/?$/i);
  await clickText(page,cfg.label);
  await selectOption(page,"Selecione uma tabela",cfg.table);
  await selectOption(page,"Selecione uma lista de preço","Tabelas Nacionais");
  await settle(page);
  // Keep the full default credit range. Discover the portal's complete list of terms.
  await clickText(page,"Prazo");
  await settle(page);
  const all=await visible(page.getByText(exact("Todos os prazos")));
  if(!all) throw Error("Controle Todos os prazos indisponível.");
  // Initial discovery uses the full term range; every rendered plan is visited, not just the first credit.
  const checkbox=await visible(page.getByRole("checkbox",{name:exact("Todos os prazos")}));
  if(checkbox) {if(!await checkbox.isChecked()) await checkbox.check();}
  else await all.click({timeout:10000});
  await clickText(page,"Encontrar Grupo");
  await waitRoute(page,/\/simulacao\/condicoes\/?$/i);
  await page.getByText(exact("Planos encontrados")).first().waitFor({timeout:20000});
}
async function planCards(page) {
  return page.locator("body").evaluate(body=>{
    const text=e=>(e.innerText||"").replace(/\s+/g," ").trim();
    const valid=e=>{const t=text(e);return /PLANO\s+\d+\s*M\b/i.test(t)&&/CR[ÉE]DITO/i.test(t)&&/PRAZO/i.test(t)&&/PARCELA/i.test(t)&&(t.match(/R\$\s*[\d.,]+/g)||[]).length===2;};
    const cards=[...body.querySelectorAll("div,a,button,li,article,tr")].filter(e=>valid(e)&&![...e.children].some(valid)&&e.getBoundingClientRect().height>0);
    const result=[];
    for(const e of cards){
      const t=text(e);
      const credit=t.match(/CR[ÉE]DITO\s*(R\$\s*[\d.,]+)/i)?.[1];
      const term=t.match(/PRAZO\s*(\d+)\s*MESES?/i)?.[1];
      if(!credit||!term) continue;
      const key=t.toUpperCase();
      e.setAttribute("data-consulmax-plan",String(result.length));
      result.push({key,credit,term:Number(term),index:result.length});
    }
    return result;
  });
}
async function scanPageScroll(page,read) {
  const all=new Map();
  let unchanged=0;
  await page.evaluate(()=>window.scrollTo(0,0));
  for(let i=0;i<160;i++){
    for(const row of await read()) all.set(row.key,row);
    const pos=await page.evaluate(()=>({top:window.scrollY,height:document.documentElement.scrollHeight,viewport:innerHeight}));
    if(pos.top+pos.viewport>=pos.height-8) {unchanged++;if(unchanged>=3) return [...all.values()];}
    else unchanged=0;
    await page.evaluate(()=>window.scrollBy(0,Math.max(250,innerHeight*0.78)));
    await page.waitForTimeout(350);
  }
  throw Error("Rolagem não estabilizou; cobertura incompleta.");
}
async function openPlan(page,key) {
  await page.evaluate(()=>window.scrollTo(0,0));
  for(let i=0;i<160;i++){
    const match=(await planCards(page)).find(r=>r.key===key);
    if(match){await page.locator('[data-consulmax-plan="'+match.index+'"]').click({timeout:12000});await waitRoute(page,/\/grupos\/?$/i);return;}
    const end=await page.evaluate(()=>scrollY+innerHeight>=document.documentElement.scrollHeight-8);
    if(end) break;
    await page.evaluate(()=>scrollBy(0,Math.max(250,innerHeight*.78)));
    await page.waitForTimeout(300);
  }
  throw Error("Plano não reencontrado.");
}
async function groupText(page) {
  await page.getByText(/Selecione o grupo/i).first().waitFor({timeout:20000});
  // Expand only read-only detail controls; never click the group or continue the sale.
  await page.evaluate(()=>window.scrollTo(0,0));
  let endHits=0;
  for(let i=0;i<160;i++){
    const more=page.getByText(/^(?:mostrar|exibir|ver)\s+detalhes$/i);
    const locs=await more.all();
    for(const loc of locs) if(await loc.isVisible().catch(()=>false)) {await loc.click({timeout:5000});await page.waitForTimeout(150);}
    const pos=await page.evaluate(()=>({top:scrollY,height:document.documentElement.scrollHeight,viewport:innerHeight}));
    if(pos.top+pos.viewport>=pos.height-8){if(++endHits>=3) return await page.locator("body").innerText();}
    else endHits=0;
    await page.evaluate(()=>scrollBy(0,Math.max(250,innerHeight*.78)));
    await page.waitForTimeout(350);
  }
  throw Error("Lista de grupos não estabilizou.");
}
export async function scanConvertGroups(page,{dataDir,onProgress,deadline=Date.now()+35*60*1000}){
  const observations=[],segments=[];
  const output=path.join(dataDir,"embracon-convert-groups.json");
  let report;
  async function save(){
    report={version:1,source:"convert+",generated_at:new Date().toISOString(),complete:segments.length===SEGMENTS.length&&segments.every(s=>s.status==="complete"),segments,groups:consolidate(observations)};
    // Deliberately read-only pilot. Absence cannot deactivate CRM records until coverage is validated against Newcon.
    await fs.writeFile(output+".tmp",JSON.stringify(report,null,2));await fs.rename(output+".tmp",output);
  }
  for(const cfg of SEGMENTS){
    const seg={segmento:cfg.segment,tabela:cfg.table,status:"running",plans:0,processed:0,terms:[],errors:[]};segments.push(seg);
    try{
      if(Date.now()>deadline) throw Error("Limite de tempo de varredura.");
      await onProgress("Consultando "+cfg.label+" · "+cfg.table);
      await openSearch(page,cfg);
      const plans=await scanPageScroll(page,()=>planCards(page));
      if(!plans.length) throw Error("Nenhum plano reconhecido.");
      seg.plans=plans.length;
      seg.terms=[...new Set(plans.map(p=>p.term))].sort((a,b)=>a-b);
      for(const plan of plans){
        if(Date.now()>deadline) throw Error("Limite de tempo de varredura.");
        await onProgress(cfg.label+" · plano "+(seg.processed+1)+"/"+seg.plans+" · "+consolidate(observations).length+" grupos encontrados");
        await openPlan(page,plan.key);
        const txt=await groupText(page);
        const rows=parseGroupText(txt,cfg.segment,cfg.table);
        observations.push(...rows);seg.processed++;
        await save();
        if(seg.processed<plans.length){
          await page.goBack({waitUntil:"domcontentloaded",timeout:25000});
          await waitRoute(page,/\/simulacao\/condicoes\/?$/i);
          await page.getByText(exact("Planos encontrados")).first().waitFor({timeout:20000});
        }
      }
      seg.status="complete";
    }catch(error){
      // No URLs, page contents or credentials in diagnostic messages.
      const msg=String(error?.message||"");
      seg.errors.push(/^(Controle ausente|Opção não encontrada|Detalhes incompletos|Grupo sem seção|Nenhum grupo|Nenhum plano|Rolagem não|Lista de grupos|Plano não|Limite de tempo|Tela Convert|Percentual Convert)/.test(msg)?msg.slice(0,180):"Falha de navegação ou leitura do segmento.");
      seg.status="error";
    }
    await save();
    if(Date.now()>deadline) break;
  }
  return report;
}
