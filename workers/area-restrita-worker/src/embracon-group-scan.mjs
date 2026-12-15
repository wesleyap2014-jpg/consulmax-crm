import fs from "node:fs/promises";
import path from "node:path";
import { SEGMENTS,norm,creditNumber,pickCreditPlan,parseGroupDetails,consolidate } from "./embracon-group-model.mjs";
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
async function selectOption(page,placeholder,wanted,{singleFallback=false}={}){
  const targetNorm=norm(wanted),placeholderNorm=norm(placeholder);
  const started=Date.now(),deadline=started+22000;
  let opened=false,singleSince=0,singleValue=null,optionCount=0;
  while(Date.now()<deadline){
    assertRoute(page,/\/simulacao\/?$/i);
    let native=false;
    for(const select of await page.locator("select").all()){
      if(!await select.isVisible().catch(()=>false)) continue;
      const options=await select.locator("option").evaluateAll(els=>els.map(e=>({label:e.textContent,value:e.value,disabled:e.disabled})));
      if(!options.some(o=>norm(o.label)===placeholderNorm)) continue;
      native=true;
      const available=options.filter(o=>!o.disabled&&norm(o.label)!==placeholderNorm&&norm(o.label)&&o.value);
      optionCount=available.length;
      const choice=available.find(o=>norm(o.label)===targetNorm);
      if(await select.isEnabled()){
        if(choice){await select.selectOption(choice.value,{timeout:5000});return choice.label.trim();}
        // A uniquely available list can be used for discovery; never guess between multiple lists.
        if(singleFallback&&available.length===1){
          if(singleValue!==available[0].value){singleSince=Date.now();singleValue=available[0].value;}
          if(Date.now()-singleSince>=2500&&Date.now()-started>=4000){
            await select.selectOption(available[0].value,{timeout:5000});
            return available[0].label.trim();
          }
        }else{singleValue=null;singleSince=0;}
      }
      break;
    }
    if(!native){
      if(!opened){
        const control=await visible(page.getByRole("combobox",{name:exact(placeholder)}).or(page.getByText(exact(placeholder))));
        if(control&&await control.isEnabled().catch(()=>false)){
          await control.click({timeout:1500}).then(()=>{opened=true;}).catch(()=>null);
        }
      }
      if(opened){
        const choice=await visible(page.getByRole("option",{name:exact(wanted)}).or(page.getByText(exact(wanted))));
        if(choice){await choice.click({timeout:5000});return wanted;}
        const list=page.locator('[role="option"],li,option,button,a,span,div');
        const matches=await list.evaluateAll((els,n)=>els.map((e,i)=>({i,t:(e.innerText||e.textContent||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/\s+/g," ").trim().toUpperCase()})).filter(e=>e.t===n).map(e=>e.i),targetNorm);
        for(const i of matches){const el=list.nth(i);if(await el.isVisible()){await el.click({timeout:5000});return wanted;}}
        // Retry opening if a disabled custom dropdown ignored the first click.
        if(Date.now()-started>3000&&Date.now()%2000<300){
          const control=await visible(page.getByText(exact(placeholder)));
          if(control&&await control.getAttribute("aria-expanded")==="false") opened=false;
        }
      }
    }
    await page.waitForTimeout(300);
  }
  throw Error("Opção não encontrada: "+wanted+" (opções nativas disponíveis: "+optionCount+")");
}
async function settle(page){
  await page.waitForLoadState("domcontentloaded").catch(()=>null);
  await page.waitForTimeout(900);
}
// Scope slider/credit interaction to the corresponding simulation panel.
const SLIDERS='input[type="range"],[role="slider"],.noUi-handle,.ui-slider-handle,.slider-handle,.irs-handle';
async function panel(page,label,selector){
  const header=await visible(page.getByText(exact(label)));
  if(!header) throw Error("Controle ausente: "+label);
  async function locate(){
    const ancestors=header.locator("xpath=ancestor::*");
    for(let i=await ancestors.count()-1;i>=0;i--){
      const a=ancestors.nth(i);
      if(await a.locator(selector).count()&&!(await a.getByText(exact("Encontrar Grupo")).count())) return a;
    }
    return null;
  }
  let p=await locate();
  if(!p||!await visible(p.locator(selector))){
    await header.click({timeout:5000});await settle(page);p=await locate();
  }
  if(!p||!await visible(p.locator(selector))) throw Error("Controle ausente: "+label+" (painel)");
  return p;
}
async function selectSingleTerm(page,term){
  // The actual portal opens the Prazo accordion with the term ticks.
  const allLabel=page.getByText(exact("Todos os prazos"));
  if(!await visible(allLabel)){await clickText(page,"Prazo");await settle(page);}
  const p=await panel(page,"Prazo",SLIDERS+',input[type="checkbox"]');
  const check=await visible(p.getByRole("checkbox",{name:exact("Todos os prazos")}).or(p.locator('input[type="checkbox"]')));
  if(check&&await check.isChecked().catch(()=>false)) await check.uncheck({timeout:5000});
  // NEVER enable Todos os prazos. If custom UI exposes its state, fail closed.
  const custom=await visible(p.getByText(exact("Todos os prazos")));
  if(custom&&await custom.getAttribute("aria-checked")==="true") await custom.click({timeout:5000});
  const ticks=await p.getByText(exact(String(term))).all();
  const tick=await visible(p.getByText(exact(String(term))));
  const slider=await visible(p.locator(SLIDERS));
  // A current selection is shown as "<n> meses"; don't move a correctly selected slider.
  const selected=async()=>await visible(p.getByText(exact(term+" meses")))!==null;
  if(!await selected()){
    if(slider){
      const before=await slider.getAttribute("aria-valuenow").catch(()=>null);
      // Native/selectable sliders may use term values or an index. Use visible tick positions instead of guessing.
      if(tick){
        await tick.scrollIntoViewIfNeeded();
        const tb=await tick.boundingBox(),sb=await slider.boundingBox();
        if(tb&&sb){
          const x=tb.x+tb.width/2,y=sb.y+sb.height/2;
          await page.mouse.click(x,y);
        }
      }
      if(!await selected() && tick) await tick.click({timeout:5000}).catch(()=>null);
      if(!await selected() && before!==null){
        // Keyboard adjustment bounded to the observed set of term marks.
        for(let i=0;i<20;i++){
          if(await selected()) break;
          const value=Number(await slider.getAttribute("aria-valuenow"));
          if(value===term) break;
          if(!Number.isFinite(value)||value<15) break;
          await slider.press(value>term?"ArrowLeft":"ArrowRight").catch(()=>null);
        }
      }
    }else if(ticks.length) await ticks[0].click({timeout:5000});
  }
  await settle(page);
  if(!await selected() && Number(await slider?.getAttribute("aria-valuenow").catch(()=>null))!==term){
    // Exact plan term must still be verified after search; no plan of another term may be opened.
    if(!tick) throw Error("Prazo solicitado indisponível: "+term);
  }
  if(check&&await check.isChecked().catch(()=>false)) throw Error("Todos os prazos permaneceu marcado; consulta interrompida.");
}
async function setCreditMinimum(page,target){
  // Only used if the first listing has no exact target (e.g. a capped result list).
  const p=await panel(page,"Crédito / Parcela",SLIDERS+',input');
  const fields=await p.locator('input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="range"])').all();
  const money=[];
  for(const el of fields){
    if(!await el.isVisible().catch(()=>false)) continue;
    const n=creditNumber(await el.inputValue().catch(()=>""));
    if(Number.isFinite(n)&&n>0) money.push({el,n});
  }
  const labels=await p.getByText(/^R\$\s*[\d.,]+$/i).all();
  const displayed=[];
  for(const el of labels) if(await el.isVisible().catch(()=>false)){
    const n=creditNumber(await el.innerText().catch(()=>""));
    if(Number.isFinite(n)&&n>0) displayed.push(n);
  }
  const bounds=[...new Set([...money.map(m=>m.n),...displayed])].sort((a,b)=>a-b);
  if(bounds.length>=2&&(target<bounds[0]||target>bounds.at(-1))) return {outside:true,bounds:[bounds[0],bounds.at(-1)]};
  if(money.length===2&&await money[0].el.isEditable().catch(()=>false)){
    await money[0].el.fill(String(target)).catch(()=>null);
    await money[0].el.press("Tab").catch(()=>null);
    await settle(page);
    if(creditNumber(await money[0].el.inputValue().catch(()=>""))===target) return {outside:false,method:"minimum_input"};
  }
  const handles=[];
  for(const el of await p.locator(SLIDERS).all()) if(await el.isVisible().catch(()=>false)){
    const b=await el.boundingBox();if(b)handles.push({el,b});
  }
  handles.sort((a,b)=>a.b.x-b.b.x);
  // Prefer keyboard/native slider semantics. Never mutate the DOM or invoke a private portal API.
  if(handles.length>=2&&bounds.length>=2){
    const lower=handles[0].el;
    const lo=bounds[0],hi=bounds.at(-1);
    if(target===lo) return {outside:false,method:"minimum_already_selected"};
    const b0=handles[0].b,b1=handles.at(-1).b;
    const from=b0.x+b0.width/2,to=b1.x+b1.width/2,y=b0.y+b0.height/2;
    await lower.scrollIntoViewIfNeeded();
    const fresh0=await lower.boundingBox(),fresh1=await handles.at(-1).el.boundingBox();
    if(fresh0&&fresh1&&hi>lo){
      const x0=fresh0.x+fresh0.width/2,x1=fresh1.x+fresh1.width/2,yy=fresh0.y+fresh0.height/2;
      await page.mouse.move(x0,yy);await page.mouse.down();
      await page.mouse.move(x0+(x1-x0)*(target-lo)/(hi-lo),yy,{steps:12});
      await page.mouse.up();await settle(page);
      // Only an exact credit card from the resulting search will be accepted.
      return {outside:false,method:"minimum_slider"};
    }
  }
  throw Error("Controle ausente: ajuste da faixa de crédito");
}
async function openSearch(page,cfg,target=null){
  await page.goto(SIM,{waitUntil:"domcontentloaded",timeout:35000});
  await page.getByText(exact("Bem desejado")).first().waitFor({timeout:25000});
  assertRoute(page,/\/simulacao\/?$/i);
  await clickText(page,cfg.label);
  await selectOption(page,"Selecione uma tabela",cfg.table);
  await settle(page);
  const priceList=await selectOption(page,"Selecione uma lista de preço","Tabelas Nacionais",{singleFallback:true});
  await settle(page);
  let creditFilter=null;
  if(target!==null){
    creditFilter=await setCreditMinimum(page,target);
    if(creditFilter.outside) return {priceList,creditFilter,plans:[]};
  }
  await selectSingleTerm(page,cfg.term);
  await clickText(page,"Encontrar Grupo");
  await waitRoute(page,/\/simulacao\/condicoes\/?$/i);
  await page.getByText(exact("Planos encontrados")).first().waitFor({timeout:20000});
  const plans=await scanPageScroll(page,()=>planCards(page));
  // Fail closed if the term control was not actually honored.
  if(plans.some(p=>p.term!==cfg.term)) throw Error("Prazo incorreto na busca: esperado "+cfg.term+" meses.");
  return {priceList,creditFilter,plans};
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
// Dismiss only the specific connection failure modal, never a confirmation of sale.
async function dismissConnectionAlert(page){
  if(!isConvertPortal(page.url()))return false;
  const alert=await visible(page.getByText(exact("Falha de conexão")));
  if(!alert)return false;
  const ancestors=alert.locator("xpath=ancestor::*");
  for(let i=await ancestors.count()-1;i>=0;i--){
    const scope=ancestors.nth(i);
    if(!await visible(scope.getByText(exact("Atenção!"))))continue;
    const ok=scope.getByRole("button",{name:exact("OK")}).or(scope.getByText(exact("OK")));
    const button=await visible(ok);
    if(!button)continue;
    if(await scope.getByText(exact("Selecionar")).count()||await scope.getByText(exact("Encontrar Grupo")).count())break;
    await button.click({timeout:5000});
    await alert.waitFor({state:"hidden",timeout:5000});
    return true;
  }
  throw Error("Falha de conexão Convert+: comunicado não pôde ser fechado com segurança.");
}
async function checkConnection(page){
  if(await dismissConnectionAlert(page))throw Error("Falha de conexão Convert+: comunicado fechado; repetir consulta.");
}
async function groupText(page,cfg){
  await checkConnection(page);
  await page.getByText(/Selecione o grupo/i).first().waitFor({timeout:20000});
  await settle(page);
  await checkConnection(page);
  await page.evaluate(()=>window.scrollTo(0,0));
  const identified=new Map(),rows=new Map(),errors=[];
  let endHits=0,lastSignature="";
  for(let i=0;i<160;i++){
    await checkConnection(page);
    const data=parseGroupDetails(await page.locator("body").innerText(),cfg.segment,cfg.table);
    for(const item of data.identified){
      const key=item.grupo+"|"+String(item.bolsao);
      identified.set(key,item);
    }
    for(const row of data.rows)rows.set(JSON.stringify(row),row);
    const pos=await page.evaluate(()=>({top:scrollY,height:document.documentElement.scrollHeight,viewport:innerHeight}));
    const signature=identified.size+":"+pos.height;
    if(pos.top+pos.viewport>=pos.height-8&&signature===lastSignature){
      if(++endHits>=3)break;
    }else endHits=0;
    lastSignature=signature;
    await page.evaluate(()=>scrollBy(0,Math.max(250,innerHeight*.78)));
    await page.waitForTimeout(350);
  }
  await checkConnection(page);
  if(endHits<3)errors.push("Lista de grupos não estabilizou.");
  const found=[...identified.values()];
  const completeRows=[...rows.values()];
  return {rows:completeRows,identified:found,missing:found.filter(x=>x.missing.length&&!completeRows.some(r=>r.grupo===x.grupo)),errors};
}
function safeError(error){
  const msg=String(error?.message||"");
  if(/^(Controle ausente|Opção não encontrada|Detalhes incompletos|Grupo sem seção|Nenhum grupo|Nenhum plano|Rolagem não|Lista de grupos|Plano não|Limite de tempo|Tela Convert|Percentual Convert|Prazo solicitado|Prazo incorreto|Todos os prazos)/.test(msg))return msg.slice(0,180);
  if(/^Falha de conexão Convert\+/.test(msg))return msg.slice(0,180);
  if(/timeout/i.test(msg))return "Tempo limite de navegação ou leitura.";
  return "Falha de navegação ou leitura.";
}
export async function scanConvertGroups(page,{dataDir,onProgress,deadline=Date.now()+35*60*1000}){
  const observations=[],segments=[],identified=[];
  const output=path.join(dataDir,"embracon-convert-groups.json");
  let report;
  async function save(){
    const byNumber=new Map();
    for(const item of identified){
      let record=byNumber.get(item.grupo);
      if(!record){record={grupo:item.grupo,segmentos:[],observacoes:[]};byNumber.set(item.grupo,record);}
      if(!record.segmentos.includes(item.segmento))record.segmentos.push(item.segmento);
      const key=JSON.stringify(item);
      if(!record.observacoes.some(o=>JSON.stringify(o)===key))record.observacoes.push(item);
    }
    report={version:3,source:"convert+",strategy:"targeted_credit_single_term_no_details",bid_rules_source:"consulmax_segment_policy",prazo_maximo_source:"newcon_pending",generated_at:new Date().toISOString(),coverage_validated:false,complete:segments.length===SEGMENTS.length&&segments.every(s=>s.status==="complete"),segments,identified_groups:[...byNumber.values()].sort((a,b)=>a.grupo.localeCompare(b.grupo)),groups:consolidate(observations)};
    await fs.writeFile(output+".tmp",JSON.stringify(report,null,2));await fs.rename(output+".tmp",output);
  }
  for(const cfg of SEGMENTS){
    const seg={segmento:cfg.segment,tabela:cfg.table,status:"running",plans:0,processed:0,terms:[cfg.term],credits:cfg.credits,queries:[],errors:[]};segments.push(seg);
    // Try one broad listing at a single term, then narrow only when a target was not listed.
    let listing=null;
    for(const target of cfg.credits){
      const q={credit_requested:target,term:cfg.term,status:"running",attempts:0,connection_retries:0};seg.queries.push(q);
      for(let attempt=1;attempt<=3;attempt++){
      q.attempts=attempt;
      try{
        await checkConnection(page);
        if(Date.now()>deadline)throw Error("Limite de tempo de varredura.");
        await onProgress(cfg.label+" · "+cfg.term+" meses · "+(target===null?"crédito único":"R$ "+target.toLocaleString("pt-BR"))+" · "+consolidate(observations).length+" grupos completos");
        seg.stage="seleção de tabela, prazo único e crédito";
        if(!listing){
          listing=await openSearch(page,cfg);
          seg.price_list=listing.priceList;seg.plans=listing.plans.length;
        }
        let plan=pickCreditPlan(listing.plans,cfg.term,target);
        if(!plan&&target!==null){
          // Search results can be capped. Do not declare a credit missing until a targeted search.
          listing=await openSearch(page,cfg,target);
          seg.price_list=listing.priceList;
          q.credit_filter=listing.creditFilter;
          if(listing.creditFilter?.outside){
            if(cfg.optionalCredits?.includes(target)){q.status="optional_unavailable";listing=null;await save();break;}
            throw Error("Nenhum plano: crédito fora dos limites disponíveis.");
          }
          plan=pickCreditPlan(listing.plans,cfg.term,target);
        }
        if(!plan){
          if(cfg.optionalCredits?.includes(target)&&listing.creditFilter?.outside){q.status="optional_unavailable";listing=null;await save();break;}
          throw Error("Nenhum plano reconhecido para o crédito solicitado.");
        }
        q.credit_actual=creditNumber(plan.credit);
        seg.stage="abrir plano";
        await checkConnection(page);
        await openPlan(page,plan.key);
        await checkConnection(page);
        seg.stage="leitura dos grupos";
        const data=await groupText(page,cfg);
        for(const item of data.identified)identified.push({...item,credit_consultado:q.credit_actual,prazo_consultado:cfg.term});
        observations.push(...data.rows);
        q.identified=data.identified.length;q.complete_groups=data.rows.length;q.missing=data.missing.map(x=>({grupo:x.grupo,fields:x.missing}));q.errors=data.errors;
        q.status=data.identified.length&&data.rows.length&&!data.missing.length&&!data.errors.length?"complete":"partial";
        if(!data.identified.length)q.errors.push("Nenhum grupo identificado na página.");
        seg.processed++;
        await save();
        // Reuse the listing for the next target if browser history restores it reliably.
        await page.goBack({waitUntil:"domcontentloaded",timeout:25000}).then(async()=>{
          await waitRoute(page,/\/simulacao\/condicoes\/?$/i);
          await page.getByText(exact("Planos encontrados")).first().waitFor({timeout:20000});
          const plans=await scanPageScroll(page,()=>planCards(page));
          listing={...listing,plans};
        }).catch(()=>{listing=null;});
        break;
      }catch(error){
        let connection=/^Falha de conexão Convert\+/.test(String(error?.message||""));
        try{if(await dismissConnectionAlert(page))connection=true;}catch{connection=true;}
        listing=null;
        if(connection&&attempt<3&&Date.now()<deadline){
          q.connection_retries++;
          await onProgress(cfg.label+" · falha de conexão · nova tentativa "+(attempt+1)+"/3");
          await save();
          await page.waitForTimeout(attempt*2000);
          continue;
        }
        q.status="error";q.errors=[connection?"Falha de conexão Convert+: consulta não confirmada.":safeError(error)];
        break;
      }
      }
      await save();
    }
    seg.status=seg.queries.length===cfg.credits.length&&seg.queries.every(q=>q.status==="complete"||q.status==="optional_unavailable")?"complete":"error";
    seg.errors=seg.queries.flatMap(q=>q.errors??[]);
    seg.stage="concluído";
    await save();
    if(Date.now()>deadline)break;
  }
  return report;
}
