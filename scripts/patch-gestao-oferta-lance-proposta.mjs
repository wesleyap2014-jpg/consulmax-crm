import fs from "node:fs";

const file = "src/pages/GestaoDeGrupos.tsx";
const source = fs.readFileSync(file, "utf8");
const start = source.indexOf("type OfertaRow = {");
const end = source.indexOf("/* =========================================================\n   PÁGINA PRINCIPAL", start);
if (start < 0 || end < 0) throw new Error("Oferta de Lance: seção não encontrada");
let section = source.slice(start, end);
function replaceOnce(from, to, label) {
  if (!section.includes(from)) throw new Error("Oferta de Lance: trecho ausente: " + label);
  section = section.replace(from, to);
}
replaceOnce("  cota: string | null;", "  cota: string | null;\n  numeroProposta: string | null;", "tipo");
replaceOnce(
  '          cota: v.cota != null ? String(v.cota) : null,',
  '          cota: v.cota != null ? String(v.cota) : null,\n          numeroProposta: v.numero_proposta != null ? String(v.numero_proposta).trim() || null : null,',
  "dados da venda"
);
replaceOnce('      Cota: o.cota ?? "—",', '      Cota: o.cota ?? "—",\n      Proposta: o.numeroProposta ?? "—",', "Excel");
replaceOnce('        { wch: 8 },\n        { wch: 28 },', '        { wch: 8 },\n        { wch: 20 },\n        { wch: 28 },', "larguras Excel");
replaceOnce(
  '      head: [["Admin", "Grupo", "Cota", "Cliente", "Estratégia/Lance", "Status", "Ref", "Part", "Mediana", "Entregas"]],',
  '      head: [["Admin", "Grupo", "Cota", "Proposta", "Cliente", "Estratégia/Lance", "Status", "Ref", "Part", "Mediana", "Entregas"]],',
  "cabeçalho PDF"
);
replaceOnce(
  '      body: rows.map((r) => [r.Admin, r.Grupo, r.Cota, r.Cliente, r["Estratégia/Lance"], r.Status, r.Ref, r.Part, r.Mediana, r.Entregas]),',
  '      body: rows.map((r) => [r.Admin, r.Grupo, r.Cota, r.Proposta, r.Cliente, r["Estratégia/Lance"], r.Status, r.Ref, r.Part, r.Mediana, r.Entregas]),',
  "dados PDF"
);
const stylesStart = section.indexOf("      columnStyles: {");
const stylesEnd = section.indexOf("      margin: { left: 10, right: 10 },", stylesStart);
if (stylesStart < 0 || stylesEnd < 0) throw new Error("Oferta de Lance: estilos PDF ausentes");
section = section.slice(0, stylesStart) + [
  "      columnStyles: {",
  "        0: { cellWidth: 22 },",
  "        1: { cellWidth: 14, halign: \"center\" },",
  "        2: { cellWidth: 12, halign: \"center\" },",
  "        3: { cellWidth: 24, halign: \"center\" },",
  "        4: { cellWidth: 44 },",
  "        5: { cellWidth: 46 },",
  "        6: { cellWidth: 20 },",
  "        7: { cellWidth: 12, halign: \"center\" },",
  "        8: { cellWidth: 14, halign: \"center\" },",
  "        9: { cellWidth: 18, halign: \"center\" },",
  "        10: { cellWidth: 15, halign: \"center\" },",
  "      },",
  ""
].join("\n") + section.slice(stylesEnd);
replaceOnce(
  '                  <th className="p-1.5 text-center">Cota</th>',
  '                  <th className="p-1.5 text-center">Cota</th>\n                  <th className="p-1.5 text-center">Proposta</th>',
  "cabeçalho da tela"
);
replaceOnce(
  '                      <td className="p-1.5 text-center">{o.cota ?? "—"}</td>',
  '                      <td className="p-1.5 text-center">{o.cota ?? "—"}</td>\n                      <td className="p-1.5 text-center">{o.numeroProposta ?? "—"}</td>',
  "dados da tela"
);
section = section.replaceAll("colSpan={10}", "colSpan={11}");
fs.writeFileSync(file, source.slice(0, start) + section + source.slice(end));
console.log("Oferta de Lance: número da proposta incluído");
