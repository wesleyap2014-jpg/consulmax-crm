import assert from "node:assert/strict";
import {SEGMENTS,BID_RULES,parseGroupText,parseGroupDetails,consolidate,creditNumber,pickCreditPlan} from "../src/embracon-group-model.mjs";
const closedCards="(Com vaga)\nGrupo - 010000 (Andamento)\nVagas disponíveis 528\nVer detalhes\n(Sem vaga)\nGrupo - 009671 (sem vaga)\nVagas disponíveis 0\nVer detalhes\nGrupo - 009677 (sem vaga)\nVagas disponíveis 0";
const rows=parseGroupText(closedCards,"automoveis","TABELA SELECT MAIS AUTO");
assert.equal(rows.length,3);
assert.deepEqual(rows.map(r=>r.grupo),["010000","009671","009677"]);
assert.deepEqual(rows.map(r=>r.bolsao),[false,true,true]);
assert.deepEqual(rows[0].lances_fixos,[25,50]);assert.equal(rows[0].embutido_max,25);
assert.ok(!("prazo_maximo" in rows[0]));
assert.equal(rows[0].origem_lances,"regra_segmento");
for(const cfg of SEGMENTS){
  const row=parseGroupText("(Com vaga) Grupo - 010001",cfg.segment,cfg.table)[0];
  assert.deepEqual(row.lances_fixos,BID_RULES[cfg.segment].lances_fixos);
  assert.equal(row.embutido_max,BID_RULES[cfg.segment].embutido_max);
}
assert.deepEqual(parseGroupText("(Com vaga) Grupo - 009262 Percentuais de lance fixo permitidos 0% | 50%","motocicletas","x")[0].lances_fixos,[50]);
const service=parseGroupText("(Com vaga) Grupo - 010202 Percentual de lance embutido 0%","servicos","x")[0];
assert.deepEqual(service.lances_fixos,[]);assert.equal(service.embutido_max,0);
assert.throws(()=>parseGroupText("Grupo - 010000","automoveis","x"),/seção/);
assert.throws(()=>parseGroupText("(Com vaga) Grupo - 010000","desconhecido","x"),/regra/);
const partial=parseGroupDetails("Grupo - 007024 (sem vaga) Grupo - 010000 (com vaga)","imoveis","x");
assert.equal(partial.rows.length,2);assert.equal(partial.rows[0].bolsao,true);assert.equal(partial.rows[1].bolsao,false);
const dup=consolidate([{...rows[0],segmento:"imoveis"},{...rows[0],segmento:"imovel_estendido",bolsao:true}]);
assert.equal(dup.length,1);assert.deepEqual(dup[0].segmentos,["imoveis","imovel_estendido"]);assert.equal(dup[0].bolsao,false);assert.equal(dup[0].ofertas.length,2);assert.ok(!("prazo_maximo" in dup[0].ofertas[0]));
assert.equal(SEGMENTS.length,6);assert.equal(SEGMENTS.reduce((sum,s)=>sum+s.credits.length,0),13);
assert.deepEqual(SEGMENTS.find(s=>s.segment==="imoveis").credits,[100000,200000,600000,1200000]);
assert.deepEqual(SEGMENTS.find(s=>s.segment==="imoveis").optionalCredits,[100000]);
assert.equal(SEGMENTS.find(s=>s.segment==="automoveis").term,60);
const plans=[{term:80,credit:"R$ 45.000,00"},{term:60,credit:"R$ 45.000,00"},{term:60,credit:"R$ 90.000,00"}];
assert.equal(pickCreditPlan(plans,60,45000),plans[1]);assert.equal(pickCreditPlan(plans,60,90000),plans[2]);assert.equal(pickCreditPlan(plans,60,46000),null);assert.equal(pickCreditPlan(plans,60,null),plans[1]);assert.equal(creditNumber("R$ 1.200.000,00"),1200000);
console.log("Convert+: leitura sem detalhes, seis regras de segmento, zero sem modalidade, Bolsão, prazo reservado ao Newcon e 13 créditos-alvo aprovados.");

import {creditInputVariants,creditWindow} from "../src/embracon-group-model.mjs";
assert.deepEqual(creditInputVariants(600000),["600.000,00","600000","60000000"]);
assert.deepEqual(creditInputVariants(1200000),["1.200.000,00","1200000","120000000"]);
assert.deepEqual(creditWindow([{term:36,credit:"R$ 100.000,00"},{term:36,credit:"R$ 590.000,00"},{term:60,credit:"R$ 2.000.000,00"}],36),{min:100000,max:590000,count:2});
assert.equal(creditWindow([],36),null);
console.log("Convert+: formatação monetária e limites da listagem por prazo aprovados.");

import {confirmedCreditRange} from "../src/embracon-group-model.mjs";
const manualRange={min:600000,max:2000000,sliderMin:600000,sliderMax:2000000};
assert.equal(confirmedCreditRange(manualRange,600000,2000000),true);
assert.equal(confirmedCreditRange({...manualRange,sliderMin:460000},600000,2000000),false);
assert.equal(confirmedCreditRange({...manualRange,sliderMax:1900000},600000,2000000),false);
assert.equal(confirmedCreditRange({...manualRange,min:460000},600000,2000000),false);
assert.equal(confirmedCreditRange(null,600000,2000000),false);
console.log("Convert+: confirmação cruzada dos campos e do noUiSlider aprovada.");

import {commercialPriceList,commercialOptionState} from "../src/embracon-group-model.mjs";
assert.equal(commercialPriceList("servicos"),"SERVIÇOS");
assert.equal(commercialPriceList("imoveis"),"Tabelas Nacionais");
const priceOptions=[{label:"Selecione uma lista de preço",value:"",selected:false},{label:"Tabelas Nacionais",value:"2",selected:true}];
assert.equal(commercialOptionState(priceOptions,"Selecione uma lista de preço","Tabelas Nacionais").selected,true);
assert.equal(commercialOptionState(priceOptions,"Selecione uma lista de preço","SERVIÇOS").choice,null);
assert.equal(commercialOptionState([{...priceOptions[0]},{...priceOptions[1],disabled:true}],"Selecione uma lista de preço","Tabelas Nacionais").selected,false);
assert.equal(commercialOptionState([...priceOptions,{...priceOptions[1],value:"3"}],"Selecione uma lista de preço","Tabelas Nacionais").choice,null);
console.log("Convert+: validação exata das listas comerciais aprovada.");
