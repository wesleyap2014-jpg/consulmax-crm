import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "@/lib/supabaseClient";

export type Revision = {
  code: number; admin_id: string; table_id: string | null; sim_bb_group_id: string | null;
  lead_id: string | null; lead_nome: string | null; lead_telefone: string | null;
  segmento: string; grupo: string | null; nome_tabela: string; credito: number;
  prazo_venda: number; forma_contratacao: string; seguro_prestamista: boolean;
  modelo_lance: string | null; lance_ofertado_pct: number; lance_embutido_pct: number;
  parcela_contemplacao: number; lance_ofertado_parcelas: number; prazo_original_grupo: number;
  troca_chaves_ativo: boolean; troca_chaves_valor_avaliacao: number; fgts_ativo: boolean; fgts_valor: number;
};
export function useProposalRevision() {
  const [code] = useState(() => {
    const n = Number(new URLSearchParams(window.location.search).get("revisar"));
    return Number.isSafeInteger(n) && n > 0 ? n : null;
  });
  const [revision, setRevision] = useState<Revision | null>(null);
  const [lead, setLead] = useState<{id:string;nome:string;telefone:string|null;email:string|null}|null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!code) return;
    let active = true;
    (async () => {
      const { data, error: err } = await supabase.from("sim_simulations").select("*").eq("code", code).single();
      if (!active) return;
      if (err || !data) { setError("Não foi possível abrir esta proposta para revisão."); return; }
      if (data.lead_id) {
        const l = await supabase.from("leads").select("id,nome,telefone,email").eq("id", data.lead_id).maybeSingle();
        if (!active) return;
        if (!l.data) { setError("O lead desta proposta não está disponível."); return; }
        setLead(l.data);
      }
      setRevision(data as Revision);
    })();
    return () => { active = false; };
  }, [code]);
  return { code, revision, lead, error };
}
export function RevisionBanner({ code, error, savedCode }: {code:number|null; error:string; savedCode?:number|null}) {
  if (!code) return null;
  return <aside className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950" role="status">
    <strong>Revisão da proposta #{code}</strong>
    <p className="mt-1">{error || (savedCode ? "Nova simulação salva. A proposta original permanece no histórico." : "Administradora e segmento estão fixos. Confira os dados e calcule uma nova versão para enviar ao cliente.")}</p>
    <div className="mt-2 flex flex-wrap gap-4 font-semibold underline">
      {savedCode && <Link to={"/propostas-pro-max/" + savedCode}>Abrir nova proposta #{savedCode}</Link>}
      <Link to="/propostas-pro-max">Voltar às propostas</Link>
    </div>
  </aside>;
}
export function normalizedName(value: unknown) {
  return String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
}
