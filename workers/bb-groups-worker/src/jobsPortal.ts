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

function numberCell(v: unknown, label: string, min = 0, max = Number.MAX_SAFE_INTEGER) {
  if (typeof v !== "number" || !Number.isFinite(v) || v < min || v > max)
    throw new Error("Valor inválido no Excel BBC+: " + label);
  return v;
}

function integerCell(v: unknown, label: string, min = 0, max = 99999999) {
  const n = numberCell(v, label, min, max);
  if (!Number.isInteger(n)) throw new Error("Inteiro esperado: " + label);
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
    throw new Error("Exportação BBC+ incompleta: quantidade de registros divergente do portal.");
  const seen = new Set<string>();
  const siglas = new Set<Sigla>();
  const rows = data.map((r: unknown[], index: number) => {
    if (!Array.isArray(r) || r.length !== 15) throw new Error("Linha BBC+ inválida: " + (index + 2));
    const sigla = String(r[3]).trim() as Sigla;
    if (!Object.prototype.hasOwnProperty.call(SEGMENTS, sigla)) throw new Error("Segmento BBC+ desconhecido: " + sigla);
    siglas.add(sigla);
    const grupo = String(integerCell(r[0], "grupo", 0, 999999)).padStart(6, "0");
    const bem = String(integerCell(r[4], "bem", 1)).padStart(5, "0");
    const prazo = integerCell(r[1], "prazo", 1, 1000);
    const bemRef = String(r[5] ?? "").trim();
    if (!bemRef) throw new Error("Bem de referência ausente");
    const hint = bemRef.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
    const lanceFixoPcts = Array.from(new Set(Array.from(hint.matchAll(/\bFIXO\s*(\d+(?:[,.]\d+)?)\b/g), m => Number(m[1].replace(",", "."))).filter(n=>n>0&&n<=100)));
    const key = [sigla, grupo, bem, prazo, r[6], r[7], r[8], r[9], r[10]].join(":");
    if (seen.has(key)) throw new Error("Registro BBC+ duplicado: " + grupo + "/" + bem);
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
    throw new Error("Exportação BBC+ sem todos os sete segmentos esperados.");
  return rows;
}
export type JobsRow = ReturnType<typeof parseJobsRows>[number];

// BBC+ may render controls as uppercase buttons, links, or text inside a clickable wrapper.
export async function findJobsControl(page: Page, label: string, timeout = 60000) {
  const escaped = label.replace(/[.*+?^$(){}|[\]\\]/g, "\\export async function readJobsExport(page: Page) {").trim().replace(/\s+/g, "\\s+");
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

export async function readJobsExport(page: Page) {
  const url = new URL(required("BB_ROBOT_PORTAL_URL"));
  if (url.protocol !== "https:" || url.hostname !== "jobs.consorcios.app")
    throw new Error("BB_ROBOT_PORTAL_URL deve apontar para o portal Jobs autorizado.");
  await page.goto(url.href, { waitUntil: "domcontentloaded", timeout: 90000 });
  if (new URL(page.url()).hostname !== url.hostname || new URL(page.url()).protocol !== "https:") throw new Error("Destino inesperado ao abrir login Jobs.");
  await page.getByPlaceholder("CPF", { exact: true }).waitFor({ state: "visible", timeout: 60000 });
  await page.getByPlaceholder("CPF", { exact: true }).fill(required("BB_ROBOT_USERNAME"));
  await page.getByPlaceholder("Senha", { exact: true }).fill(required("BB_ROBOT_PASSWORD"));
  await page.getByRole("button", { name: /^entrar/i }).click();
  const menu = page.getByText("Tabela de Vendas", { exact: true }).first();
  await menu.waitFor({ state: "visible", timeout: 60000 });
  if (new URL(page.url()).hostname !== url.hostname) throw new Error("Destino inesperado após login Jobs.");
  await menu.click();
  await page.waitForURL(u => u.hostname === url.hostname && u.pathname.replace(/\/$/, "") === "/cartas" && u.searchParams.get("adm") === "BBC", { timeout: 60000 });
  console.log("[bb-jobs] Login concluído e tabela BBC+ aberta.");
  await clickJobsControl(page, "Todos");
  await clickJobsControl(page, "Atualizar Dados");
  await page.waitForLoadState("networkidle", { timeout: 90000 });
  await findJobsControl(page, "Atualizar Dados", 90000);
  console.log("[bb-jobs] Atualização da tabela finalizada.");
  const count = page.getByText(/^\s*[\d.]+\s+registros\s*$/i).first();
  await count.waitFor({ state: "visible", timeout: 60000 });
  const expectedCount = Number((await count.innerText()).replace(/\D/g, ""));
  if (!Number.isSafeInteger(expectedCount) || expectedCount <= 0) throw new Error("Contagem de registros BBC+ inválida.");
  const exportButton = await findJobsControl(page, "Excel");
  const [download] = await Promise.all([page.waitForEvent("download", { timeout: 90000 }), exportButton.click()]);
  if (!download.suggestedFilename().toLowerCase().endsWith(".xlsx")) throw new Error("Download BBC+ não é Excel.");
  const file = await download.path();
  const data = JSON.parse(execFileSync("python3", ["scripts/read-jobs-xlsx.py", file], { encoding: "utf8", maxBuffer: 8 * 1024 * 1024 }));
  const rows = parseJobsRows(data, expectedCount);
  console.log("[bb-jobs] Excel validado: " + rows.length + " registros.");
  return rows;
}
