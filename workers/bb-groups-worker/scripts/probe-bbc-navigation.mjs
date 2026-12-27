import { chromium } from "playwright";
const url = new URL(process.env.BB_ROBOT_PORTAL_URL || "");
if (url.protocol !== "https:" || url.hostname !== "jobs.consorcios.app") throw Error("Portal não autorizado");
const browser = await chromium.launch({headless:true,args:["--no-sandbox"]});
try {
  const context=await browser.newContext({locale:"pt-BR",acceptDownloads:true});
  const page=await context.newPage();
  function route(p) {
    try { const u=new URL(p.url()); return {host:u.hostname,path:u.pathname,bbc:u.searchParams.get("adm")==="BBC"}; }
    catch { return {}; }
  }
  async function state(label) {
    const pages=[];
    for(const p of context.pages()) {
      const controls={};
      for(const label of ["Tabela de Vendas","Todos","Atualizar Dados","Excel","Entrar"])
        controls[label]=await p.getByText(new RegExp("^\\s*"+label+"\\s*$","i")).first().isVisible().catch(()=>false);
      pages.push({...route(p),controls});
    }
    console.log("[bb-probe]",label,JSON.stringify(pages));
  }
  page.on("requestfailed",r=>{
    if(r.isNavigationRequest()) console.log("[bb-probe] navegação falhou",String(r.failure()?.errorText||"").replace(/[^A-Z0-9_:.-]/gi,"").slice(0,100));
  });
  page.on("response",r=>{
    if(r.request().isNavigationRequest()) console.log("[bb-probe] HTTP",r.status());
  });
  await page.goto(url.href,{waitUntil:"commit",timeout:90000});
  const cpf=page.getByPlaceholder(/^\s*CPF\s*$/i).or(page.getByLabel(/^\s*CPF\s*$/i)).first();
  const senha=page.getByPlaceholder(/^\s*Senha\s*$/i).or(page.getByLabel(/^\s*Senha\s*$/i)).first();
  await cpf.fill(process.env.BB_ROBOT_USERNAME || "",{timeout:90000});
  await senha.fill(process.env.BB_ROBOT_PASSWORD || "");
  await page.getByRole("button",{name:/^entrar/i}).click({noWaitAfter:true});
  await page.waitForTimeout(5000);
  await state("após login");
  const name=/^\s*Tabela de Vendas\s*$/i;
  const candidates=[page.getByRole("button",{name}),page.getByRole("link",{name}),page.locator("button,a,[role=button]").filter({hasText:name}),page.getByText(name)];
  for(let i=0;i<candidates.length;i++){
    const loc=candidates[i];
    for(let k=0;k<Math.min(await loc.count(),5);k++){
      const el=loc.nth(k);
      const info=await el.evaluate(e=>({tag:e.tagName,role:e.getAttribute("role"),href:(e.getAttribute("href")||"").split("?")[0].slice(0,120),cls:String(e.className).slice(0,140)})).catch(()=>({}));
      console.log("[bb-probe] menu",i,k,JSON.stringify(info),"visible",await el.isVisible());
    }
  }
  let clicked=false;
  for(const loc of candidates){
    for(const el of await loc.all()){
      if(!await el.isVisible().catch(()=>false))continue;
      try { await el.click({noWaitAfter:true,timeout:5000}); clicked=true; break; }
      catch(e){console.log("[bb-probe] clique falhou",String(e.message).split("\n").filter(l=>/intercept|visible|stable|timeout|scroll/i.test(l)).slice(0,5).join(" ").slice(0,400));}
    }
    if(clicked)break;
  }
  await state("clique="+clicked);
  for(const ms of [3000,7000,15000]) { await page.waitForTimeout(ms); await state("após menu"); }
} catch(e) {
  console.error("[bb-probe] falha",String(e?.name||"Error"));
  process.exitCode=1;
} finally { await browser.close(); }
