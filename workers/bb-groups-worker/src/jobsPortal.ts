import type { Page } from "playwright";
import { execFileSync } from "node:child_process";

const SEGMENTS = {
  AI: "auto_ipca", AU: "auto_fipe", EE: "outros_bens", TC: "pesados",
  MO: "motocicleta", "IM-180": "imoveis", "IM-240": "imoveis",
} as const;
type Sigla = keyof typeof SEGMENTS;
type Segment = typeof SEGMENTS[Sigla];

function required(name: string) {
  const value = process.env[name];
  if (!value) throw new Error("Secret ausente: " + name);
  return value;
}

// Diagnostic codes contain only fixed labels and aggregate counts, never worksheet values.
class JobsValidationError extends Error {
  constructor(message: string, readonly code: string, readonly safeDetail?: string) {
    super(message);
    this.name = "JobsValidationError";
  }
}
function validationError(message: string, code: string, safeDetail?: string): never {
  throw new JobsValidationError(message, code, safeDetail);
}

function numberCell(v: unknown, label: string, min = 0, max = Number.MAX_SAFE_INTEGER) {
  if (typeof v !== "number" || !Number.isFinite(v) || v < min || v > max)
    validationError("Valor inválido no Excel BBC+: " + label, "NUMERO_INVALIDO", "campo=" + label + " tipo=" + (v === null ? "null" : typeof v));
  return v;
}

function integerCell(v: unknown, label: string, min = 0, max = 99999999) {
  const n = numberCell(v, label, min, max);
  if (!Number.isInteger(n)) validationError("Inteiro esperado: " + label, "INTEIRO_INVALIDO", "campo=" + label);
  return n;
}

function dateCell(v: unknown) {
  if (v === null || v === "" || v === "NULL" || v === "---") return "---";
  if (typeof v === "string" && /^\d{2}\/\d{2}\/\d{4}$/.test(v)) return v;
  const n = integerCell(v, "data", 36526, 73050);
  const d = new Date(Date.UTC(1899, 11, 30) + n * 86400000);
  return d.toISOString().slice(0, 10).split("-").reverse().join("/");
}

export function parseJobsRows(data: unknown, expectedCount: number) {
  if (!Array.isArray(data) || !Number.isInteger(expectedCount) || expectedCount <= 0 || data.length !== expectedCount)
    validationError("Exportação BBC+ incompleta: quantidade de registros divergente do portal.", "CONTAGEM_DIVERGENTE", "portal=" + expectedCount + " xlsx=" + (Array.isArray(data) ? data.length : "não-array"));
  const seen = new Set<string>();
  const siglas = new Set<Sigla>();
  const rows = data.map((r: unknown[], index: number) => {
    if (!Array.isArray(r) || r.length !== 15) validationError("Linha BBC+ inválida: " + (index + 2), "LINHA_INVALIDA", "colunas=" + (Array.isArray(r) ? r.length : "não-array"));
    const sigla = String(r[3]).trim() as Sigla;
    if (!Object.prototype.hasOwnProperty.call(SEGMENTS, sigla)) validationError("Segmento BBC+ desconhecido.", "SEGMENTO_DESCONHECIDO");
    siglas.add(sigla);
    const grupo = String(integerCell(r[0], "grupo", 0, 999999)).padStart(6, "0");
    const bem = String(integerCell(r[4], "bem", 1)).padStart(5, "0");
    const prazo = integerCell(r[1], "prazo", 1, 1000);
    const bemRef = String(r[5] ?? "").trim();
    if (!bemRef) validationError("Bem de referência ausente", "BEM_REF_AUSENTE");
    const hint = bemRef.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
    const lanceFixoPcts = Array.from(new Set(Array.from(hint.matchAll(/\bFIXO\s*(\d+(?:[,.]\d+)?)\b/g), m => Number(m[1].replace(",", "."))).filter(n=>n>0&&n<=100)));
    const key = [sigla, grupo, bem, prazo, r[6], r[7], r[8], r[9], r[10]].join(":");
    if (seen.has(key)) validationError("Registro BBC+ duplicado.", "DUPLICADO");
    seen.add(key);
    return {
      grupo, segmento: SEGMENTS[sigla] as Segment, prazo,
      vagas: integerCell(r[2], "vagas"), bem, bemRef, portalSegment: sigla,
      taxaAdmPct: numberCell(r[6], "taxa administrativa", 0, 100) / 100,
      fundoReservaPct: numberCell(r[7], "fundo de reserva", 0, 100) / 100,
      seguroPct: numberCell(r[8], "seguro", 0, 100) / 100,
      credito: numberCell(r[9], "crédito", 0.01),
      parcela: numberCell(r[10], "parcela", 0.01),
      assembleia: dateCell(r[11]), vencimento: dateCell(r[12]),
      minContemplacaoPct: numberCell(r[13], "mínimo contemplação", 0, 100) / 100,
      parcelaFutura: numberCell(r[14], "parcela futura", 0.01),
      pageIndex: 0, venda: null, lanceFixoPcts,
      permiteLanceEmbutido: /\bEMBUTIDO\b/.test(hint), lanceHint: bemRef,
    };
  });
  // Fail closed rather than infer disappearance from a missing entire category.
  if (Object.keys(SEGMENTS).some(s => !siglas.has(s as Sigla)))
    validationError("Exportação BBC+ sem todos os sete segmentos esperados.", "SEGMENTO_AUSENTE", "categorias_presentes=" + siglas.size + " categorias_esperadas=" + Object.keys(SEGMENTS).length);
  return rows;
}
export type JobsRow = ReturnType<typeof parseJobsRows>[number];

