import React from "react";
import { CsRecord, WorkItem } from "./customerSuccessModel";
import Body from "./CustomerSuccessModalBody";
export default function Modal(p: {
  item: WorkItem;
  f: CsRecord;
  set: (v: CsRecord) => void;
  saving: boolean;
  userName: string;
  onAttempt: () => void;
  onSave: () => void;
  onReview: () => void;
  onClose: () => void;
}) {
  return (
    <>
      <div className="fixed inset-0 z-40 bg-black/45" onClick={p.onClose} />
      <div className="fixed left-1/2 top-1/2 z-50 max-h-[94vh] w-[min(1450px,97vw)] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b p-4">
          <h3 className="font-extrabold">
            {p.item.cliente?.nome || p.item.lead?.nome || "Cliente"}
          </h3>
          {(p.item as any).maxPiloto && (
            <span className="text-xs text-amber-900 bg-amber-50 rounded-lg p-2">
              Teste MAX #949 · Respostas do WhatsApp nos campos livres. Salvar
              grava na ficha oficial.
            </span>
          )}
          <button className="rounded-xl border px-3 py-2" onClick={p.onClose}>
            Fechar
          </button>
        </div>
        <Body {...p} />
      </div>
    </>
  );
}
