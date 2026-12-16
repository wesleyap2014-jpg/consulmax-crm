import {roteiro} from "./roteiroMax";
import React from "react";
import { CsRecord } from "./customerSuccessModel";
import { AnswerButtons, Field } from "./CustomerSuccessControls";

export default function Costs({ f, set }: { f: CsRecord; set: (v: CsRecord) => void }) {
  return (
    <section className="rounded-2xl border p-4">
      <h4 className="mb-3 font-extrabold">5. Parcelas, reajustes e custos</h4>
      <div className="space-y-3">
        <Field label={roteiro[11]}>
          <AnswerButtons value={f.reajustes || ""} onChange={(v) => set({ ...f, reajustes: v })} />
        </Field>
        <Field label={roteiro[12]}>
          <AnswerButtons value={f.custos || ""} onChange={(v) => set({ ...f, custos: v })} />
        </Field>
        <Field label={roteiro[13]}>
          <AnswerButtons value={f.vencimento || ""} onChange={(v) => set({ ...f, vencimento: v })} />
        </Field>
      </div>
    </section>
  );
}
