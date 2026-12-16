import Piloto from "./MaxWhatsAppPiloto"
import {abertura,autorizouGoogle,roteiro,registrar,proxima,falas,fim,type Registro} from "./roteiroMax"
import React,{useState,useRef,useEffect} from "react"
import {supabase} from "@/lib/supabaseClient"
import {fmtMoney,type WorkItem} from "./customerSuccessModel"
export default function Lab({items}:{items:WorkItem[]}){
 const [open,toggle]=useState(false),[id,select]=useState("")
 const item=items.find(x=>x.venda.id===id)
 return <section className="rounded-2xl border bg-white overflow-hidden">
 <button onClick={()=>toggle(!open)} className="flex justify-between items-center w-full p-4 bg-[#1E293F] text-white text-left"><span><b>MAX · Laboratório de Sucesso do Cliente</b><span className="block text-xs mt-1">Simulação interna · WhatsApp desligado por padrão</span></span><span>{open?"Fechar":"Testar atendimento"}</span></button>
 {open&&<div className="p-4 space-y-3">
 <label className="block text-sm">Negociação
 <select className="block border rounded-xl w-full p-3" value={id} onChange={e=>select(e.target.value)}><option value="">Selecione o cliente e a negociação…</option>
 {items.map(({venda:v,cliente,lead})=><option key={v.id} value={v.id}>{cliente?.nome||lead?.nome} · {[...new Set(v.cotas.map((c:any)=>c.simulacao?'#'+c.simulacao:c.proposta))].join(', ')} · {fmtMoney(v.valor_venda)} · {v.cotas.length} encarteirada(s)</option>)}</select></label>
 {item?.venda.negociacao==="15023d55-7f51-410d-985a-b2352089a705"&&<Piloto key={"w"+id} v={item.venda}/>}
 {item&&<Chat key={id} v={item.venda} nome={item.cliente?.nome||item.lead?.nome||"cliente selecionado"}/>}</div>}</section>
}
function Chat({v,nome}:{v:any;nome:string}){
 const [real,enable]=useState(false),[google,status]=useState("")
 const sending=useRef(false)
 async function invite(){
   if(sending.current)return
   sending.current=true
   status("Enviando convite pelo WhatsApp…")
   try{
     const token=(await supabase.auth.getSession()).data.session?.access_token
     if(!token)throw Error("Sessão expirada.")
     const response=await fetch("/api/clientes/customer-success-google-review",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify({venda_id:v.id,origem:"laboratorio",autorizado:true})})
     const data=await response.json()
     if(!response.ok||!data.ok)throw Error(typeof data.error==="string"?data.error:"Verifique o WhatsApp antes de tentar novamente.")
     status(data.status==="skipped"?"Convite já enviado anteriormente.":"Convite enviado pelo WhatsApp.")
   }catch(e:any){status("Envio não confirmado. "+e.message)}finally{sending.current=false}
 }

 const [records,update]=useState<Registro[]>([])
 const [answer,write]=useState(""),[report,finish]=useState<any>(null),[busy,wait]=useState(false),[error,warn]=useState(""),[closed,close]=useState(false)
 const last=records.at(-1)
 const index=last?proxima(last):-1
 const pending=records.filter(r=>r.tipo==="duvida"||r.tipo==="ambos")
 const msgs=[{text:abertura,client:false},...records.flatMap(r=>[{text:r.texto,client:true},...falas(r).map(text=>({text,client:false}))])]
 if(closed&&index<roteiro.length)msgs.push({text:fim,client:false})
 const list=useRef<HTMLDivElement>(null)
 useEffect(()=>{if(list.current)list.current.scrollTop=list.current.scrollHeight},[records,closed])
 async function generate(rows:Registro[]){
   close(true);wait(true);warn("")
   try{
     const token=(await supabase.auth.getSession()).data.session?.access_token
     if(!token)throw Error("Sessão expirada.")
     const end=rows.at(-1)!
     const registros=rows.map(r=>({...r,pergunta:r.etapa<0?abertura:roteiro[r.etapa]}))
     const r=await fetch("/api/clientes/customer-success-report",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify({modo:"laboratorio",venda_id:v.id,registros,finalizar:true,completo:end.tipo!=="parar"&&proxima(end)===roteiro.length})})
     const result=await r.json()
     if(!r.ok||!result.relatorio)throw Error(result.error||"Não foi possível gerar o relatório.")
     finish(result.relatorio)
   }catch(e:any){warn(e.message)}finally{wait(false)}
 }
 function send(){
   if(closed||busy||!answer.trim())return
   const current=registrar(index,answer.trim())
   const rows=[...records,current]
   update(rows);write("")
   if(autorizouGoogle(current)){
      if(real)void invite()
      else status("Aceite registrado no teste. Envio simulado de avaliacao_google_pos_venda.")
   }else if(current.etapa===roteiro.length-1&&current.tipo!=="duvida")status("Sem autorização para envio do convite.")
   if(proxima(current)===roteiro.length||rows.length>=120)void generate(rows)
 }
 return <div className="grid lg:grid-cols-3 gap-4 text-sm">
 <aside className="rounded-xl bg-slate-50 p-4 space-y-2">
 <b>{v.objetivo||"Objetivo não informado"}</b>
 <p>{fmtMoney(v.valor_venda)} encarteirados</p>
 {v.cotas.map((c:any)=><div key={c.id} className="border-t pt-2">{c.administradora} · {c.grupo}/{c.cota}<br/>{fmtMoney(c.credito)}</div>)}
 {v.pendentes>0&&<p className="text-amber-800">{v.pendentes} proposta(s) pendente(s) fora do atendimento.</p>}
 <p className="font-semibold">{closed?"Teste encerrado":index<0?"Aguardando autorização":"Pergunta "+(index+1)+" de "+roteiro.length}</p>
 {pending.length>0&&<div className="p-3 bg-amber-50 rounded-xl"><b>Retorno do especialista · Simulação</b><p>Não há envio real neste teste.</p>{pending.map((r,i)=><p className="mt-2 break-words" key={i}>{r.texto}</p>)}</div>}
 {!closed&&<label className="block p-2 rounded border border-amber-300"><input type="checkbox" checked={real} onChange={e=>enable(e.target.checked&&window.confirm("Ativar o envio REAL de avaliacao_google_pos_venda pelo WhatsApp para "+nome+" após uma resposta afirmativa no teste?"))}/> Enviar convite real a {nome} após aceite no teste</label>}
 {google&&<p role="status" className="font-semibold">{google}</p>}
 <p>Responda como cliente. Use respostas fictícias e evite dados pessoais.</p>
 <button disabled={busy} className="underline" onClick={()=>{if(sending.current)return;enable(false);status("");update([]);close(false);write("");finish(null);warn("")}}>Reiniciar teste</button>
 </aside>
 <div className="lg:col-span-2 space-y-3"><div ref={list} className="max-h-80 overflow-auto space-y-2" aria-live="polite">{msgs.map((m,i)=><div key={i} className={"rounded-xl p-3 max-w-[90%] whitespace-pre-wrap break-words "+(m.client?"ml-auto bg-[#1E293F] text-white":"bg-slate-100")}><b>{m.client?"Cliente":"MAX"}</b><div>{m.text}</div></div>)}</div>
 {error&&<div role="alert" className="text-red-800">{error}</div>}
 {report?<div className="rounded-xl border p-4 space-y-2"><b>Relatório de teste · {report.risco}</b>
 {report.referencias?.map((x:any,i:number)=><div key={i} className="bg-slate-50 p-3 rounded-lg">
 <b>Simulação #{x.codigo} · {fmtMoney(x.credito)}</b>
 <div>Prazo contratado em meses · {x.prazos.join(", ")||"Não informado"}</div>
 <div>Contemplação simulada · {x.mes?x.mes+"ª parcela (hipótese)":"Não informada"}</div>
 {x.demais!=null&&<div>Demais parcelas da simulação completa · {fmtMoney(x.demais)}</div>}
 </div>)}
 {report.expectativa&&<p>Expectativa relatada · “{report.expectativa}”</p>}<p>{report.resumo}</p>{report.evidencia&&<blockquote>“{report.evidencia}”</blockquote>}<b>Providência sugerida</b><p>{report.providencia}</p></div> :closed?<div>{busy?"Gerando relatório interno…":<button onClick={()=>generate(records)}>Tentar gerar relatório novamente</button>}</div>:<form onSubmit={e=>{e.preventDefault();void send()}} className="space-y-2">
 {last?.tipo==="duvida"&&<p className="text-xs text-slate-600">Aguardando resposta à pergunta anterior.</p>}<textarea className="w-full rounded-xl border p-3" maxLength={1400} placeholder="Responda como cliente…" disabled={busy} value={answer} onChange={e=>write(e.target.value)}/>
 <div className="flex flex-wrap gap-3"><button disabled={busy||!answer.trim()} className="rounded-lg bg-[#A11C27] px-4 py-2 text-white disabled:opacity-50">{busy?"Analisando…":"Responder"}</button>
 <button type="button" disabled={busy||!records.length||!!answer.trim()} onClick={()=>generate(records)}>Encerrar e gerar relatório</button></div>
 </form>}</div></div>
}
