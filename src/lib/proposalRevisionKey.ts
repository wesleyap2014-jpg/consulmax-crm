export type ProposalVersion = { code: number; promax_revision?: number | null };
export function proposalRevisionKey(rows: ProposalVersion[]) {
  if (!rows.some(r => Number(r.promax_revision || 0) > 0)) return "0";
  return [...rows].sort((a,b) => a.code-b.code)
    .map(r => String(r.code) + ":" + String(r.promax_revision || 0)).join(",");
}
