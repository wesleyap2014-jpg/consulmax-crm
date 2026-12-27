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
  const menu=page.getByRole("link",{name:/^\s*Tabela de Vendas\s*$/i}).first();
  const href=await menu.getAttribute("href");
  const destination=new URL(href || "",page.url());
  if(destination.origin!==url.origin || destination.pathname.replace(/\/$/,"")!=="/cartas") throw Error("Destino inesperado");
  await page.goto(destination.href,{waitUntil:"commit",timeout:45000});
  await state("após navegação direta");
  for(const ms of [3000,7000,15000]) { await page.waitForTimeout(ms); await state("após menu"); }
} catch(e) {
  console.error("[bb-probe] falha",String(e?.name||"Error"));
  process.exitCode=1;
} finally { await browser.close(); }
