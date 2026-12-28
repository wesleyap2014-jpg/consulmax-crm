/**
 * Parcelas anteriores à contemplação. A antecipação é parte da taxa
 * administrativa e é cobrada separadamente nas parcelas configuradas.
 */
export function calcularBaseParcelinhaEmbracon({
  credito, prazo, taxaAdm, fundoReserva, antecipacao, fator, reduzirCategoria,
}: {
  credito: number;
  prazo: number;
  taxaAdm: number;
  fundoReserva: number;
  antecipacao: number;
  fator: number;
  reduzirCategoria: boolean;
}) {
  const admLiquida = Math.max(0, taxaAdm - antecipacao);
  const base = reduzirCategoria
    ? credito * (1 + taxaAdm + fundoReserva - Math.min(taxaAdm, Math.max(0, antecipacao))) * fator
    : credito * fator + credito * admLiquida + credito * fundoReserva * fator;
  return base / Math.max(1, prazo);
}
