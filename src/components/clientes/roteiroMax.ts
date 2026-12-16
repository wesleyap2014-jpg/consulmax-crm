export const roteiro = [
  "Qual foi o principal objetivo que levou você a contratar esse consórcio?",
  "E como você pretende utilizar esse crédito quando for contemplado?",
  "Você se lembra aproximadamente do valor do crédito que contratou?",
  "E qual valor de parcela foi apresentado para você?",
  "Foi conversado com você sobre alguma estratégia para contemplação, como sorteio ou oferta de lance? Como essa estratégia foi explicada para você?",
  "Qual é a sua expectativa hoje de prazo para utilizar esse crédito?",
  "Foi explicado para você que a contemplação acontece por sorteio ou lance, de acordo com as regras e os resultados do grupo, e que não é possível garantir antecipadamente uma data específica de contemplação?",
  "Foi apresentado algum prazo específico de contemplação?",
  "Em algum momento a contemplação foi apresentada como garantida?",
  "Foi explicado para você como funciona o lance dentro do consórcio?",
  "Quando houver lance embutido, foi explicado para você que uma parte do próprio crédito utilizada como lance será descontada do crédito disponível depois da contemplação?",
  "Foi explicado para você que tanto o crédito quanto as parcelas podem sofrer reajustes ao longo do plano, de acordo com as regras previstas no contrato e no seu grupo?",
  "Durante a contratação, ficaram claros para você os custos que fazem parte do consórcio, como a taxa de administração e, quando houver, fundo de reserva, seguro ou outros componentes previstos no seu plano?",
  "Você sabe quando vence a sua próxima parcela?",
  "De 0 a 10, qual nota você daria para o atendimento do seu consultor durante todo o processo de contratação?",
  "O que mais influenciou você a dar essa nota?",
  "Você sentiu que suas dúvidas foram respondidas com clareza?",
  "Em algum momento você se sentiu pressionado a realizar a contratação?",
  "Você sentiu segurança nas informações que foram apresentadas para você?",
  "Existe alguma informação sobre o seu consórcio que ainda não esteja clara ou alguma coisa que tenha sido combinada com você e que gostaria de confirmar conosco?",
  "Você poderia avaliar a Consulmax no Google? Se aceitar, posso enviar o link pelo WhatsApp."
] as const
export const abertura="Olá! Sou o MAX, assistente virtual da Consulmax. Quero saber como foi sua experiência com a contratação do consórcio. Podemos conversar por alguns minutos?"
export const retorno="Sou uma IA e ainda estou aprendendo. Vou encaminhar sua dúvida ao especialista da Consulmax para que ele entre em contato com você e esclareça esse ponto."
export const fim="Obrigado pelo seu tempo e pela confiança na Consulmax! Foi um prazer conversar com você. Até mais!"
export type Registro={etapa:number;texto:string;tipo:"resposta"|"duvida"|"ambos"|"parar"}
export function registrar(etapa:number,texto:string):Registro{
 const t=texto.normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().toLowerCase()
 const parar=/^(?:por favor,? )?(?:pare|parar|encerrar|quero encerrar|nao quero (?:continuar|responder|conversar|participar)|nao me contate mais|sair)(?:[.! ,]|$)/.test(t)||(etapa===-1&&/^(?:nao|agora nao|depois|mais tarde|outro dia)\b/.test(t))
 if(parar)return {etapa,texto,tipo:"parar"}
 // O aceite isolado do convite tem precedência sobre o início interrogativo "posso".
 if(autorizouGoogle({etapa,texto,tipo:"resposta"}))return {etapa,texto,tipo:"resposta"}
 const pergunta=/\?|(?:^|[.!;,]\s*)(?:(?:e|mas|entao|uai)\s+)*(?:como|qual|quais|quando|onde|quanto[s]?|quem|por que|pra que|para que|sera que|posso|voces? (?:pode|sabe|consegue)|me (?:explica|diz)|pode me|gostaria de saber|quero saber|tenho (?:uma )?duvida|o que (?:e|significa|acontece))\b/.test(t)
 if(!pergunta)return {etapa,texto,tipo:"resposta"}
 const respondeu=etapa===roteiro.length-2||/^(?:sim|nao|pode falar|ok|claro|\d+)[.!;,]\s*\S/.test(t)||/^[^?]+[.!]\s+[^?]+\?/.test(t)
 return {etapa,texto,tipo:respondeu?"ambos":"duvida"}
}
export function proxima(r:Registro){
 if(r.tipo==="parar")return roteiro.length
 return r.etapa+(r.tipo==="duvida"?0:1)
}
export function falas(r:Registro){
 const index=proxima(r)
 return [...(r.tipo==="ambos"||r.tipo==="duvida"?[retorno]:[]),...(index===roteiro.length?[fim]:index===r.etapa?[]:[index<0?abertura:roteiro[index]])]
}

export function autorizouGoogle(r?:Registro){
 if(!r||r.tipo!=="resposta"||r.etapa!==roteiro.length-1)return false
 const t=r.texto.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim().replace(/[.!]+$/,"").replace(/[, ]+/g," ")
 return /^(posso|posso sim|sim posso|posso avaliar|posso avaliar sim|sim posso avaliar|sim|aceito|autorizo|claro|com certeza|pode|pode sim|sim pode|pode mandar|pode enviar|sim pode mandar|sim pode enviar|claro que sim|manda sim|quero sim|sim aceito)( o link)?( por favor)?$/.test(t)
}
