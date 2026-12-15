import { supabase } from "./supabaseClient";

export async function savePassword(password: string, confirmation: string) {
  if (password.length < 8 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password))
    return "Use pelo menos 8 caracteres, com letras e números.";
  if (password !== password.trim()) return "Remova os espaços no início ou no fim da senha.";
  if (password !== confirmation) return "As senhas não coincidem.";
  const { error } = await supabase.auth.updateUser({
    password,
    data: { must_change_password: false, require_password_change: false },
  });
  if (!error) return null;
  if (error.code === "same_password") return "Escolha uma senha diferente da atual.";
  if (error.code === "weak_password") return "Escolha uma senha mais forte, com maiúsculas, minúsculas, números e símbolos.";
  if (error.status === 401 || error.status === 403) return "Sessão expirada. Volte ao login e solicite outro link.";
  return "Não foi possível salvar a senha. " + error.message;
}
