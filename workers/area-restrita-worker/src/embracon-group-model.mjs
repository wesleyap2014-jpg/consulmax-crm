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
// Lists actually used in successful pilot queries; do not substitute another commercial list.
export const commercialPriceList = segment => segment==="servicos"?"SERVIÇOS":"Tabelas Nacionais";
export function commercialOptionState(options,placeholder,wanted){
  const p=norm(placeholder),w=norm(wanted);
  const recognized=options.some(o=>norm(o.label)===p);
  const available=options.filter(o=>!o.disabled&&o.value&&norm(o.label)&&norm(o.label)!==p);
  const matches=available.filter(o=>norm(o.label)===w);
  return {recognized,availableCount:available.length,choice:matches.length===1?matches[0]:null,
    selected:matches.length===1&&matches[0].selected===true};
}
export function creditNumber(value){
  if(typeof value==="number") return value;
  const s=String(value??"").trim().replace(/^R\$\s*/i,"");
  if(!/^\d+(?:\.\d{3})*(?:,\d{1,2})?$/.test(s)) return NaN;
  return Number(s.replace(/\./g,"").replace(",","."));
}
// Monetary inputs in the Convert+ UI use Brazilian formatting.
// Convert+ exposes formatted monetary fields and numeric noUiSlider ARIA values.
export function confirmedCreditRange(snapshot,target,maximum){
  return !!snapshot && snapshot.min===target && snapshot.max===maximum &&
    snapshot.sliderMin===target && snapshot.sliderMax===maximum;
}
export function creditInputVariants(target){
  if(!Number.isSafeInteger(target)||target<=0)throw Error("Crédito inválido.");
  const formatted=target.toLocaleString("pt-BR",{minimumFractionDigits:2,maximumFractionDigits:2});
  return [formatted,String(target),String(target*100)];
}
export function creditWindow(plans,term){
  const values=plans.filter(p=>p.term===term).map(p=>creditNumber(p.credit)).filter(Number.isFinite);
  return values.length?{min:Math.min(...values),max:Math.max(...values),count:values.length}:null;
}
export function pickCreditPlan(plans,term,credit){
  const matching=plans.filter(p=>p.term===term&&Number.isFinite(creditNumber(p.credit)));
  if(credit===null) return [...matching].sort((a,b)=>creditNumber(a.credit)-creditNumber(b.credit))[0]??null;
  return matching.find(p=>creditNumber(p.credit)===credit)??null;
}
// Commercial policy confirmed by Consulmax. Zero fixed bid means no modality.
export const BID_RULES=Object.freeze({
  automoveis:Object.freeze({lances_fixos:Object.freeze([25,50]),embutido_max:25}),
  motocicletas:Object.freeze({lances_fixos:Object.freeze([50]),embutido_max:25}),
  imoveis:Object.freeze({lances_fixos:Object.freeze([25,50]),embutido_max:25}),
  servicos:Object.freeze({lances_fixos:Object.freeze([]),embutido_max:0}),
  pesados:Object.freeze({lances_fixos:Object.freeze([25,50]),embutido_max:25}),
  imovel_estendido:Object.freeze({lances_fixos:Object.freeze([25,50]),embutido_max:25}),
});
export function parseGroupDetails(text,segment,table) {
  if(!Object.hasOwn(BID_RULES,segment)) throw Error("Segmento Convert+ sem regra de lance configurada.");
  const rule=BID_RULES[segment];
  const s=norm(text);
  // Section labels and explicit card status are both visible without opening details.
  // A trailing "(sem vaga)" on the card overrides the section for that card.
  const markers=[...s.matchAll(/\(\s*(COM|SEM) VAGAS?\s*\)|\bGRUPO\s*[-–—:]\s*(\d{1,6})\b(?:\s*\(\s*(COM|SEM) VAGAS?\s*\))?/g)];
  let availability=null;
  const rows=[],identified=[],errors=[];
  for(const m of markers){
    if(m[1]){availability=m[1]==="COM"?"disponivel":"bolsao";continue;}
    const group=m[2].padStart(6,"0");
    if(Number(group)===0)continue;
    const status=m[3]?(m[3]==="COM"?"disponivel":"bolsao"):availability;
    const missing=status===null?["bolsao"]:[];
    const row={grupo:group,segmento:segment,tabela:table,lances_fixos:[...rule.lances_fixos],embutido_max:rule.embutido_max,bolsao:status===null?null:status==="bolsao",is_active:true,origem_lances:"regra_segmento"};
    identified.push({...row,missing});
    if(missing.length)errors.push({grupo:group,missing});
    else rows.push(row);
  }
  return {rows,identified,errors};
}
export function parseGroupText(text,segment,table) {
  const result=parseGroupDetails(text,segment,table);
  if(!result.identified.length) throw Error("Nenhum grupo identificado na página.");
  if(result.errors.length) throw Error("Grupo sem seção Com vaga/Sem vaga.");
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
    const condition={segmento:row.segmento,tabela:row.tabela,lances_fixos:row.lances_fixos,embutido_max:row.embutido_max,bolsao:row.bolsao,origem_lances:row.origem_lances};
    const key=JSON.stringify(condition);
    if(!entry.ofertas.some(o=>JSON.stringify(o)===key)) entry.ofertas.push(condition);
  }
  return [...groups.values()].sort((a,b)=>a.grupo.localeCompare(b.grupo));
}
