import { chromium } from "playwright";
import { register } from "tsx/esm/api";
register();
const { readJobsExport } = await import("../src/jobsPortal.ts");
const browser = await chromium.launch({headless:true,args:["--no-sandbox"]});
try {
  const context = await browser.newContext({locale:"pt-BR",acceptDownloads:true});
  const rows = await readJobsExport(await context.newPage());
  console.log("[bb-probe] exportação validada sem gravação:",rows.length);
} catch (error) {
  console.error("[bb-probe] falha:",String(error?.message || "Erro").startsWith("BBC_STAGE:") ? error.message : "Falha na leitura");
  process.exitCode=1;
} finally { await browser.close(); }
