import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { LogOut } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";

type Account = { name: string; email: string; avatar: string | null };

function initials(name: string, email: string) {
  const parts = (name || email || "Usuário").trim().split(/\s+/).filter(Boolean);
  return (parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : parts[0].slice(0, 2)).toUpperCase();
}

export default function SidebarAccount({ collapsed, onNavigate }: { collapsed: boolean; onNavigate: () => void }) {
  const navigate = useNavigate();
  const [account, setAccount] = useState<Account>({ name: "", email: "", avatar: null });
  const [signingOut, setSigningOut] = useState(false);
  useEffect(() => {
    let alive = true;
    let generation = 0;
    let refresh: ReturnType<typeof setTimeout> | undefined;
    async function loadAccount() {
      const current = ++generation;
      const { data: { user }, error } = await supabase.auth.getUser();
      if (!alive || current !== generation) return;
      if (error || !user) { navigate("/login", { replace: true }); return; }
      const email = user.email || "";
      const metadata = user.user_metadata || {};
      const fallbackName = String(metadata.nome || metadata.full_name || email || "Usuário");
      setAccount({ name: fallbackName, email, avatar: null });
      const { data: row } = await supabase.from("users").select("nome,avatar_url").eq("auth_user_id", user.id).maybeSingle();
      if (!alive || current !== generation) return;
      const name = row?.nome || fallbackName;
      const path = row?.avatar_url || metadata.avatar_url;
      setAccount({ name, email, avatar: null });
      if (!path) return;
      let avatar: string | null = null;
      if (path.startsWith("https://") || path.startsWith("http://")) avatar = path;
      else {
        const { data } = await supabase.storage.from("avatars").createSignedUrl(path, 3600);
        avatar = data?.signedUrl || null;
        if (avatar && alive && current === generation) refresh = setTimeout(() => void loadAccount(), 55 * 60 * 1000);
      }
      if (alive && current === generation) setAccount({ name, email, avatar });
    }
    const safeLoad = () => { void loadAccount().catch(() => {}); };
    safeLoad();
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!session) { generation++; setAccount({ name: "", email: "", avatar: null }); return; }
      setTimeout(() => { if (alive) safeLoad(); }, 0);
    });
    return () => { alive = false; generation++; if (refresh) clearTimeout(refresh); listener.subscription.unsubscribe(); };
  }, [navigate]);

  async function signOut() {
    setSigningOut(true);
    try { await supabase.auth.signOut(); }
    finally { navigate("/login", { replace: true }); setSigningOut(false); }
  }
  return (
    <div className={`cm-sidebar-account ${collapsed ? "is-collapsed" : ""}`}>
      <Link to="/perfil" onClick={onNavigate} className="cm-account-link" title="Meu Perfil" aria-label={`Meu Perfil, ${account.name || "usuário"}`}>
        <span className="cm-account-avatar">
          {account.avatar ? <img src={account.avatar} alt="" onError={() => setAccount(a => ({ ...a, avatar: null }))} /> : initials(account.name, account.email)}
        </span>
        {!collapsed && <span className="cm-account-text"><strong>{account.name || "Usuário"}</strong><small>{account.email || "Carregando e-mail…"}</small></span>}
      </Link>
      <button type="button" className="cm-account-signout" onClick={() => void signOut()} disabled={signingOut} title="Sair" aria-label="Sair do CRM">
        <LogOut size={17} aria-hidden />
      </button>
    </div>
  );
}
