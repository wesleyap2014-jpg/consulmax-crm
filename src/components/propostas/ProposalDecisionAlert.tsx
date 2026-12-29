import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/lib/supabaseClient";
import { Bell, X } from "lucide-react";

type Notice = {
  id: string; decision: string; client_name: string; reason: string | null;
  simulation_code: number | null; created_at: string;
};
const labels: Record<string, string> = {
  approved: "Proposta aprovada", adjustment: "Ajuste solicitado",
  declined_yes: "Cliente aberto a ajustes", declined_no: "Proposta recusada"
};

export default function ProposalDecisionAlert() {
  const navigate = useNavigate();
  const [uid, setUid] = useState<string | null>(null);
  const [notices, setNotices] = useState<Notice[]>([]);
  useEffect(() => {
    let alive = true;
    supabase.auth.getUser().then(({ data }) => { if (alive) setUid(data.user?.id || null); });
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      if (alive) { setUid(session?.user?.id || null); if (!session) setNotices([]); }
    });
    return () => { alive = false; data.subscription.unsubscribe(); };
  }, []);
  useEffect(() => {
    if (!uid) { setNotices([]); return; }
    let alive = true;
    const merge = (rows: Notice[]) => {
      if (!alive) return;
      setNotices(prev => {
        const byId = new Map(prev.map(row => [row.id, row]));
        rows.forEach(row => byId.set(row.id, row));
        return Array.from(byId.values()).sort((a, b) => a.created_at.localeCompare(b.created_at));
      });
    };
    const refresh = async () => {
      const { data } = await supabase.from("promax_decision_notifications").select("id,decision,client_name,reason,simulation_code,created_at")
        .eq("recipient_auth_id", uid).is("read_at", null).order("created_at", { ascending: true }).limit(20);
      if (data) merge(data as Notice[]);
    };
    void refresh();
    const channel = supabase.channel("promax-decisions-" + uid)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "promax_decision_notifications", filter: "recipient_auth_id=eq." + uid },
        payload => merge([payload.new as Notice])).subscribe();
    const timer = window.setInterval(refresh, 15000);
    return () => { alive = false; window.clearInterval(timer); void supabase.removeChannel(channel); };
  }, [uid]);

  async function dismiss(notice: Notice, open: boolean) {
    const { error } = await supabase.from("promax_decision_notifications").update({ read_at: new Date().toISOString() }).eq("id", notice.id);
    if (error) return;
    setNotices(prev => prev.filter(item => item.id !== notice.id));
    if (open) navigate("/propostas-pro-max" + (notice.simulation_code ? "?codigo=" + notice.simulation_code + "&retorno=1" : ""));
  }
  const current = notices[0];
  if (!current) return null;
  return (
    <aside role="status" aria-live="polite" className="fixed bottom-4 right-4 z-[100] w-[min(380px,calc(100vw-2rem))] rounded-2xl border border-slate-200 bg-white p-4 text-[#1E293F] shadow-2xl">
      <div className="flex items-start gap-3">
        <span className="rounded-xl bg-[#1E293F] p-2 text-white"><Bell className="h-5 w-5" /></span>
        <div className="min-w-0 flex-1">
          <div className="text-xs font-bold uppercase tracking-wider text-slate-500">Propostas Pró Max</div>
          <div className="mt-1 font-black">{labels[current.decision] || "Retorno do cliente"}</div>
          <p className="mt-1 text-sm text-slate-600">{current.client_name}{current.simulation_code ? " · Proposta nº " + current.simulation_code : " · Propostas agrupadas"}</p>
          {current.reason && <p className="mt-2 break-words text-sm text-slate-600">Motivo: {current.reason}</p>}
          {notices.length > 1 && <p className="mt-1 text-xs text-slate-500">Mais {notices.length - 1} aviso(s) pendente(s)</p>}
        </div>
        <button type="button" aria-label="Marcar aviso como lido" onClick={() => void dismiss(current, false)} className="rounded p-1 text-slate-500"><X className="h-4 w-4" /></button>
      </div>
      <button type="button" onClick={() => void dismiss(current, true)} className="mt-3 rounded-lg bg-[#A11C27] px-3 py-2 text-sm font-bold text-white">Ver proposta e retorno</button>
    </aside>
  );
}
