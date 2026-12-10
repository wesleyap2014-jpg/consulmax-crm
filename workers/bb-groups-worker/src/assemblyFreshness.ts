export function groupNumberKey(value: unknown): string {
  const raw = String(value ?? "").trim();
  if (!/^\d{1,6}$/.test(raw)) return "";
  return raw.padStart(6, "0");
}

export function assemblyDateKey(value: unknown): number | null {
  const s = String(value ?? "").trim();
  const br = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!br && !iso) return null;
  const [y,m,d] = br ? [Number(br[3]),Number(br[2]),Number(br[1])] : [Number(iso![1]),Number(iso![2]),Number(iso![3])];
  if (y < 1900 || y > 2200) return null;
  const stamp = Date.UTC(y,m-1,d);
  const check = new Date(stamp);
  return check.getUTCFullYear() === y && check.getUTCMonth() === m-1 && check.getUTCDate() === d ? stamp : null;
}

function assemblyNumber(value: unknown): number | null {
  const raw = String(value ?? "").trim();
  return /^\d{1,9}$/.test(raw) && Number(raw)>0 ? Number(raw) : null;
}

type Version = { dataAssembleia?: unknown; assembleia?: unknown };
export function compareAssemblyVersion(portal: Version, saved: Version): number | null {
  const a = assemblyDateKey(portal?.dataAssembleia);
  const b = assemblyDateKey(saved?.dataAssembleia);
  if (a === null || b === null) return null;
  if (a !== b) return Math.sign(a-b);
  const an = assemblyNumber(portal?.assembleia), bn = assemblyNumber(saved?.assembleia);
  return an === null || bn === null ? null : Math.sign(an-bn);
}

export function canReuseAssembly(portal: Version, saved: any): boolean {
  if (!saved || compareAssemblyVersion(portal,saved) !== 0) return false;
  if (!saved.updatedAt || !Number.isFinite(Date.parse(saved.updatedAt))) return false;
  return ["maiorPct","menorPct","medianaPct","qtdeContemplados"].every(k =>
    typeof saved[k] === "number" && Number.isFinite(saved[k]) && saved[k] >= 0) &&
    saved.maiorPct <= 1 && saved.menorPct <= saved.maiorPct && saved.medianaPct <= saved.maiorPct &&
    Number.isInteger(saved.qtdeContemplados);
}

export function latestAssemblyRow(rows: string[][], grupo: string) {
  const key = groupNumberKey(grupo);
  if (!key || key === "000000") return null;
  const matching = rows.filter(r => groupNumberKey(r[0]) === key && r.length >= 6);
  if (matching.some(r => assemblyDateKey(r[2]) === null || assemblyNumber(r[1]) === null))
    throw new Error("Data ou número de assembleia inválido na listagem BB.");
  return matching.sort((a,b) => (assemblyDateKey(b[2])! - assemblyDateKey(a[2])!) ||
    (assemblyNumber(b[1])! - assemblyNumber(a[1])!))[0] || null;
}
