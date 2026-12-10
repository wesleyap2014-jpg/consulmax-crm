import fs from "node:fs";
const file = "src/index.ts";
let src = fs.readFileSync(file,"utf8");
function replace(a,b) {
  if (!src.includes(a)) throw new Error("Âncora de otimização BB ausente: " + a.slice(0,100));
  src = src.replace(a,b);
}
if (!src.includes("async function loadActiveAssemblyRows")) {
  replace("async function readLatestAssembly(page: Page, grupo: string) {", [
    "async function loadActiveAssemblyRows(grupo: string) {",
    "  const padded = groupNumberKey(grupo);",
    '  if (!padded || padded === "000000") throw new Error("Grupo inválido para consulta BB.");',
    "  const { data, error } = await supabase.from(\"sim_bb_groups\").select(\"id,grupo,config\").eq(\"is_active\",true).in(\"grupo\", [...new Set([padded,String(Number(padded))])]);",
    "  if (error) throw error;",
    "  return data || [];",
    "}",
    "",
    "async function readLatestAssembly(page: Page, grupo: string) {",
  ].join("\n"));
  // Only change the generated assembly reader, never the Maggi reader.
  replace("    if (rows.length) {\n      const last = rows[rows.length - 1];\n      const maiorPct", "    const last = latestAssemblyRow(rows, grupo);\n    if (last) {\n      const maiorPct");
  replace("      return await refineAssemblyResultWithFreeLanceDetails(page, result);", [
    "      const active = await loadActiveAssemblyRows(grupo);",
    '      if (!active.length) return { ...result, unchanged: true, inactive: true };',
    "      const saved = active.map(row => row.config?.assemblyResult);",
    "      // Never replace a newer history with a stale portal response.",
    "      if (saved.some(item => item && compareAssemblyVersion(result,item) === -1))",
    '        throw new Error("Portal BB retornou assembleia anterior à armazenada; histórico preservado.");',
    "      if (saved.every(item => canReuseAssembly(result,item))) {",
    '        log("assembleia sem alteração; detalhe e gravação dispensados", { grupo, data: result.dataAssembleia, assembleia: result.assembleia });',
    "        return { ...result, unchanged: true, inactive: false };",
    "      }",
    "      return { ...await refineAssemblyResultWithFreeLanceDetails(page, result), unchanged: false, inactive: false };",
  ].join("\n"));
  // Restrict write and fixed-lance reference lookups to active groups.
  const start = src.indexOf("async function updateGroupAssembly(");
  const end = src.indexOf("async function runAssemblyOnce(",start);
  if (start < 0 || end < 0) throw new Error("Função de gravação BB ausente.");
  let block = src.slice(start,end);
  block = block.replace('.eq("grupo", padded);','.eq("grupo", padded)\n    .eq("is_active", true);').replace('.eq("grupo", grupo);','.eq("grupo", grupo)\n      .eq("is_active", true);').replace('.eq("id", row.id);','.eq("id", row.id)\n      .eq("is_active", true);');
  src = src.slice(0,start)+block+src.slice(end);
  replace('    stage = "abrindo navegador";\n    browser = await launchBrowser();\n\n    const context = await browser.newContext({\n      viewport: { width: 1366, height: 900 },\n      locale: "pt-BR",\n    });\n\n    const page = await context.newPage();\n\n    stage = "login";\n    await login(page);\n\n    let lastError: unknown = null;', [
    "    if (!(await loadActiveAssemblyRows(grupo)).length) {",
    '      return { ok: true, status: "inactive", administradora: "bb", found: 0, updated: 0, message: "Grupo indisponível; consulta dispensada." };',
    "    }",
    '    stage = "abrindo navegador";',
    "    browser = await launchBrowser();",
    "    const context = await browser.newContext({ viewport: { width: 1366, height: 900 }, locale: \"pt-BR\" });",
    "    const page = await context.newPage();",
    '    stage = "login";',
    "    await login(page);",
    "    let lastError: unknown = null;",
  ].join("\n"));
  replace("        const result = await runAssemblyOnce(page, grupo);\n\n        stage", [
    "        const result = await runAssemblyOnce(page, grupo);",
    "        if (result.unchanged) {",
    "          await context.close().catch(() => null);",
    '          return { ok: true, status: result.inactive ? "inactive" : "unchanged", administradora: "bb", found: 1, updated: 0, message: result.inactive ? "Grupo indisponível." : "Última assembleia já registrada; histórico preservado.", details: { grupo, dataAssembleia: result.dataAssembleia, assembleia: result.assembleia } };',
    "        }",
    "",
    "        stage",
  ].join("\n"));
  fs.writeFileSync(file,src);
}
console.log("patch BB assembly freshness: applied");
