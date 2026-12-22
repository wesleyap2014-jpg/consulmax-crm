import { useEffect, useRef, useState } from "react";

const formatBRLNumber = (value: number) => new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number.isFinite(value) ? value : 0);
const parseBRL = (text: string) => {
  const cleaned = text.trim().replace(/[^\d,.-]/g, "");
  const normalized = cleaned.includes(",")
    ? cleaned.replace(/\./g, "").replace(",", ".")
    : /^\d{1,3}(\.\d{3})+$/.test(cleaned) ? cleaned.replace(/\./g, "") : cleaned;
  const value = Number(normalized);
  return Number.isFinite(value) ? Math.max(0, value) : 0;
};

type Props = { value: number; onChange: (value: number) => void; label: string; className?: string; compact?: boolean };

export default function CurrencyInput({ value, onChange, label, className = "", compact = false }: Props) {
  const [draft, setDraft] = useState(() => formatBRLNumber(value));
  const focused = useRef(false);
  useEffect(() => { if (!focused.current) setDraft(formatBRLNumber(value)); }, [value]);
  return <div className={`flex min-h-[54px] items-center rounded-2xl border border-slate-200 bg-white shadow-sm transition focus-within:border-[#B5A573] focus-within:ring-4 focus-within:ring-amber-100 ${compact ? "min-h-11 rounded-xl" : ""} ${className}`}>
    <span aria-hidden="true" className={`pl-4 font-semibold text-slate-400 ${compact ? "text-xs pl-3" : "text-sm"}`}>R$</span>
    <input
      type="text"
      inputMode="decimal"
      aria-label={label}
      placeholder="0,00"
      value={draft}
      onFocus={() => { focused.current = true; }}
      onChange={event => { const next = event.target.value; setDraft(next); onChange(parseBRL(next)); }}
      onBlur={() => { focused.current = false; const formatted = formatBRLNumber(parseBRL(draft)); setDraft(formatted); onChange(parseBRL(formatted)); }}
      className={`w-full min-w-0 bg-transparent py-3 pl-2 pr-4 text-right font-bold tabular-nums text-[#1E293F] outline-none ${compact ? "text-sm py-2 pl-1 pr-3" : "text-lg"}`}
    />
  </div>;
}
