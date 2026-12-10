export const SEGMENTS = [
  {segment:"automoveis",label:"AUTOMÓVEIS",table:"TABELA SELECT MAIS AUTO"},
  {segment:"motocicletas",label:"MOTOCICLETAS",table:"TABELA MOTO E SERVIÇO"},
  {segment:"imoveis",label:"IMÓVEIS",table:"TABELA SELECT MAIS IMOVEL"},
  {segment:"servicos",label:"SERVIÇOS",table:"TABELA MOTO E SERVIÇO"},
  {segment:"pesados",label:"PESADOS",table:"PESADOS LINEAR"},
  {segment:"imovel_estendido",label:"IMÓVEL ESTENDIDO",table:"SELECT ESTENDIDO"},
];
export const norm = value => String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/\s+/g," ").trim().toUpperCase();
function pct(value) {
  const v=Number(value.replace(",","."));
  if(!Number.isFinite(v)||v<0||v>100) throw Error("Percentual Convert+ inválido.");
  return v;
}
export function parseGroupText(text,segment,table) {
  const s=norm(text);
  const re=/\(\s*(COM|SEM) VAGAS?\s*\)|\bGRUPO\s*[-–:]\s*(\d{1,6})\b/g;
  const markers=[...s.matchAll(re)];
  let availability=null;
  const result=[];
  for(let i=0;i<markers.length;i++){
    const m=markers[i];
    if(m[1]) {availability=m[1]==="COM"?"disponivel":"bolsao";continue;}
    if(!availability) throw Error("Grupo sem seção Com vaga/Sem vaga.");
    const block=s.slice(m.index+m[0].length,markers[i+1]?.index??s.length);
    const prazo=block.match(/PRAZO MAXIMO DE VENDA\s*:?\s*(\d{1,3})\b/);
    const emb=block.match(/PERCENTUAL DE LANCE EMBUTIDO\s*:?\s*(\d+(?:[,.]\d+)?)\s*%/);
    const fix=block.match(/PERCENTUAIS? DE LANCE FIXO PERMITIDOS?\s*:?\s*((?:\d+(?:[,.]\d+)?\s*%\s*(?:[|,;/]\s*)?)+|NAO PERMITIDO|NENHUM|NAO|--|–)/);
    if(!prazo||!emb||!fix||Number(prazo[1])<1) throw Error("Detalhes incompletos do grupo "+m[2]+".");
    const fixed=[...new Set([...fix[1].matchAll(/(\d+(?:[,.]\d+)?)\s*%/g)].map(x=>pct(x[1])))].sort((a,b)=>a-b);
    result.push({grupo:m[2].padStart(6,"0"),segmento:segment,tabela:table,prazo_maximo:Number(prazo[1]),lances_fixos:fixed,embutido_max:pct(emb[1]),bolsao:availability==="bolsao",is_active:true});
  }
  if(!result.length) throw Error("Nenhum grupo identificado na página.");
  return result;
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
