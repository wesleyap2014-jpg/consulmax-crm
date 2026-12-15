// src/pages/AlterarSenha.tsx
import React, { useEffect, useState } from "react";
import { supabase } from "@/lib/supabaseClient"; // mantenha seu caminho de client

import { savePassword } from "@/lib/savePassword";

export default function AlterarSenha() {
  const [email, setEmail] = useState<string>("");
  const [newPassword, setNewPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    (async () => {
      const { data } = await supabase.auth.getUser();
      setEmail(data.user?.email || "");
    })();
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (loading) return;
    try {
      setLoading(true);
      const problem = await savePassword(newPassword, confirm);
      if (problem) return alert(problem);
      window.location.replace("/");
    } catch (err: any) {
      alert(`Erro inesperado: ${err?.message || String(err)}`);
    } finally {
      setLoading(false);
    }
  }

  const noUser = !email;

  return (
    <div style={styles.page}>
      <div style={styles.card}>
        <h1 style={styles.title}>Alterar senha</h1>

        {noUser ? (
          <p style={styles.muted}>Você não está autenticado. Faça login para alterar a senha.</p>
        ) : (
          <>
            <p style={styles.muted}>
              Usuário logado: <b>{email}</b>
            </p>

            <form onSubmit={handleSubmit} style={styles.form}>
              <input
                type="password"
                placeholder="Nova senha"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                style={styles.input}
                autoComplete="new-password"
              />
              <input
                type="password"
                placeholder="Confirmar nova senha"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                style={styles.input}
                autoComplete="new-password"
              />
              <button type="submit" disabled={loading} style={styles.button}>
                {loading ? "Salvando..." : "Salvar nova senha"}
              </button>
            </form>

            <ul style={styles.hint}>
              <li>Mínimo de 8 caracteres.</li>
              <li>Deve conter letras e números.</li>
              <li>Após salvar, você voltará ao CRM.</li>
            </ul>
          </>
        )}
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: {
    minHeight: "100vh",
    display: "grid",
    placeItems: "center",
    background: "#f6f7f9",
    padding: 16,
    fontFamily: "Inter, system-ui, Arial",
    color: "#1f2937",
  },
  card: {
    width: "100%",
    maxWidth: 420,
    background: "#fff",
    borderRadius: 12,
    padding: 20,
    boxShadow: "0 10px 30px rgba(0,0,0,0.06)",
  },
  title: { margin: "0 0 12px", fontSize: 22, fontWeight: 800 },
  muted: { color: "#64748b", margin: "0 0 16px" },
  form: { display: "grid", gap: 10 },
  input: {
    padding: "12px 14px",
    borderRadius: 10,
    border: "1px solid #e5e7eb",
    outline: "none",
    fontSize: 14,
  },
  button: {
    padding: "12px 14px",
    borderRadius: 10,
    background: "#A11C27",
    color: "#fff",
    border: 0,
    cursor: "pointer",
    fontWeight: 700,
  },
  hint: { marginTop: 12, color: "#64748b", fontSize: 13, lineHeight: 1.5 },
};