// BBC+ may render controls as uppercase buttons, links, or text inside a clickable wrapper.
export async function findJobsControl(page: Page, label: string, timeout = 60000) {
  const escaped = label.replace(/[.*+?^$(){}|[\]\\]/g, "\\$&").trim().replace(/\s+/g, "\\s+");
  const name = new RegExp("^\\s*" + escaped + "\\s*$", "i");
  const candidates = [
    page.getByRole("button", { name }),
    page.getByRole("link", { name }),
    page.locator("button, a, [role=button]").filter({ hasText: name }),
    page.getByText(name),
  ];
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    for (const candidate of candidates) {
      const count = await candidate.count();
      for (let i = 0; i < count; i++) {
        const control = candidate.nth(i);
        if (await control.isVisible().catch(() => false) && await control.isEnabled().catch(() => false)) return control;
      }
    }
    await page.waitForTimeout(250);
  }
  const path = new URL(page.url()).pathname;
  const presence = await Promise.all(["Todos", "Atualizar Dados", "Excel"].map(async text =>
    ({ text, visible: await page.getByText(new RegExp("^\\s*" + text + "\\s*$", "i")).first().isVisible().catch(() => false) })));
  throw new Error("Controle BBC+ indisponível: " + label + " | rota: " + path + " | controles: " + JSON.stringify(presence));
}

async function clickJobsControl(page: Page, label: string) {
  const control = await findJobsControl(page, label);
  await control.click({ timeout: 30000 });
  console.log("[bb-jobs] Controle acionado: " + label);
}

