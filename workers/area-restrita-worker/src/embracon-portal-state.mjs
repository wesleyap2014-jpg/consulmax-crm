function allowed(value, hosts) {
  try {
    const u=new URL(value);
    return u.protocol==="https:" && hosts.includes(u.hostname.toLowerCase()) ? u : null;
  } catch { return null; }
}
export function isMicrosoftLogin(value) { return Boolean(allowed(value,["login.microsoftonline.com"])); }
export function isConvertPortal(value) { return Boolean(allowed(value,["www.convertmais.com.br","convertmais.com.br"])); }
export function isConvertLoginRoute(value) {
  const u=allowed(value,["www.convertmais.com.br","convertmais.com.br"]);
  return Boolean(u && /\/login\/?$/i.test(u.pathname));
}
export function classifyConvertPage(value, text, microsoftSeen) {
  if(!isConvertPortal(value)) return "browser_ready";
  if(/access denied|acesso negado|forbidden|request rejected|not authorized/i.test(text)) return "convert_access_denied";
  if(microsoftSeen && !isConvertLoginRoute(value) && String(text||"").trim().length>0 &&
     !/^(?:carregando|loading|aguarde)[.!…\s]*$/i.test(String(text).trim())) return "mapping_ready";
  return "waiting_portal_login";
}
