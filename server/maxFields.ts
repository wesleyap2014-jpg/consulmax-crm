type Answer = "" | "sim" | "parcial" | "nao" | "nao_soube";
const norm = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[.!,]+$/, "");
export function complemento(t: string) {
  return /^(?:depois que |assim que |quando |apos )(?:ela |a carta |a cota )?(?:(?:for|estiver|sair a) )?contempla(?:da|cao)$/.test(
    norm(t),
  );
}
function answer(t: string): Answer {
  const v = norm(t);
  if (
    /^(?:nao sei|nao lembro|nem lembro|sei nao|nao recordo|nao me lembro|desconheco|nao soube)\b/.test(
      v,
    )
  )
    return "nao_soube";
  if (/^(em parte|parcialmente|mais ou menos|um pouco|parcial)$/.test(v))
    return "parcial";
  if (
    /^(?:nao|n|nao foi|nao foi explicado|nao senti|nao me senti|nao houve|nao explicou|nao foi nao|nao me explicaram)$/.test(
      v,
    )
  )
    return "nao";
  if (
    /^(?:sim|s|sim foi|foi|foi sim|foi explicado|foi explicado sim|explicou|sim,? (?:foi|ele falou|o vendedor falou)|com certeza|sei|sei sim|claro|senti|fui)$/.test(
      v,
    )
  )
    return "sim";
  if (/^(?:foi|sim)[, ]+\d+\s*(?:dias?|mes(?:es)?|anos?)$/.test(v))
    return "sim";
  return "";
}
export function preencher(s: any) {
  const form: Record<string, string | boolean | number | null> = {
    contato_em: s.ultima_em || s.criado_em,
  };
  const texts: Record<number, string> = {
    0: "objetivo",
    1: "uso_credito",
    2: "credito",
    3: "parcela",
    4: "estrategia",
    5: "expectativa",
    15: "motivo_nota",
    19: "duvida_final",
  };
  const answers: Record<number, string> = {
    6: "contemplacao",
    9: "lance",
    10: "lance_embutido",
    11: "reajustes",
    12: "custos",
    13: "vencimento",
    16: "clareza",
  };
  const bools: Record<number, string> = {
    7: "promessa_prazo",
    8: "promessa_contemplacao",
    17: "pressao",
    18: "seguranca",
  };
  const notes: string[] = [],
    claims: string[] = [];
  for (const r of s.registros) {
    const i = r.etapa,
      t = String(r.texto).trim();
    if (i < 0 || r.tipo === "parar") continue;
    if (r.tipo === "duvida" || r.tipo === "ambos") notes.push("Dúvida · " + t);
    if (r.tipo === "duvida") continue;
    if (i === 2 && complemento(t) && form.uso_credito) {
      form.uso_credito += " " + t;
      notes.push("Crédito sem valor informado. Conferir a conversa.");
      continue;
    }
    if (i === 7 || i === 8)
      claims.push((i === 7 ? "Prazo apresentado — " : "Garantia — ") + t);
    if (texts[i]) {
      const value =
        r.tipo === "ambos" && [2, 3].includes(i) ? t.split(/[.!]\s+/)[0] : t;
      Object.assign(form, { [texts[i]]: value });
    } else if (i === 14) {
      const n = norm(t).match(/^(?:nota )?(10|[0-9])(?: de 10)?$/);
      if (n) form.nota_vendedor = Number(n[1]);
      else notes.push("Nota a conferir · " + t);
    } else if (i === 20) {
      notes.push("Convite Google · " + t);
      if (s.aviso === "Convite Google aceito pela Meta.") {
        form.google_review = true;
        form.google_review_em = s.google_em || null;
      }
    } else {
      const a = answer(t);
      if (answers[i] && a) Object.assign(form, { [answers[i]]: a });
      else if (bools[i] && ["sim", "nao"].includes(a))
        Object.assign(form, { [bools[i]]: a === "sim" });
      else notes.push("Conferir pergunta " + (i + 1) + " · " + t);
    }
  }
  if (claims.length) form.relato_promessa = claims.join("\n");
  if (notes.length) form.obs = notes.join("\n");
  if (s.relatorio?.providencia) form.providencia = s.relatorio.providencia;
  form.proximo_contato_em = s.retorno_em || null;
  return form;
}