export const JOBS_STAGES = [
  "abrir_portal","localizar_login","enviar_login","aguardar_autenticacao",
  "abrir_tabela","selecionar_todos","atualizar_tabela","aguardar_registros","baixar_excel","validar_excel"
] as const;
type JobsStage = typeof JOBS_STAGES[number];
export function jobsFailureReason(error:unknown):string {
  const msg=String((error as Error)?.message||error);
  if(/credenciais recusadas/i.test(msg))return "credenciais recusadas";
  if(/acesso recusado|HTTP (401|403|429)/i.test(msg))return "acesso recusado ou limitado pelo portal";
  if(/HTTP 5\d\d/i.test(msg))return "portal retornou erro de servidor";
  if(/destino inesperado|rota inesperada/i.test(msg))return "destino inesperado";
  if(/timeout|timed out|tempo limite/i.test(msg))return "tempo limite de carregamento excedido";
  if(/Exportação BBC\+|Excel BBC\+|registro|segmento|linha BBC\+|valor inválido/i.test(msg))return "exportação não passou na validação";
  if(/net::ERR|ECONN|ENOTFOUND/i.test(msg))return "falha de rede";
  return "controle ou resposta do portal não confirmado";
}
export async function jobsStage<T>(stage:JobsStage,fn:()=>Promise<T>):Promise<T>{
  const start=Date.now();
  console.log("[bb-jobs] etapa="+stage+" status=iniciada");
  try{
    const result=await fn();
    console.log("[bb-jobs] etapa="+stage+" status=ok ms="+(Date.now()-start));
    return result;
  }catch(error){
    const reason=jobsFailureReason(error);
    if(stage==="validar_excel" && error instanceof JobsValidationError){
      console.log("[bb-jobs] validacao="+error.code+(error.safeDetail ? " "+error.safeDetail : ""));
    }
    console.log("[bb-jobs] etapa="+stage+" status=falha causa="+reason+" ms="+(Date.now()-start));
    throw new Error("BBC_STAGE:"+stage+": "+reason);
  }
}
function assertJobsOrigin(page:Page,host:string){
  const u=new URL(page.url());
  if(u.hostname!==host||u.protocol!=="https:")throw Error("Destino inesperado no portal Jobs.");
}
function isSalesPage(u:URL,host:string){
  return u.protocol==="https:"&&u.hostname===host&&u.pathname.replace(/\/$/,"")==="/cartas"&&(!u.searchParams.has("adm")||u.searchParams.get("adm")==="BBC");
}
const LOGIN_ERROR=/^(?:cpf ou senha inv[aá]lid[oa]s?|usu[aá]rio ou senha inv[aá]lid[oa]s?|credenciais inv[aá]lidas|senha incorreta|dados inv[aá]lidos|login inv[aá]lido)[.!]?$/i;
async function checkLoginError(page:Page){
  if(await page.getByText(LOGIN_ERROR).first().isVisible().catch(()=>false))throw Error("Credenciais recusadas.");
  if(await page.getByText(/^\s*(?:acesso negado|access denied|forbidden|too many requests)\s*[.!]?\s*$/i).first().isVisible().catch(()=>false))throw Error("Acesso recusado.");
}
async function waitForJobsLogin(page:Page,host:string,timeout=120000){
  const until=Date.now()+timeout;
  const menu=page.getByText(/^\s*Tabela de Vendas\s*$/i).first();
  while(Date.now()<until){
    assertJobsOrigin(page,host);
    await checkLoginError(page);
    if(isSalesPage(new URL(page.url()),host)||await menu.isVisible().catch(()=>false))return;
    await page.waitForTimeout(500);
  }
  throw Error("Tempo limite aguardando confirmação da autenticação.");
}
async function waitForLoginFields(page:Page,host:string){
  const until=Date.now()+90000;
  while(Date.now()<until){
    assertJobsOrigin(page,host);
    await checkLoginError(page);
    const cpf=page.getByPlaceholder(/^\s*CPF\s*$/i).or(page.getByLabel(/^\s*CPF\s*$/i));
    const senha=page.getByPlaceholder(/^\s*Senha\s*$/i).or(page.getByLabel(/^\s*Senha\s*$/i));
    // Only fill a uniquely identified visible field; never guess another input.
    const visible=async(loc:typeof cpf)=>{
      const found=[];
      for(const el of await loc.all())if(await el.isVisible().catch(()=>false)&&await el.isEditable().catch(()=>false))found.push(el);
      return found.length===1?found[0]:null;
    };
    const c=await visible(cpf),s=await visible(senha);
    if(c&&s)return {cpf:c,senha:s};
    await page.waitForTimeout(500);
  }
  throw Error("Tempo limite aguardando campos de login.");
}
// The main document may be usable even if a portal script delays DOMContentLoaded.
export async function openJobsPortal(page:Page,url:URL){
  const response=await page.goto(url.href,{waitUntil:"commit",timeout:90000});
  assertJobsOrigin(page,url.hostname);
  if(response&&response.status()>=400)throw Error("HTTP "+response.status());
}

export async function openJobsSalesPage(page:Page,host:string){
  assertJobsOrigin(page,host);
  if(!isSalesPage(new URL(page.url()),host)){
    // The portal menu can be covered by an overlay. Use its actual same-origin link.
    const link=page.getByRole("link",{name:/^\s*Tabela de Vendas\s*$/i}).first();
    await link.waitFor({state:"attached",timeout:30000});
    const href=await link.getAttribute("href");
    if(!href)throw Error("Link da tabela ausente.");
    const destination=new URL(href,page.url());
    if(!isSalesPage(destination,host))throw Error("Destino inesperado da tabela.");
    const response=await page.goto(destination.href,{waitUntil:"commit",timeout:45000});
    if(response&&response.status()>=400)throw Error("HTTP "+response.status());
  }
  assertJobsOrigin(page,host);
  if(!isSalesPage(new URL(page.url()),host))throw Error("Rota inesperada.");
  await findJobsControl(page,"Todos",60000);
  assertJobsOrigin(page,host);
  if(!isSalesPage(new URL(page.url()),host))throw Error("Rota inesperada.");
}

