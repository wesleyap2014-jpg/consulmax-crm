// Reference credits approved for the pilot. null = one representative plan.
// Terms other than Auto 60 are provisional, selected from the actual terms observed in run 49374408948.
export const SEGMENTS = [
  {segment:"automoveis",label:"AUTOMÓVEIS",table:"TABELA SELECT MAIS AUTO",term:60,credits:[45000,90000]},
  {segment:"motocicletas",label:"MOTOCICLETAS",table:"TABELA MOTO E SERVIÇO",term:36,credits:[null]},
  {segment:"imoveis",label:"IMÓVEIS",table:"TABELA SELECT MAIS IMOVEL",term:36,credits:[100000,200000,600000,1200000],optionalCredits:[100000]},
  {segment:"servicos",label:"SERVIÇOS",table:"TABELA MOTO E SERVIÇO",term:20,credits:[null]},
  {segment:"pesados",label:"PESADOS",table:"PESADOS LINEAR",term:36,credits:[250000,500000]},
  {segment:"imovel_estendido",label:"IMÓVEL ESTENDIDO",table:"SELECT ESTENDIDO",term:200,credits:[200000,600000,1200000]},
];
export const norm = value => String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/\s+/g," ").trim().toUpperCase();
export function creditNumber(value){
  if(typeof value==="number") return value;
  const s=String(value??"").trim().replace(/^R\$\s*/i,"");
  if(!/^\d+(?:\.\d{3})*(?:,\d{1,2})?$/.test(s)) return NaN;
  return Number(s.replace(/\./g,"").replace(",","."));
}
export function pickCreditPlan(plans,term,credit){
  const matching=plans.filter(p=>p.term===term&&Number.isFinite(creditNumber(p.credit)));
  if(credit===null) return [...matching].sort((a,b)=>creditNumber(a.credit)-creditNumber(b.credit))[0]??null;
  return matching.find(p=>creditNumber(p.credit)===credit)??null;
}
function pct(value) {
  const v=Number(value.replace(",","."));
  if(!Number.isFinite(v)||v<0||v>100) throw Error("Percentual Convert+ inválido.");
  return v;
}
export function parseGroupDetails(text,segment,table) {
  const s=norm(text);
  // Group identity comes from the actual heading, not the selected plan or a group count.
  const re=/\(\s*(COM|SEM) VAGAS?\s*\)|\bGRUPO\s*[-–—:]\s*(\d{1,6})\b/g;
  const markers=[...s.matchAll(re)];
  let availability=null;
  const rows=[],identified=[],errors=[];
  for(let i=0;i<markers.length;i++){
    const m=markers[i];
    if(m[1]) {availability=m[1]==="COM"?"disponivel":"bolsao";continue;}
    const grupo=m[2].padStart(6,"0");
    const block=s.slice(m.index+m[0].length,markers[i+1]?.index??s.length);
    const prazo=block.match(/PRAZO MAXIMO DE VENDA\s*:?\s*(\d{1,3})\b/);
    const emb=block.match(/PERCENTUAL DE LANCE EMBUTIDO\s*:?\s*(\d+(?:[,.]\d+)?)\s*%/);
    const fix=block.match(/PERCENTUAIS? DE LANCE FIXO PERMITIDOS?\s*:?\s*((?:\d+(?:[,.]\d+)?\s*%\s*(?:[|,;/]\s*)?)+|NAO PERMITIDO|NENHUM|NAO\b|--|–)/);
    const missing=[];
    if(!availability) missing.push("bolsao");
    if(!prazo||Number(prazo[1])<1) missing.push("prazo_maximo");
    let embutido=null,fixed=null;
    try{if(emb) embutido=pct(emb[1]);}catch{}
    try{if(fix) fixed=[...new Set([...fix[1].matchAll(/(\d+(?:[,.]\d+)?)\s*%/g)].map(x=>pct(x[1])))].sort((a,b)=>a-b);}catch{}
    if(embutido===null) missing.push("embutido_max");
    if(fixed===null) missing.push("lances_fixos");
    const row={grupo,segmento:segment,tabela:table,prazo_maximo:prazo&&Number(prazo[1])>0?Number(prazo[1]):null,lances_fixos:fixed,embutido_max:embutido,bolsao:availability===null?null:availability==="bolsao",is_active:true};
    identified.push({...row,missing});
    if(missing.length) errors.push({grupo,missing});
    else rows.push(row);
  }
  return {rows,identified,errors};
}
export function parseGroupText(text,segment,table) {
  const result=parseGroupDetails(text,segment,table);
  if(!result.identified.length) throw Error("Nenhum grupo identificado na página.");
  if(result.errors.some(e=>e.missing.includes("bolsao"))) throw Error("Grupo sem seção Com vaga/Sem vaga.");
  if(result.errors.length) throw Error("Detalhes incompletos do grupo "+result.errors[0].grupo+".");
  return result.rows;
}
export function consolidate(observations) {
  const groups=new Map();
  for(const row of observations) {
    let entry=groups.get(row.grupo);
    if(!entry) {entry={grupo:row.grupo,segmentos:[],is_active:true,bolsao:true,ofertas:[]};groups.set(row.grupo,entry);}
    if(!entry.segmentos.includes(row.segmento)) entry.segmentos.push(row.segmento);
    entry.bolsao=entry.bolsao&&row.bolsao;
    // Do not invent a combination of bid rules from distinct commercial conditions.
    const condition={segmento:row.segmento,tabela:row.tabela,prazo_maximo:row.prazo_maximo,lances_fixos:row.lances_fixos,embutido_max:row.embutido_max,bolsao:row.bolsao};
    const key=JSON.stringify(condition);
    if(!entry.ofertas.some(o=>JSON.stringify(o)===key)) entry.ofertas.push(condition);
  }
  return [...groups.values()].sort((a,b)=>a.grupo.localeCompare(b.grupo));
}
