import React,{useState,useRef,useEffect} from "react"
import {supabase} from "@/lib/supabaseClient"
import {fmtMoney,type WorkItem} from "./customerSuccessModel"
export default function Lab({items}:{items:WorkItem[]}){
 const [open,toggle]=useState(false),[id,select]=useState("")
 const item=items.find(x=>x.venda.id===id)
 return <section className="rounded-2xl border bg-white overflow-hidden">
 <button onClick={()=>toggle(!open)} className="flex justify-between items-center w-full p-4 bg-[#1E293F] text-white text-left"><span><b>MAX · Laboratório de Sucesso do Cliente</b><span className="block text-xs mt-1">Simulação interna · Sem WhatsApp e sem alteração do atendimento</span></span><span>{open?"Fechar":"Testar atendimento"}</span></button>
 {open&&<div className="p-4 space-y-3">
 <label className="block text-sm">Negociação
 <select className="block border rounded-xl w-full p-3" value={id} onChange={e=>select(e.target.value)}><option value="">Selecione o cliente e a negociação…</option>
 {items.map(({venda:v,cliente,lead})=><option key={v.id} value={v.id}>{cliente?.nome||lead?.nome} · {[...new Set(v.cotas.map((c:any)=>c.simulacao?'#'+c.simulacao:c.proposta))].join(', ')} · {fmtMoney(v.valor_venda)} · {v.cotas.length} encarteirada(s)</option>)}</select></label>
 {item&&<Chat key={id} v={item.venda}/>}</div>}</section>
}
function Chat({v}:{v:any}){
 const opening="Olá! Sou o MAX, assistente virtual da Consulmax. Quero entender como foi sua contratação. Qual projeto você pretende realizar com o consórcio?"
 const [msgs,set]=useState([opening]),[answer,write]=useState(""),[report,finish]=useState<any>(null),[busy,wait]=useState(false),[error,warn]=useState("")
 const list=useRef<HTMLDivElement>(null)
 useEffect(()=>{if(list.current)list.current.scrollTop=list.current.scrollHeight},[msgs])
 async function send(end=false){
   if(busy||report||(!end&&!answer.trim()))return
   const historico=answer.trim()?[...msgs,answer.trim()]:msgs
   wait(true);warn("")
   try{
     const token=(await supabase.auth.getSession()).data.session?.access_token
     if(!token)throw Error("Sessão expirada.")
     const r=await fetch("/api/clientes/customer-success-report",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({modo:"laboratorio",venda_id:v.id,historico,finalizar:end})})
     const result=await r.json()
     if(!r.ok||!result.ok)throw Error(result.error||"Não foi possível realizar o teste.")
     set([...historico,result.mensagem]);write("");finish(result.relatorio)
   }catch(e:any){warn(e.message)}finally{wait(false)}
 }
 return <div className="grid lg:grid-cols-3 gap-4 text-sm">
 <aside className="rounded-xl bg-slate-50 p-4 space-y-2">
 <b>{v.objetivo||"Objetivo não informado"}</b>
 <p>{fmtMoney(v.valor_venda)} encarteirados</p>
 {v.cotas.map((c:any)=><div key={c.id} className="border-t pt-2">{c.administradora} · {c.grupo}/{c.cota}<br/>{fmtMoney(c.credito)}</div>)}
 {v.pendentes>0&&<p className="text-amber-800">{v.pendentes} proposta(s) pendente(s) fora do atendimento.</p>}
 <p>Responda como cliente. Use respostas fictícias e evite dados pessoais.</p>
 <button disabled={busy} className="underline" onClick={()=>{set([opening]);write("");finish(null);warn("")}}>Reiniciar teste</button>
 </aside>
 <div className="lg:col-span-2 space-y-3"><div ref={list} className="max-h-80 overflow-auto space-y-2" aria-live="polite">{msgs.map((m,i)=><div key={i} className={"rounded-xl p-3 max-w-[90%] whitespace-pre-wrap break-words "+(i%2?"ml-auto bg-[#1E293F] text-white":"bg-slate-100")}><b>{i%2?"Cliente":"MAX"}</b><div>{m}</div></div>)}</div>
 {error&&<div role="alert" className="text-red-800">{error}</div>}
 {report?<div className="rounded-xl border p-4 space-y-2"><b>Relatório de teste · {report.risco}</b><p>{report.resumo}</p>{report.evidencia&&<blockquote>“{report.evidencia}”</blockquote>}<b>Providência sugerida</b><p>{report.providencia}</p></div>:<form onSubmit={e=>{e.preventDefault();void send()}} className="space-y-2">
 <textarea className="w-full rounded-xl border p-3" maxLength={1400} placeholder="Responda como cliente…" disabled={busy} value={answer} onChange={e=>write(e.target.value)}/>
 <div className="flex flex-wrap gap-3"><button disabled={busy||!answer.trim()} className="rounded-lg bg-[#A11C27] px-4 py-2 text-white disabled:opacity-50">{busy?"Analisando…":"Responder"}</button>
 <button type="button" disabled={busy||msgs.length===1&&!answer.trim()} onClick={()=>send(true)}>Encerrar e gerar relatório</button></div>
 </form>}</div></div>
}
