// One shared export per execution. Retry only the read, never the persistence.
export const BBC_SOURCE_ERROR = "BBC_SOURCE_UNAVAILABLE:";
export const BBC_RETRY_DELAYS = [5000, 15000] as const;
export async function retryJobsSnapshot<T>(
  read: () => Promise<T>,
  wait: (ms:number) => Promise<unknown> = ms => new Promise(resolve => setTimeout(resolve,ms)),
  onRetry: (attempt:number, waitMs:number) => void = () => {},
): Promise<T> {
  for (let attempt=1; attempt<=3; attempt++) {
    try { return await read(); }
    catch (error) {
      const reason = String((error as Error)?.message || error);
      // Configuration is deterministic; do not retry invalid secret/URL settings.
      if (attempt===3 || /Secret ausente|BB_ROBOT_PORTAL_URL deve apontar|credenciais recusadas|destino inesperado/i.test(reason)) {
        const stage=reason.match(/^BBC_STAGE:([a-z_]+): (.+)$/);
        const detail = stage ? "etapa "+stage[1]+": "+stage[2]
          : /timeout|timed out/i.test(reason) ? "tempo limite de carregamento excedido"
          : /Secret ausente|BB_ROBOT_PORTAL_URL deve apontar/i.test(reason) ? "configuração do portal inválida"
          : /Exportação BBC\+|Excel BBC\+|BBC\+ inválid|Registro BBC\+ duplicado|Segmento BBC\+/i.test(reason) ? "exportação não passou na validação"
          : "não foi possível acessar ou validar a exportação";
        throw new Error(BBC_SOURCE_ERROR+" Não foi possível obter a exportação compartilhada do BBC+ ("+detail+"). Dados de disponibilidade preservados.");
      }
      const ms=BBC_RETRY_DELAYS[attempt-1];
      onRetry(attempt+1,ms);
      await wait(ms);
    }
  }
  throw new Error(BBC_SOURCE_ERROR+" Exportação não concluída.");
}
export function isJobsSourceError(error:unknown) {
  return String((error as Error)?.message || error || "").startsWith(BBC_SOURCE_ERROR);
}
export function skipJobsSegments(progress:any, segments:string[], error:string) {
  progress.groupsSourceError=error.replace(BBC_SOURCE_ERROR,"").trim();
  for(const segment of segments) {
    if(progress.segments[segment]?.status==="done" || progress.segments[segment]?.status==="error") continue;
    progress.segments[segment]={status:"skipped",message:"Não consultado: exportação BBC+ indisponível. Cadastro preservado."};
  }
}
export function groupFailureCounts(progress:any) {
  const results=Object.values(progress.segments || {}) as any[];
  const segmentsSuccess=results.filter(s=>s.status==="done").length;
  const segmentsError=results.filter(s=>s.status==="error").length;
  const segmentsSkipped=results.filter(s=>s.status==="skipped").length;
  const groupsSourceFailures=progress.groupsSourceError ? 1 : 0;
  // A single shared export failure counts once, not once per segment.
  return {segmentsSuccess,segmentsError,segmentsSkipped,groupsSourceFailures,failures:segmentsError+groupsSourceFailures};
}
