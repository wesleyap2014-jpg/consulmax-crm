// src/lib/supabaseClient.ts
import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

if (!supabaseUrl || !supabaseAnonKey) {
  console.warn('[supabase] Variáveis VITE_SUPABASE_URL ou VITE_SUPABASE_ANON_KEY ausentes.');
}

// Capture o retorno antes de o cliente consumir o fragmento da URL.
let recoveryToken: string | null = null;
let recoveringByCode = false;
let invalidLink = false;
let loginCode: string | null = null;
if (typeof window !== "undefined" && window.location.pathname === "/login") {
  loginCode = new URLSearchParams(window.location.search).get("code");
  const hash = new URLSearchParams(window.location.hash.slice(1));
  if (hash.get("type") === "recovery") recoveryToken = hash.get("access_token");
  invalidLink = hash.has("error") || new URLSearchParams(window.location.search).has("error");
}

export function consumeRecovery(sessionToken?: string) {
  const matched = !!recoveryToken && recoveryToken === sessionToken;
  const expired = invalidLink || (!!recoveryToken && !matched);
  recoveryToken = null;
  invalidLink = false;
  const byCode = recoveringByCode;
  recoveringByCode = false;
  return { matched: matched || byCode, expired };
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: !loginCode,
  },
});

// Compartilhe a mesma troca de código entre montagens do React.
let exchange: Promise<boolean> | undefined;
export async function resolveLoginCode() {
  if (!loginCode) return;
  exchange ??= supabase.auth.exchangeCodeForSession(loginCode)
    .then(({ error, data }) => !error && !!data.session)
    .catch(() => false);
  const ok = await exchange;
  if (ok) recoveringByCode = true;
  else invalidLink = true;
  loginCode = null;
  window.history.replaceState(null, "", "/login");
}
