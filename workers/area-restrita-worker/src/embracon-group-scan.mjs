import fs from "node:fs/promises";
import path from "node:path";
import { SEGMENTS,norm,commercialPriceList,commercialOptionState,creditNumber,creditInputVariants,confirmedCreditRange,creditWindow,pickCreditPlan,parseGroupDetails,consolidate } from "./embracon-group-model.mjs";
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
// Do not report session IDs, query strings, HTML, screenshots or raw page text.
function routeKind(page){
  try{
    const u=new URL(page.url());
    if(!isConvertPortal(u.href))return "fora_convert";
    if(/\/simulacao\/condicoes\/?$/i.test(u.pathname))return "planos";
    if(/\/grupos\/?$/i.test(u.pathname))return "grupos";
    if(/\/simulacao\/?$/i.test(u.pathname))return "formulario";
    if(/\/simulacao(?:\/[^/]+)*\/?$/i.test(u.pathname))return "outra_rota_simulacao";
    return "outra_rota_convert";
  }catch{return "rota_indisponivel";}
}
const noopTrace=async()=>{};
async function traceStep(trace,name,fn){
  await trace(name,"running");
  try{const result=await fn();await trace(name,"done");return result;}
  catch(error){await trace(name,"error",{error:safeError(error)});throw error;}
}
async function nativeOptionControl(page,placeholder,wanted){
  const candidates=[];
  for(const select of await page.locator("select").all()){
    const options=await select.locator("option").evaluateAll(els=>els.map(e=>({label:e.textContent,value:e.value,disabled:e.disabled,selected:e.selected})));
    const state=commercialOptionState(options,placeholder,wanted);
    if(state.recognized)candidates.push({select,state,visible:await select.isVisible().catch(()=>false)});
  }
  // Hidden native selects can be the authoritative value of an enhanced dropdown.
  // Prefer one visible control, otherwise one uniquely identified hidden control.
  const shown=candidates.filter(x=>x.visible);
  if(shown.length===1)return shown[0];
  if(!shown.length&&candidates.length===1)return candidates[0];
  return null;
}
async function openOptionPanel(page,select){
  const ancestors=select.locator("xpath=ancestor::*");
  for(let i=await ancestors.count()-1;i>=0;i--){
    const p=ancestors.nth(i);
    if(await p.getByText(exact("Encontrar Grupo")).count())break;
    const header=p.locator("span.header-title");
    if(await header.count()===1&&await header.isVisible()){
      // Only expand a panel if its control and any associated visual widget are hidden.
      if(!await select.isVisible()&&!await visible(p.locator('[role="combobox"],.select2-selection,.chosen-single,.bootstrap-select button'))) {
        await header.click({timeout:5000});await settle(page);
      }
      break;
    }
  }
}
async function selectedOption(page,placeholder,wanted){
  const native=await nativeOptionControl(page,placeholder,wanted);
  if(native)return native.state.selected;
  // In a custom-only control, accept a visible selected label, not an open option.
  const candidates=page.getByText(exact(wanted));
  for(const el of await candidates.all()){
    if(!await el.isVisible().catch(()=>false))continue;
    const selected=await el.evaluate(e=>!e.closest('[role="option"],[role="listbox"],option,.select2-results,.dropdown-menu')&&
      !!e.closest('[role="combobox"],.select2-selection,.chosen-single,.bootstrap-select,.form-control'));
    if(selected)return true;
  }
  return false;
}
async function selectOption(page,placeholder,wanted,{trace=noopTrace,reselect=false,timeout=22000}={}){
  const targetNorm=norm(wanted),started=Date.now(),deadline=started+timeout;
  let opened=false,expanded=false,optionCount=0,controlSeen=false;
  while(Date.now()<deadline){
    assertRoute(page,FORM_ROUTE);
    await checkConnection(page);
    const native=await nativeOptionControl(page,placeholder,wanted);
    if(native){
      controlSeen=true;optionCount=native.state.availableCount;
      if(native.state.selected&&!reselect){
        await trace("opcao_confirmada","done",{control:placeholder,method:native.visible?"native_visible":"native_hidden",count:optionCount});
        return wanted;
      }
      if(!native.visible&&!expanded){
        expanded=true;await openOptionPanel(page,native.select);
        continue;
      }
      if(native.state.choice&&await native.select.isEnabled()){
        // Playwright selects the actual native option and dispatches input/change,
        // including enhanced controls where the native select is visually hidden.
        await native.select.selectOption({value:native.state.choice.value},{timeout:5000,force:!native.visible});
        await settle(page);
        if(await selectedOption(page,placeholder,wanted)){
          await trace("opcao_confirmada","done",{control:placeholder,method:native.visible?"native_select":"enhanced_native_select",count:optionCount});
          return wanted;
        }
      }
    }else{
      if(!reselect&&await selectedOption(page,placeholder,wanted))return wanted;
      if(!opened){
        const control=await visible(page.getByRole("combobox",{name:exact(placeholder)}).or(page.getByText(exact(placeholder))));
        if(control&&await control.isEnabled().catch(()=>false)){
          controlSeen=true;
          await control.click({timeout:1500}).then(()=>{opened=true;}).catch(()=>null);
        }
      }
      if(opened){
        const choice=await visible(page.getByRole("option",{name:exact(wanted)}).or(page.locator('[role="listbox"],.select2-results,.dropdown-menu').getByText(exact(wanted))));
        // Legacy custom list may expose exact text without an ARIA role.
        const fallback=choice||await visible(page.getByText(exact(wanted)));
        if(fallback){
          await fallback.click({timeout:5000});await settle(page);
          if(await selectedOption(page,placeholder,wanted)){
            await trace("opcao_confirmada","done",{control:placeholder,method:"custom_dropdown"});
            return wanted;
          }
          opened=false;
        }
        const control=await visible(page.getByText(exact(placeholder)));
        if(control&&await control.getAttribute("aria-expanded")==="false")opened=false;
      }
    }
    await page.waitForTimeout(350);
  }
  await trace("opcao_nao_confirmada","error",{control:placeholder,count:optionCount,controlSeen});
  throw Error("Opção não encontrada: "+wanted+" (opções nativas disponíveis: "+optionCount+")");
}
async function ensureConfiguration(page,cfg,priceList,trace=noopTrace){
  assertRoute(page,FORM_ROUTE);
  await traceStep(trace,"confirmar_ou_restaurar_tabela",()=>selectOption(page,"Selecione uma tabela",cfg.table,{trace}));
  try{
    await traceStep(trace,"confirmar_ou_restaurar_lista",()=>selectOption(page,"Selecione uma lista de preço",priceList,{trace,timeout:15000}));
  }catch(error){
    if(/^Falha de conexão Convert\+/.test(String(error?.message||"")))throw error;
    // Reload dependent price options once by reselecting the SAME commercial table.
    await traceStep(trace,"recarregar_listas_da_tabela",()=>selectOption(page,"Selecione uma tabela",cfg.table,{trace,reselect:true}));
    await traceStep(trace,"restaurar_lista_apos_recarga",()=>selectOption(page,"Selecione uma lista de preço",priceList,{trace}));
  }
  await traceStep(trace,"validar_configuracao_comercial",async()=>{
    if(!await selectedOption(page,"Selecione uma tabela",cfg.table))throw Error("Configuração da simulação não preservada: tabela comercial.");
    if(!await selectedOption(page,"Selecione uma lista de preço",priceList))throw Error("Configuração da simulação não preservada: lista de preços.");
  });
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
// Selectors confirmed in Wesley's manual JSON capture. Do not click a generic ancestor.
const CREDIT_MIN='input#min-val[type="tel"]';
const CREDIT_MAX='input#max-val[type="tel"]';
const CREDIT_LOWER='.noUi-handle-lower[role="slider"]';
const CREDIT_UPPER='.noUi-handle-upper[role="slider"]';
async function creditPanel(page,trace=noopTrace){
  const header=page.locator("span.header-title").filter({hasText:exact("Crédito / Parcela")});
  if(await header.count()!==1)throw Error("Controle ausente: cabeçalho Crédito / Parcela.");
  const h=header.first();
  const ancestors=h.locator("xpath=ancestor::*");
  let p=null;
  for(let i=await ancestors.count()-1;i>=0;i--){
    const candidate=ancestors.nth(i);
    if(await candidate.locator(CREDIT_MIN).count()===1&&await candidate.locator(CREDIT_MAX).count()===1&&await candidate.locator(CREDIT_LOWER).count()===1&&await candidate.locator(CREDIT_UPPER).count()===1){p=candidate;break;}
  }
  if(!p)throw Error("Controle ausente: painel de crédito com campos confirmados.");
  const min=p.locator(CREDIT_MIN),max=p.locator(CREDIT_MAX),lower=p.locator(CREDIT_LOWER),upper=p.locator(CREDIT_UPPER);
  if(!await min.isVisible()||!await lower.isVisible()){
    await traceStep(trace,"abrir_painel_credito",async()=>{
      await h.scrollIntoViewIfNeeded();
      await h.click({timeout:5000});
      await min.waitFor({state:"visible",timeout:10000});
      await lower.waitFor({state:"visible",timeout:10000});
    });
  }
  await max.waitFor({state:"visible",timeout:5000});
  await upper.waitFor({state:"visible",timeout:5000});
  await checkConnection(page);
  const mode=p.locator('input[type="radio"][name="tipo"]');
  if(await mode.count()!==2||!await mode.first().isChecked())
    throw Error("Controle ausente: modo Crédito não confirmado.");
  return {p,min,max,lower,upper};
}
async function readCreditRange(c){
  const aria=async(el,name)=>{const v=await el.getAttribute(name);return v===null||v.trim()===""?NaN:Number(v);};
  return {
    min:creditNumber(await c.min.inputValue()),max:creditNumber(await c.max.inputValue()),
    sliderMin:await aria(c.lower,"aria-valuenow"),sliderMax:await aria(c.upper,"aria-valuenow"),
    allowedMin:await aria(c.lower,"aria-valuemin"),allowedMax:await aria(c.lower,"aria-valuemax")
  };
}
async function setCreditMinimum(page,target,trace=noopTrace){
  const c=await traceStep(trace,"localizar_painel_credito",()=>creditPanel(page,trace));
  const original=await readCreditRange(c);
  await trace("ler_limites_credito","done",original);
  if(!Number.isFinite(original.min)||!Number.isFinite(original.max)||original.max<original.min||
     !confirmedCreditRange(original,original.min,original.max))
    throw Error("Controle ausente: limites do crédito não sincronizados.");
  if(target>original.max||target<original.allowedMin)return {outside:true,bounds:[original.allowedMin,original.max]};
  const verified=async(method)=>{
    const now=await readCreditRange(c);
    const ok=confirmedCreditRange(now,target,original.max);
    await trace("verificar_credito_inicial",ok?"done":"pending",{method,actual:now,target});
    return ok?{outside:false,method,bounds:[now.min,now.max]}:null;
  };
  let confirmation=await verified("minimum_already_selected");
  if(confirmation)return confirmation;
  // Reproduce the real interaction: move the left handle, then edit the
  // masked monetary input if needed. Never change the upper bound.
  if(target>=original.sliderMin&&target<=original.sliderMax&&original.sliderMax>original.sliderMin){
    await traceStep(trace,"mover_slider_esquerdo",async()=>{
      await c.lower.scrollIntoViewIfNeeded();
      const b0=await c.lower.boundingBox(),b1=await c.upper.boundingBox();
      if(!b0||!b1)throw Error("Controle ausente: barra deslizante de crédito.");
      const x0=b0.x+b0.width/2,x1=b1.x+b1.width/2,y=b0.y+b0.height/2;
      await page.mouse.move(x0,y);await page.mouse.down();
      try{await page.mouse.move(x0+(x1-x0)*(target-original.sliderMin)/(original.sliderMax-original.sliderMin),y,{steps:20});}
      finally{await page.mouse.up();}
      await settle(page);
    });
    confirmation=await verified("minimum_slider");
    if(confirmation)return confirmation;
  }
  if(await c.min.isEditable()){
    const variants=creditInputVariants(target);
    // Real keystrokes for the mask, followed by focusout to commit the value.
    for(const value of [variants[2],variants[0],variants[1]]){
      await checkConnection(page);
      await c.min.click({timeout:4000});
      await c.min.press("ControlOrMeta+a");
      await c.min.press("Backspace");
      await c.min.pressSequentially(value,{delay:45});
      await c.max.click({timeout:4000});
      await settle(page);
      confirmation=await verified("minimum_masked_keyboard_focusout");
      if(confirmation)return confirmation;
      const state=await readCreditRange(c);
      if(state.max!==original.max||state.sliderMax!==original.max)
        throw Error("Crédito inicial não confirmado: limite superior alterado.");
    }
  }
  // noUiSlider supports keyboard increments. Use the observed ARIA state,
  // not a guessed step or synthetic mutation of the slider's internal API.
  for(let i=0;i<80;i++){
    await checkConnection(page);
    const before=await readCreditRange(c);
    if(!Number.isFinite(before.sliderMin)||before.sliderMax!==original.max)break;
    if(before.sliderMin===target)break;
    await c.lower.press(before.sliderMin>target?"ArrowLeft":"ArrowRight",{timeout:3000}).catch(()=>null);
    await page.waitForTimeout(120);
    confirmation=await verified("minimum_slider_keyboard");
    if(confirmation)return confirmation;
    const after=await readCreditRange(c);
    if(after.sliderMin===before.sliderMin||(before.sliderMin<target&&after.sliderMin>target)||(before.sliderMin>target&&after.sliderMin<target))break;
  }
  throw Error("Crédito inicial não confirmado: "+target+"; consulta não executada.");
}
// A restored form may be served at a subroute. Require the known form controls,
 // not an exact pathname alone; no login or unrelated Convert+ route is accepted.
const FORM_ROUTE=/\/simulacao(?:\/(?!condicoes(?:\/|$))[^/]+)*\/?$/i;
const PLANS_ROUTE=/\/simulacao\/condicoes\/?$/i;
async function screenMatches(page,route,heading){
  if(!isConvertPortal(page.url())||!route.test(new URL(page.url()).pathname))return false;
  if(!await visible(page.getByText(exact(heading))))return false;
  if(heading==="Bem desejado"&&!await visible(page.getByText(exact("Encontrar Grupo"))))return false;
  return true;
}
async function waitScreen(page,route,heading,timeout=12000){
  const until=Date.now()+timeout;
  while(Date.now()<until){
    await checkConnection(page);
    if(await screenMatches(page,route,heading))return true;
    await page.waitForTimeout(300);
  }
  return false;
}
async function returnScreen(page,route,heading,trace=noopTrace){
  await checkConnection(page);
  if(await screenMatches(page,route,heading))return;
  const from=routeKind(page);
  const rx=exact("Voltar");
  const button=await visible(page.getByRole("button",{name:rx}).or(page.getByRole("link",{name:rx})).or(page.getByText(rx)));
  await trace("localizar_voltar","done",{method:button?"portal":"historico",from});
  let clickFailed=false;
  if(button){
    await trace("acionar_voltar_portal","running");
    try{await button.click({timeout:6000,noWaitAfter:true});}
    catch{clickFailed=true;}
    await trace("acionar_voltar_portal",clickFailed?"error":"done",{route:routeKind(page)});
    if(await waitScreen(page,route,heading)){
      await trace("confirmar_tela_restaurada","done",{route:routeKind(page),method:"portal"});
      await settle(page);return;
    }
  }
  // History fallback is permitted only if we are still on the original screen,
  // to avoid accidentally going back twice after a slow or partial navigation.
  if(routeKind(page)===from&&isConvertPortal(page.url())){
    await trace("voltar_historico","running");
    await page.goBack({waitUntil:"domcontentloaded",timeout:12000}).catch(()=>null);
    if(await waitScreen(page,route,heading)){
      await trace("voltar_historico","done",{route:routeKind(page)});
      await trace("confirmar_tela_restaurada","done",{route:routeKind(page),method:"historico"});
      await settle(page);return;
    }
    await trace("voltar_historico","error",{route:routeKind(page)});
  }
  await trace("confirmar_tela_restaurada","error",{route:routeKind(page)});
  throw Error("Retorno à simulação não confirmado: "+routeKind(page)+".");
}
async function searchConfigured(page,cfg,priceList,target=null,trace=noopTrace){
  assertRoute(page,FORM_ROUTE);
  let creditFilter=null;
  if(target!==null){
    creditFilter=await traceStep(trace,"ajustar_credito_inicial",()=>setCreditMinimum(page,target,trace));
    if(creditFilter.outside)return {priceList,creditFilter,plans:[],window:null};
  }
  await traceStep(trace,"confirmar_prazo_unico",()=>selectSingleTerm(page,cfg.term));
  if(target!==null&&creditFilter&&!creditFilter.outside){
    // A term change could reset the credit filter; re-open the panel if needed and confirm again.
    const c=await creditPanel(page,trace);
    const current=await readCreditRange(c);
    const ok=confirmedCreditRange(current,target,creditFilter.bounds[1]);
    await trace("confirmar_credito_antes_da_busca",ok?"done":"error",current);
    if(!ok)throw Error("Crédito inicial não confirmado após seleção do prazo.");
  }
  await checkConnection(page);
  await traceStep(trace,"confirmar_configuracao_antes_da_busca",async()=>{
    if(!await selectedOption(page,"Selecione uma tabela",cfg.table)||!await selectedOption(page,"Selecione uma lista de preço",priceList))
      throw Error("Configuração da simulação não preservada antes da busca.");
  });
  await traceStep(trace,"acionar_encontrar_grupo",()=>clickText(page,"Encontrar Grupo"));
  await traceStep(trace,"aguardar_planos",async()=>{
    if(!await waitScreen(page,PLANS_ROUTE,"Planos encontrados",25000))throw Error("Nenhum plano: tela de resultados não confirmada.");
  });
  const plans=await traceStep(trace,"ler_listagem_planos",()=>scanPageScroll(page,()=>planCards(page)));
  if(plans.some(p=>p.term!==cfg.term))throw Error("Prazo incorreto na busca: esperado "+cfg.term+" meses.");
  return {priceList,creditFilter,plans,window:creditWindow(plans,cfg.term)};
}
async function openSearch(page,cfg,trace=noopTrace,target=null){
  await traceStep(trace,"abrir_formulario_novo",async()=>{
    await page.goto(SIM,{waitUntil:"domcontentloaded",timeout:35000});
    await page.getByText(exact("Bem desejado")).first().waitFor({timeout:25000});
    assertRoute(page,FORM_ROUTE);
  });
  await traceStep(trace,"selecionar_segmento",()=>clickText(page,cfg.label));
  const priceList=commercialPriceList(cfg.segment);
  await ensureConfiguration(page,cfg,priceList,trace);
  return searchConfigured(page,cfg,priceList,target,trace);
}
async function refineSearch(page,cfg,listing,target,trace=noopTrace){
  await traceStep(trace,"retornar_formulario",()=>returnScreen(page,FORM_ROUTE,"Bem desejado",trace));
  await ensureConfiguration(page,cfg,listing.priceList,trace);
  return searchConfigured(page,cfg,listing.priceList,target,trace);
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
    await checkConnection(page);
    for(const row of await read()) all.set(row.key,row);
    const pos=await page.evaluate(()=>({top:window.scrollY,height:document.documentElement.scrollHeight,viewport:innerHeight}));
    if(pos.top+pos.viewport>=pos.height-8) {unchanged++;if(unchanged>=3){await checkConnection(page);return [...all.values()];}}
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
  if(/^(Controle ausente|Opção não encontrada|Detalhes incompletos|Grupo sem seção|Nenhum grupo|Nenhum plano|Rolagem não|Lista de grupos|Plano não|Limite de tempo|Tela Convert|Percentual Convert|Prazo solicitado|Prazo incorreto|Todos os prazos|Crédito inicial não confirmado|Configuração da simulação não preservada|Retorno à simulação não confirmado)/.test(msg))return msg.slice(0,180);
  if(/^Falha de conexão Convert\+/.test(msg))return msg.slice(0,180);
  if(/timeout/i.test(msg))return "Tempo limite de navegação ou leitura.";
  return "Falha de navegação ou leitura.";
}
export async function diagnoseCreditRefine(page,{dataDir,onProgress}){
  const cfg=SEGMENTS.find(s=>s.segment==="imoveis");
  const target=600000;
  const output=path.join(dataDir,"embracon-convert-groups.json");
  const report={version:5,source:"convert+",mode:"diagnose_credit",segment:cfg.segment,table:cfg.table,term:cfg.term,target,complete:false,coverage_validated:false,segments:[],groups:[],steps:[],initial_window:null,refined_window:null,credit_filter:null};
  async function save(){
    await fs.writeFile(output+".tmp",JSON.stringify(report,null,2));await fs.rename(output+".tmp",output);
  }
  const trace=async(step,status,details={})=>{
    report.steps.push({step,status,route:routeKind(page),at:new Date().toISOString(),...details});
    await save();
    if(status==="running")await onProgress("Diagnóstico Imóvel R$ 600 mil · "+step.replace(/_/g," "));
  };
  try{
    await trace("iniciar_diagnostico","running");
    const listing=await traceStep(trace,"busca_inicial",()=>openSearch(page,cfg,trace));
    report.initial_window=listing.window;
    await trace("janela_inicial","done",{window:listing.window});
    // Reproduce the failing route, after visiting a real low-credit plan.
    const low=pickCreditPlan(listing.plans,cfg.term,200000);
    if(!low)throw Error("Nenhum plano reconhecido para o crédito de referência de 200000.");
    await traceStep(trace,"abrir_plano_200_mil",()=>openPlan(page,low.key));
    await traceStep(trace,"confirmar_grupos_200_mil",()=>groupText(page,cfg));
    await traceStep(trace,"retornar_lista_planos",()=>returnScreen(page,PLANS_ROUTE,"Planos encontrados",trace));
    const refined=await traceStep(trace,"pesquisar_credito_600_mil",()=>refineSearch(page,cfg,listing,target,trace));
    report.refined_window=refined.window;report.credit_filter=refined.creditFilter;
    await trace("janela_refinada","done",{window:refined.window});
    const plan=pickCreditPlan(refined.plans,cfg.term,target);
    if(!plan)throw Error("Nenhum plano reconhecido para o crédito solicitado.");
    await traceStep(trace,"abrir_plano_600_mil",()=>openPlan(page,plan.key));
    const data=await traceStep(trace,"ler_grupos_600_mil",()=>groupText(page,cfg));
    report.groups=consolidate(data.rows);
    report.complete=data.rows.length>0&&!data.errors.length&&!data.missing.length;
    report.groups_identified=data.identified.length;
    if(!report.complete)report.error="Leitura dos grupos do plano não concluída.";
    await trace("resultado",report.complete?"done":"error",{groups:report.groups.length});
  }catch(error){report.error=safeError(error);await trace("resultado","error",{error:report.error});}
  await save();return report;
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
    report={version:6,source:"convert+",strategy:"verified_commercial_restore_and_targeted_recovery",bid_rules_source:"consulmax_segment_policy",prazo_maximo_source:"newcon_pending",generated_at:new Date().toISOString(),coverage_validated:false,complete:segments.length===SEGMENTS.length&&segments.every(s=>s.status==="complete"),segments,identified_groups:[...byNumber.values()].sort((a,b)=>a.grupo.localeCompare(b.grupo)),groups:consolidate(observations)};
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
      const trace=async(step,status,details={})=>{
        (q.trace??=[]).push({step,status,attempt,route:routeKind(page),...details});
        await save();
        if(status==="running")await onProgress(cfg.label+" · "+step.replace(/_/g," "));
      };
      try{
        await checkConnection(page);
        if(Date.now()>deadline)throw Error("Limite de tempo de varredura.");
        await onProgress(cfg.label+" · "+cfg.term+" meses · "+(target===null?"crédito único":"R$ "+target.toLocaleString("pt-BR"))+" · "+consolidate(observations).length+" grupos completos");
        seg.stage="seleção de tabela, prazo único e crédito";
        if(!listing){
          // On recovery start with the exact target instead of another capped broad search.
          const directTarget=(attempt>1||target!==cfg.credits[0])?target:null;
          listing=await openSearch(page,cfg,trace,directTarget);
          seg.price_list=listing.priceList;seg.plans=listing.plans.length;
          if(directTarget!==null){q.credit_filter=listing.creditFilter;q.refined_window=listing.window;}
        }
        if(listing.creditFilter?.outside){
          if(cfg.optionalCredits?.includes(target)){q.status="optional_unavailable";listing=null;await save();break;}
          throw Error("Nenhum plano: crédito fora dos limites disponíveis.");
        }
        let plan=pickCreditPlan(listing.plans,cfg.term,target);
        if(!plan&&target!==null){
          // Search results can be capped. Do not declare a credit missing until a targeted search.
          q.previous_window=listing.window??creditWindow(listing.plans,cfg.term);
          seg.stage="retornar à simulação e ajustar crédito inicial";
          listing=await refineSearch(page,cfg,listing,target,trace);
          seg.price_list=listing.priceList;
          q.credit_filter=listing.creditFilter;
          q.refined_window=listing.window;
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
        if(target!==cfg.credits.at(-1)){
          try{
            await traceStep(trace,"retornar_lista_para_proximo_credito",()=>returnScreen(page,PLANS_ROUTE,"Planos encontrados",trace));
            const plans=await traceStep(trace,"reler_lista_para_proximo_credito",()=>scanPageScroll(page,()=>planCards(page)));
            listing={...listing,plans,window:creditWindow(plans,cfg.term)};
          }catch(error){
            q.return_error=safeError(error);
            listing=null;
            await trace("recuperar_proximo_credito_em_novo_formulario","pending",{error:q.return_error});
          }
        }
        break;
      }catch(error){
        let connection=/^Falha de conexão Convert\+/.test(String(error?.message||""));
        try{if(await dismissConnectionAlert(page))connection=true;}catch{connection=true;}
        listing=null;
        const reason=connection?"Falha de conexão Convert+: consulta não confirmada.":safeError(error);
        (q.attempt_errors??=[]).push({attempt,error:reason,stage:seg.stage});
        const recoverable=connection||/^(Opção não encontrada|Configuração da simulação não preservada|Retorno à simulação não confirmado|Controle ausente|Tempo limite de navegação|Falha de navegação|Crédito inicial não confirmado)/.test(reason);
        if(recoverable&&attempt<3&&Date.now()<deadline){
          if(connection)q.connection_retries++;
          await trace("nova_tentativa_formulario_novo","pending",{error:reason});
          await onProgress(cfg.label+" · recuperação da consulta · tentativa "+(attempt+1)+"/3");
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