export async function readJobsExport(page: Page) {
  const url = new URL(required("BB_ROBOT_PORTAL_URL"));
  if (url.protocol !== "https:" || url.hostname !== "jobs.consorcios.app")
    throw new Error("BB_ROBOT_PORTAL_URL deve apontar para o portal Jobs autorizado.");
  const username=required("BB_ROBOT_USERNAME"),password=required("BB_ROBOT_PASSWORD");
  page.on("response",response=>{
    try{
      const u=new URL(response.url());
      const status=response.status();
      if(u.hostname===url.hostname&&status>=400&&response.request().isNavigationRequest()&&response.request().frame()===page.mainFrame())
        console.log("[bb-jobs] resposta HTTP de navegação: "+status);
    }catch{}
  });
  await jobsStage("abrir_portal",()=>openJobsPortal(page,url));
  const fields=await jobsStage("localizar_login",()=>waitForLoginFields(page,url.hostname));
  await jobsStage("enviar_login",async()=>{
    assertJobsOrigin(page,url.hostname);
    await fields.cpf.fill(username);
    await fields.senha.fill(password);
    await page.getByRole("button",{name:/^entrar/i}).click({timeout:30000});
  });
  await jobsStage("aguardar_autenticacao",()=>waitForJobsLogin(page,url.hostname));
  await jobsStage("abrir_tabela",()=>openJobsSalesPage(page,url.hostname));
  console.log("[bb-jobs] Login concluído e tabela BBC+ aberta.");
  await jobsStage("selecionar_todos",()=>clickJobsControl(page,"Todos"));
  await jobsStage("atualizar_tabela",async()=>{
    await clickJobsControl(page,"Atualizar Dados");
    await page.waitForLoadState("networkidle",{timeout:90000});
    await findJobsControl(page,"Atualizar Dados",90000);
  });
  const expectedCount=await jobsStage("aguardar_registros",async()=>{
    const count=page.getByText(/^\s*[\d.]+\s+registros\s*$/i).first();
    await count.waitFor({state:"visible",timeout:60000});
    const n=Number((await count.innerText()).replace(/\D/g,""));
    if(!Number.isSafeInteger(n)||n<=0)throw Error("Contagem de registros BBC+ inválida.");
    return n;
  });
  const file=await jobsStage("baixar_excel",async()=>{
    const exportButton=await findJobsControl(page,"Excel");
    const [download]=await Promise.all([page.waitForEvent("download",{timeout:90000}),exportButton.click()]);
    if(!download.suggestedFilename().toLowerCase().endsWith(".xlsx"))throw Error("Excel BBC+ inválido.");
    const downloaded=await download.path();
    if(!downloaded)throw Error("Excel BBC+ inválido.");
    return downloaded;
  });
  return jobsStage("validar_excel",async()=>{
    let data: unknown;
    try {
      data=JSON.parse(execFileSync("python3",["scripts/read-jobs-xlsx.py",file],{encoding:"utf8",maxBuffer:8*1024*1024,stdio:["ignore","pipe","pipe"]}));
    } catch (error) {
      const stderr=String((error as {stderr?:unknown})?.stderr ?? "");
      const rule = stderr.includes("Cabeçalho BBC+ incompatível") ? "CABECALHO_INCOMPATIVEL"
        : stderr.includes("Coluna inesperada na exportação") ? "COLUNA_INESPERADA"
        : stderr.includes("Fórmula inesperada na exportação") ? "FORMULA_INESPERADA"
        : stderr.includes("Referência de célula inválida") ? "REFERENCIA_INVALIDA"
        : stderr.includes("Tipo de célula inesperado:") ? "TIPO_CELULA_INESPERADO"
        : stderr.includes("Arquivo Excel excede o limite de segurança") ? "LIMITE_SEGURANCA"
        : "LEITURA_XLSX";
      validationError("Excel BBC+ não pôde ser lido.", rule);
    }
    console.log("[bb-jobs] contagem portal="+expectedCount+" xlsx="+(Array.isArray(data)?data.length:"não-array"));
    if (Array.isArray(data) && data.length === expectedCount) {
      const known = new Map<string, unknown[]>();
      let identical=0, conflicting=0;
      const columns=["grupo","prazo","vagas","segmento","bem","bem_ref","taxa_adm","fundo_reserva","seguro","credito","parcela","assembleia","vencimento","min_contemplacao","parcela_futura"];
      const differences=new Set<string>();
      for (const r of data) {
        if(!Array.isArray(r)||r.length!==15)continue;
        const key=[String(r[3]).trim(),String(r[0]).padStart(6,"0"),String(r[4]).padStart(5,"0"),r[1],r[6],r[7],r[8],r[9],r[10]].join(":");
        const prior=known.get(key);
        if (!prior) { known.set(key,r); continue; }
        const diff=columns.filter((_,i)=>!Object.is(prior[i],r[i]));
        if(diff.length===0) identical++;
        else { conflicting++; diff.forEach(c=>differences.add(c)); }
      }
      console.log("[bb-jobs] colisoes_identicas="+identical+" colisoes_divergentes="+conflicting+" campos_divergentes="+[...differences].sort().join(","));
    }
    const rows=parseJobsRows(data,expectedCount);
    console.log("[bb-jobs] Excel validado: "+rows.length+" registros.");
    return rows;
  });
}
