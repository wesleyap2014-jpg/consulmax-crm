import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity, BarChart3, Check, CheckCircle2, ChevronRight,
  Clock3, Dumbbell, HeartPulse, History, Loader2, Pencil, Play,
  Plus, Save, ShieldCheck, Trash2, X
} from "lucide-react";
import { supabase } from "@/lib/supabaseClient";

type Routine = { id: string; owner_id: string; title: string; description: string; sort_order: number };
type Exercise = {
  id: string; owner_id: string; routine_id: string; name: string;
  target_sets: number; target_reps: string; rest_seconds: number; position: number;
};
type WorkoutSession = {
  id: string; owner_id: string; routine_id: string | null;
  routine_title: string; started_at: string; completed_at: string | null;
};
type WorkoutSet = {
  id: string; owner_id: string; session_id: string; exercise_id: string;
  exercise_name: string; set_index: number; weight_kg: number | null;
  reps: number | null; seconds: number | null; done: boolean;
};

type Tab = "hoje" | "treinos" | "evolucao";
type ExerciseDraft = { name: string; target_sets: number; target_reps: string; rest_seconds: number };
const emptyExercise: ExerciseDraft = { name: "", target_sets: 3, target_reps: "10–12", rest_seconds: 60 };

const starter: Array<{ title: string; description: string; exercises: Array<[string, string]> }> = [
  { title: "Treino A", description: "Peito e tríceps", exercises: [
    ["Supino na máquina", "10–12"], ["Crucifixo na máquina", "10–12"],
    ["Tríceps na polia", "10–12"], ["Tríceps francês com halter", "10–12"]
  ] },
  { title: "Treino B", description: "Costas e bíceps", exercises: [
    ["Puxada frontal", "10–12"], ["Remada baixa", "10–12"],
    ["Rosca direta com halteres", "10–12"], ["Rosca martelo com halteres", "10–12"]
  ] },
  { title: "Treino C", description: "Pernas e glúteos", exercises: [
    ["Leg press", "10–12"], ["Cadeira extensora", "10–12"],
    ["Cadeira flexora", "10–12"], ["Agachamento com halter", "10–12"],
    ["Panturrilha em pé", "15"]
  ] },
  { title: "Treino D", description: "Ombros e abdômen", exercises: [
    ["Desenvolvimento com halteres", "10–12"], ["Elevação lateral", "10–12"],
    ["Prancha", "20–30 s"], ["Abdominal tradicional", "12–15"],
    ["Elevação pélvica no solo", "12–15"]
  ] }
];

const formatDay = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "short", year: "numeric" });
const parseNumber = (value: string): number | null => value.trim() === "" ? null : Number(value);
const isSeconds = (name: string, reps: string) => /prancha|isometr|segundo/i.test(name + " " + reps) || /\bs\b/i.test(reps);
const rounded = (n: number) => Number(n.toFixed(1));

function Trend({ values }: { values: number[] }) {
  if (!values.length) return <span className="text-xs text-slate-400">Sem cargas registradas</span>;
  if (values.length === 1) return <span className="text-xs text-slate-500">Primeiro registro: {values[0]} kg</span>;
  const min = Math.min(...values), max = Math.max(...values), spread = Math.max(max - min, 1);
  const pts = values.map((v, i) => String(5 + (i * 290) / (values.length - 1)) + "," + String(52 - ((v - min) / spread) * 46)).join(" ");
  return <svg role="img" aria-label="Evolução das cargas" viewBox="0 0 300 58" className="w-full h-14" preserveAspectRatio="none">
    <line x1="5" y1="52" x2="295" y2="52" stroke="#e2e8f0" strokeWidth="1" />
    <polyline points={pts} fill="none" stroke="#A11C27" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
    {values.map((v, i) => <circle key={i} cx={5 + (i * 290) / (values.length - 1)} cy={52 - ((v - min) / spread) * 46} r="3" fill="#A11C27" />)}
  </svg>;
}

export default function CuideSePage() {
  const [uid, setUid] = useState<string | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [tab, setTab] = useState<Tab>("hoje");
  const [routines, setRoutines] = useState<Routine[]>([]);
  const [exercises, setExercises] = useState<Exercise[]>([]);
  const [sessions, setSessions] = useState<WorkoutSession[]>([]);
  const [historySets, setHistorySets] = useState<WorkoutSet[]>([]);
  const [active, setActive] = useState<WorkoutSession | null>(null);
  const [sessionSets, setSessionSets] = useState<WorkoutSet[]>([]);
  const [selectedRoutine, setSelectedRoutine] = useState<string | null>(null);
  const [editingRoutine, setEditingRoutine] = useState<string | null>(null);
  const [routineForm, setRoutineForm] = useState({ title: "", description: "" });
  const [titleDraft, setTitleDraft] = useState("");
  const [descriptionDraft, setDescriptionDraft] = useState("");
  const [newExercise, setNewExercise] = useState<ExerciseDraft>(emptyExercise);
  const [editingExercise, setEditingExercise] = useState<string | null>(null);
  const [restRemaining, setRestRemaining] = useState(0);

  const showError = (e: unknown) => {
    setError(e instanceof Error ? e.message : String(e));
    setNotice("");
  };

  const load = useCallback(async (userId: string) => {
    const [r, e, s, rows] = await Promise.all([
      supabase.from("cuidese_routines").select("*").eq("owner_id", userId).order("sort_order"),
      supabase.from("cuidese_exercises").select("*").eq("owner_id", userId).order("position"),
      supabase.from("cuidese_sessions").select("*").eq("owner_id", userId).order("started_at", { ascending: false }).limit(150),
      supabase.from("cuidese_session_sets").select("*").eq("owner_id", userId).order("created_at", { ascending: false }).limit(1500)
    ]);
    if (r.error || e.error || s.error || rows.error) {
      throw r.error || e.error || s.error || rows.error;
    }
    const allSessions = (s.data || []) as WorkoutSession[];
    const allSets = (rows.data || []) as WorkoutSet[];
    setRoutines((r.data || []) as Routine[]);
    setExercises((e.data || []) as Exercise[]);
    setSessions(allSessions);
    setHistorySets(allSets);
    const ongoing = allSessions.find(item => !item.completed_at) || null;
    setActive(ongoing);
    setSessionSets(ongoing ? allSets.filter(item => item.session_id === ongoing.id) : []);
  }, []);

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const { data, error: authError } = await supabase.auth.getUser();
        if (authError) throw authError;
        if (!data.user) throw new Error("Entre na sua conta do CRM para acessar o Cuide-se.");
        if (!live) return;
        setUid(data.user.id);
        const optIn = await supabase.from("cuidese_opt_ins").select("owner_id").eq("owner_id", data.user.id).maybeSingle();
        if (optIn.error) throw optIn.error;
        if (optIn.data) { setAccepted(true); await load(data.user.id); }
      } catch (e) { if (live) showError(e); }
      finally { if (live) setLoading(false); }
    })();
    return () => { live = false; };
  }, [load]);

  useEffect(() => {
    if (!restRemaining) return;
    const id = window.setTimeout(() => setRestRemaining(v => Math.max(0, v - 1)), 1000);
    return () => window.clearTimeout(id);
  }, [restRemaining]);

  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true); setError(""); setNotice("");
    try { await fn(); }
    catch (e) { showError(e); }
    finally { setBusy(false); }
  };

  const ownExercises = (routineId: string) => exercises.filter(e => e.routine_id === routineId);
  const activeExercises = active ? ownExercises(active.routine_id || "") : [];
  const sessionExerciseIds = Array.from(new Set(sessionSets.map(s => s.exercise_id)));
  const sessionSections = sessionExerciseIds.map(id => ({
    id, name: sessionSets.find(s => s.exercise_id === id)?.exercise_name || "",
    config: activeExercises.find(e => e.id === id),
    sets: sessionSets.filter(s => s.exercise_id === id).sort((a, b) => a.set_index - b.set_index)
  }));
  const totalSets = sessionSets.length;
  const doneSets = sessionSets.filter(s => s.done).length;
  const pastFinished = sessions.filter(s => s.completed_at);
  const finishedWeek = pastFinished.filter(s => {
    const date = new Date(s.completed_at!);
    const start = new Date(); start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
    return date >= start;
  }).length;
  const lastWeight = (exerciseId: string, name: string): string => {
    const previous = historySets
      .filter(s => s.done && s.session_id !== active?.id && (s.exercise_id === exerciseId || s.exercise_name === name) && s.weight_kg !== null)
      .sort((a, b) => {
        const as = sessions.find(x => x.id === a.session_id)?.started_at || a.id;
        const bs = sessions.find(x => x.id === b.session_id)?.started_at || b.id;
        return bs.localeCompare(as);
      })[0];
    return previous ? String(previous.weight_kg) + " kg" : "Primeira vez";
  };
  const trends = useMemo(() => {
    const map = new Map<string, Map<string, number>>();
    for (const row of historySets) {
      if (!row.done || row.weight_kg === null) continue;
      const session = sessions.find(s => s.id === row.session_id);
      if (!session?.completed_at) continue;
      if (!map.has(row.exercise_name)) map.set(row.exercise_name, new Map());
      const bySession = map.get(row.exercise_name)!;
      bySession.set(row.session_id, Math.max(bySession.get(row.session_id) || 0, row.weight_kg));
    }
    return [...map.entries()].map(([name, bySession]) => ({
      name, values: [...bySession.entries()]
        .sort((a, b) => (sessions.find(s => s.id === a[0])?.started_at || "").localeCompare(sessions.find(s => s.id === b[0])?.started_at || ""))
        .map(item => rounded(item[1]))
    })).sort((a, b) => b.values.length - a.values.length);
  }, [historySets, sessions]);

  async function reload() { if (uid) await load(uid); }

  async function acceptUse() {
    if (!uid) return;
    await run(async () => {
      const { error: e } = await supabase.from("cuidese_opt_ins").insert({ owner_id: uid });
      if (e && e.code !== "23505") throw e;
      setAccepted(true);
      await reload();
    });
  }

  async function eraseAll() {
    if (!uid || !window.confirm("Apagar todos os treinos e registros do Cuide-se? Esta ação não pode ser desfeita.")) return;
    if (!window.confirm("Confirmar exclusão definitiva de todos os seus dados no Cuide-se?")) return;
    await run(async () => {
      const s = await supabase.from("cuidese_sessions").delete().eq("owner_id", uid);
      if (s.error) throw s.error;
      const r = await supabase.from("cuidese_routines").delete().eq("owner_id", uid);
      if (r.error) throw r.error;
      const o = await supabase.from("cuidese_opt_ins").delete().eq("owner_id", uid);
      if (o.error) throw o.error;
      setAccepted(false);
      setSelectedRoutine(null);
      setRestRemaining(0);
      setRoutines([]); setExercises([]); setSessions([]); setHistorySets([]); setActive(null); setSessionSets([]);
    });
  }

  async function addRoutine() {
    if (!uid || !titleDraft.trim()) { setError("Informe um nome para o treino."); return; }
    await run(async () => {
      const { data, error: e } = await supabase.from("cuidese_routines").insert({
        owner_id: uid, title: titleDraft.trim(), description: descriptionDraft.trim(), sort_order: routines.length
      }).select("id").single();
      if (e) throw e;
      setTitleDraft(""); setDescriptionDraft(""); setSelectedRoutine(data.id);
      await reload();
      setNotice("Treino criado. Agora adicione os exercícios.");
    });
  }

  async function updateRoutine() {
    if (!uid || !editingRoutine || !routineForm.title.trim()) { setError("Informe um nome válido para o treino."); return; }
    await run(async () => {
      const { error: e } = await supabase.from("cuidese_routines")
        .update({ title: routineForm.title.trim(), description: routineForm.description.trim() })
        .eq("id", editingRoutine).eq("owner_id", uid);
      if (e) throw e;
      setEditingRoutine(null); await reload();
    });
  }

  async function addModel() {
    if (!uid) return;
    await run(async () => {
      if (routines.length && !window.confirm("Adicionar os quatro treinos A, B, C e D aos seus treinos atuais?")) return;
      const createdIds: string[] = [];
      try {
        for (const [i, model] of starter.entries()) {
          const { data, error: er } = await supabase.from("cuidese_routines").insert({
            owner_id: uid, title: model.title, description: model.description, sort_order: routines.length + i
          }).select("id").single();
          if (er) throw er;
          createdIds.push(data.id);
          const { error: ee } = await supabase.from("cuidese_exercises").insert(model.exercises.map(([name, target_reps], position) => ({
            owner_id: uid, routine_id: data.id, name, target_reps, target_sets: 3, rest_seconds: 60, position
          })));
          if (ee) throw ee;
        }
      } catch (err) {
        if (createdIds.length) await supabase.from("cuidese_routines").delete().in("id", createdIds).eq("owner_id", uid);
        throw err;
      }
      await reload(); setNotice("Os quatro treinos foram adicionados.");
    });
  }

  async function saveExercise() {
    if (!uid || !selectedRoutine || !newExercise.name.trim()) { setError("Informe o nome do exercício."); return; }
    if (!Number.isInteger(newExercise.target_sets) || newExercise.target_sets < 1 || newExercise.target_sets > 10) {
      setError("Escolha de 1 a 10 séries."); return;
    }
    await run(async () => {
      const payload = {
        name: newExercise.name.trim(), target_sets: newExercise.target_sets,
        target_reps: newExercise.target_reps.trim() || "10–12",
        rest_seconds: Math.max(0, Math.min(600, newExercise.rest_seconds || 0))
      };
      if (editingExercise) {
        const { error: e } = await supabase.from("cuidese_exercises").update(payload)
          .eq("id", editingExercise).eq("owner_id", uid);
        if (e) throw e;
      } else {
        const { error: e } = await supabase.from("cuidese_exercises").insert({
          ...payload, owner_id: uid, routine_id: selectedRoutine, position: ownExercises(selectedRoutine).length
        });
        if (e) throw e;
      }
      setNewExercise(emptyExercise); setEditingExercise(null); await reload();
    });
  }

  async function deleteExercise(exercise: Exercise) {
    if (!uid || !window.confirm("Excluir " + exercise.name + " deste treino? O histórico continuará salvo.")) return;
    await run(async () => {
      const { error: e } = await supabase.from("cuidese_exercises").delete().eq("id", exercise.id).eq("owner_id", uid);
      if (e) throw e;
      await reload();
    });
  }

  async function deleteRoutine(routine: Routine) {
    if (!uid || !window.confirm("Excluir " + routine.title + "? Os treinos já realizados continuarão no histórico.")) return;
    await run(async () => {
      const { error: e } = await supabase.from("cuidese_routines").delete().eq("id", routine.id).eq("owner_id", uid);
      if (e) throw e;
      if (selectedRoutine === routine.id) setSelectedRoutine(null);
      await reload();
    });
  }

  async function startWorkout(routine: Routine) {
    if (!uid || active) return;
    const items = ownExercises(routine.id);
    if (!items.length) { setError("Adicione exercícios antes de iniciar."); return; }
    await run(async () => {
      const { data, error: e } = await supabase.from("cuidese_sessions").insert({
        owner_id: uid, routine_id: routine.id, routine_title: routine.title + (routine.description ? " · " + routine.description : "")
      }).select("*").single();
      if (e) throw e;
      const newSession = data as WorkoutSession;
      const rows = items.flatMap(ex => Array.from({ length: ex.target_sets }, (_, i) => ({
        owner_id: uid, session_id: newSession.id, exercise_id: ex.id, exercise_name: ex.name,
        set_index: i + 1, weight_kg: null, reps: null, seconds: null, done: false
      })));
      const { error: se } = await supabase.from("cuidese_session_sets").insert(rows);
      if (se) {
        await supabase.from("cuidese_sessions").delete().eq("id", newSession.id).eq("owner_id", uid);
        throw se;
      }
      await reload(); setTab("hoje");
      setNotice("Treino iniciado! Registre uma série de cada vez.");
    });
  }

  async function cancelWorkout() {
    if (!uid || !active || !window.confirm("Descartar este treino em andamento? As séries registradas nesta sessão serão apagadas.")) return;
    await run(async () => {
      const { error: e } = await supabase.from("cuidese_sessions").delete().eq("id", active.id).eq("owner_id", uid);
      if (e) throw e;
      setRestRemaining(0); await reload();
      setNotice("Treino descartado.");
    });
  }

  function patchSet(setId: string, field: "weight_kg" | "reps" | "seconds", value: number | null) {
    setSessionSets(rows => rows.map(r => r.id === setId ? { ...r, [field]: value } : r));
  }

  async function saveSet(row: WorkoutSet, timed: boolean, restSeconds: number) {
    if (!uid) return;
    if (timed ? !row.seconds || row.seconds < 1 : !row.reps || row.reps < 1) {
      setError(timed ? "Preencha os segundos antes de concluir." : "Preencha as repetições antes de concluir.");
      return;
    }
    await run(async () => {
      const { error: e } = await supabase.from("cuidese_session_sets")
        .update({ weight_kg: row.weight_kg, reps: row.reps, seconds: row.seconds, done: true })
        .eq("id", row.id).eq("owner_id", uid);
      if (e) throw e;
      setSessionSets(v => v.map(s => s.id === row.id ? { ...row, done: true } : s));
      setRestRemaining(restSeconds);
      // Atualiza o histórico depois de salvar para permitir retomar a sessão.
      setHistorySets(v => v.map(s => s.id === row.id ? { ...row, done: true } : s));
    });
  }

  async function unlockSet(row: WorkoutSet) {
    if (!uid) return;
    await run(async () => {
      const { error: e } = await supabase.from("cuidese_session_sets").update({ done: false })
        .eq("id", row.id).eq("owner_id", uid);
      if (e) throw e;
      setSessionSets(v => v.map(s => s.id === row.id ? { ...s, done: false } : s));
      setHistorySets(v => v.map(s => s.id === row.id ? { ...s, done: false } : s));
    });
  }

  async function finishWorkout() {
    if (!uid || !active || !doneSets) { setError("Conclua pelo menos uma série antes de finalizar."); return; }
    if (doneSets < totalSets && !window.confirm("Ainda há séries pendentes. Finalizar mesmo assim?")) return;
    await run(async () => {
      const { error: e } = await supabase.from("cuidese_sessions")
        .update({ completed_at: new Date().toISOString() }).eq("id", active.id).eq("owner_id", uid);
      if (e) throw e;
      setRestRemaining(0); await reload(); setTab("evolucao");
      setNotice("Treino concluído! Seu histórico foi salvo.");
    });
  }

  const panel = "rounded-2xl border border-slate-200 bg-white p-4 shadow-sm";
  const primary = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#A11C27] px-4 py-2 text-sm font-semibold text-white active:scale-[.98] disabled:opacity-50";
  const secondary = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 active:bg-slate-50 disabled:opacity-50";
  const input = "min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-base text-slate-900 outline-none focus:border-[#A11C27] focus:ring-2 focus:ring-red-100";
  const heading = "text-lg font-bold tracking-tight text-[#1E293F]";

  if (loading) return <div className="flex min-h-[50vh] items-center justify-center gap-2 text-slate-500"><Loader2 className="animate-spin" /> Abrindo Cuide-se…</div>;

  if (!uid) return <div role="alert" className="mx-auto max-w-lg rounded-2xl bg-red-50 p-5 text-red-800">{error || "É necessário entrar no CRM para acessar."}</div>;

  if (!accepted) return <main className="mx-auto max-w-lg space-y-5 p-4 pt-8">
    <div className="rounded-3xl bg-[#1E293F] p-6 text-white"><HeartPulse size={30} className="mb-3 text-[#E0CE8C]"/><h1 className="text-2xl font-bold">Cuide-se</h1><p className="mt-2 text-sm text-slate-200">Um espaço voluntário para organizar seus treinos e acompanhar sua evolução.</p></div>
    <div className={panel + " space-y-3"}><h2 className={heading}>Antes de começar</h2><p className="text-sm text-slate-600">Os dados que você registrar serão vinculados à sua conta, protegidos por permissões individuais e não serão usados nas metas ou avaliações comerciais da equipe.</p><p className="text-sm text-slate-600">Você decide se deseja usar este recurso e poderá apagar seus registros quando quiser. Seu uso não é obrigatório.</p>
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    <button disabled={busy || Boolean(error)} className={primary + " w-full"} onClick={acceptUse}><CheckCircle2 size={18}/> Concordo e quero usar</button>
    <a href="/inicio" className={secondary + " w-full"}>Agora não</a></div>
  </main>;

  return <main className="mx-auto w-full max-w-5xl space-y-4 px-2 pb-28 pt-3 sm:px-4 sm:pt-5">
    <header className="flex flex-wrap items-center justify-between gap-3 rounded-3xl bg-[#1E293F] p-5 text-white">
      <div>
        <div className="mb-1 flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-[#E0CE8C]"><HeartPulse size={17}/> Bem-estar pessoal</div>
        <h1 className="text-2xl font-bold">Cuide-se</h1>
        <p className="mt-1 text-sm text-slate-200">Seu treino, no seu ritmo.</p>
      </div>
      <div className="flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-3 py-2 text-xs text-slate-100"><ShieldCheck size={16}/> Somente você vê seus dados</div>
    </header>

    {error && <div role="alert" className="flex items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
      <span>{error}</span><button aria-label="Fechar aviso" onClick={() => setError("")}><X size={18}/></button>
    </div>}
    {notice && <div role="status" className="flex items-start justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
      <span>{notice}</span><button aria-label="Fechar aviso" onClick={() => setNotice("")}><X size={18}/></button>
    </div>}

    <nav aria-label="Áreas do Cuide-se" className="hidden gap-2 rounded-2xl bg-slate-100 p-1 sm:flex">
      {([["hoje","Treinar agora",Dumbbell],["treinos","Meus treinos",Activity],["evolucao","Minha evolução",BarChart3]] as const).map(([key, label, Icon]) => (
        <button key={key} type="button" className={"flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl px-3 text-sm font-semibold " + (tab === key ? "bg-white text-[#A11C27] shadow-sm" : "text-slate-600")} onClick={() => setTab(key)}>
          <Icon size={18}/>{label}
        </button>
      ))}
    </nav>

    {tab === "hoje" && <>
      <div className="grid grid-cols-2 gap-3">
        <div className={panel}><div className="text-xs text-slate-500">Treinos na semana</div><div className="mt-1 text-3xl font-bold text-[#1E293F]">{finishedWeek}</div></div>
        <div className={panel}><div className="text-xs text-slate-500">Treinos concluídos</div><div className="mt-1 text-3xl font-bold text-[#1E293F]">{pastFinished.length}</div></div>
      </div>

      {active ? <section className="space-y-4">
        <div className={panel}>
          <div className="flex items-center justify-between gap-2 text-sm text-[#A11C27]"><span className="flex items-center gap-2"><Play size={16}/> Em andamento</span><button className="text-xs font-semibold text-slate-500 underline" onClick={cancelWorkout} disabled={busy}>Descartar</button></div>
          <h2 className="mt-1 text-xl font-bold text-[#1E293F]">{active.routine_title}</h2>
          <p className="mt-1 text-xs text-slate-500">Iniciado em {formatDay(active.started_at)}. Você pode sair do CRM e continuar depois.</p>
          <div className="mt-4 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-[#A11C27] transition-all" style={{ width: (totalSets ? doneSets * 100 / totalSets : 0) + "%" }} /></div>
          <p className="mt-2 text-sm font-semibold text-slate-700">{doneSets} de {totalSets} séries concluídas</p>
          {restRemaining > 0 && <div className="mt-3 flex items-center justify-between rounded-xl bg-amber-50 p-3 text-sm text-amber-900"><span className="flex items-center gap-2"><Clock3 size={18}/> Descanso: {restRemaining}s</span><button onClick={() => setRestRemaining(0)} className="font-semibold underline">Pular</button></div>}
        </div>
        {sessionSections.map(section => <article key={section.id} className={panel + " space-y-3"}>
          <div>
            <h3 className="font-semibold text-[#1E293F]">{section.name}</h3>
            <p className="mt-1 text-xs text-slate-500">Última carga: {lastWeight(section.id, section.name)} · Descanso {section.config?.rest_seconds ?? 60}s</p>
          </div>
          {section.sets.map(row => {
            const timed = isSeconds(row.exercise_name, section.config?.target_reps || "");
            return <div key={row.id} className={"rounded-xl border p-3 " + (row.done ? "border-emerald-200 bg-emerald-50/60" : "border-slate-200 bg-slate-50/60")}>
              <div className="mb-2 flex items-center justify-between"><span className="text-sm font-bold text-slate-700">Série {row.set_index}</span>{row.done && <span className="flex items-center gap-1 text-xs font-semibold text-emerald-700"><CheckCircle2 size={15}/> Feita</span>}</div>
              <div className="grid grid-cols-2 gap-2">
                {!timed && <label className="text-xs text-slate-500">Peso (kg)<input aria-label={"Peso da série " + row.set_index} className={input + " mt-1"} type="number" step="0.5" min="0" inputMode="decimal" value={row.weight_kg ?? ""} onChange={e => patchSet(row.id, "weight_kg", parseNumber(e.target.value))} disabled={row.done || busy} placeholder="kg"/></label>}
                <label className={"text-xs text-slate-500 " + (timed ? "col-span-2" : "")}>{timed ? "Tempo (segundos)" : "Repetições"}
                  <input aria-label={(timed ? "Segundos" : "Repetições") + " da série " + row.set_index} className={input + " mt-1"} type="number" step="1" min="0" inputMode="numeric" value={(timed ? row.seconds : row.reps) ?? ""} onChange={e => patchSet(row.id, timed ? "seconds" : "reps", parseNumber(e.target.value))} disabled={row.done || busy} placeholder={timed ? "30" : "12"} />
                </label>
              </div>
              <button type="button" disabled={busy} onClick={() => row.done ? unlockSet(row) : saveSet(row, timed, section.config?.rest_seconds ?? 60)} className={(row.done ? secondary : primary) + " mt-3 w-full"}>
                {row.done ? <><Pencil size={17}/> Corrigir série</> : <><Check size={18}/> Concluir série</>}
              </button>
            </div>;
          })}
        </article>)}
        <button type="button" disabled={busy || !doneSets} className={primary + " w-full"} onClick={finishWorkout}><CheckCircle2 size={19}/> Finalizar treino</button>
      </section> : <>
        <section className={panel + " space-y-3"}>
          <h2 className={heading}>Qual treino vamos fazer?</h2>
          <p className="text-sm text-slate-500">Escolha um treino para começar. Acompanhe as séries aqui, sem planilhas.</p>
          {routines.length === 0 ? <div className="space-y-3 rounded-xl bg-slate-50 p-4">
            <p className="text-sm font-medium text-slate-700">Ainda não há treinos cadastrados.</p>
            <button disabled={busy} onClick={addModel} className={primary + " w-full"}><Plus size={18}/> Adicionar modelo A, B, C, D</button>
            <button onClick={() => setTab("treinos")} className={secondary + " w-full"}>Criar do zero</button>
          </div> : routines.map(r => <div key={r.id} className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-3">
            <div className="min-w-0"><div className="font-semibold text-[#1E293F]">{r.title}</div><div className="text-xs text-slate-500">{r.description} · {ownExercises(r.id).length} exercícios</div></div>
            <button onClick={() => startWorkout(r)} disabled={busy || !ownExercises(r.id).length} className={primary}><Play size={17}/> Iniciar</button>
          </div>)}
        </section>
      </>}
    </>}

    {tab === "treinos" && <section className="space-y-4">
      <div className={panel + " space-y-3"}>
        <h2 className={heading}>Meus treinos</h2>
        <p className="text-sm text-slate-500">Crie livremente e ajuste os exercícios a qualquer momento.</p>
        <label className="block text-sm font-medium text-slate-700">Nome do treino<input className={input + " mt-1"} value={titleDraft} maxLength={90} placeholder="Ex.: Treino de segunda" onChange={e => setTitleDraft(e.target.value)} /></label>
        <label className="block text-sm font-medium text-slate-700">Descrição (opcional)<input className={input + " mt-1"} value={descriptionDraft} placeholder="Ex.: Peito e tríceps" onChange={e => setDescriptionDraft(e.target.value)} /></label>
        <button disabled={busy || !titleDraft.trim()} className={primary + " w-full"} onClick={addRoutine}><Plus size={18}/> Criar treino</button>
        <button disabled={busy} className={secondary + " w-full"} onClick={addModel}>Adicionar modelo A, B, C, D</button>
      </div>

      {routines.map(r => <article key={r.id} className={panel + " space-y-3"}>
        <div className="flex items-start justify-between gap-2">
          <button onClick={() => { setSelectedRoutine(selectedRoutine === r.id ? null : r.id); setEditingExercise(null); setNewExercise(emptyExercise); }} className="flex min-w-0 flex-1 items-center gap-2 text-left">
            <div><h3 className="font-bold text-[#1E293F]">{r.title}</h3><p className="text-xs text-slate-500">{r.description || "Sem descrição"} · {ownExercises(r.id).length} exercícios</p></div>
            <ChevronRight className={"ml-auto shrink-0 transition-transform " + (selectedRoutine === r.id ? "rotate-90" : "")} size={18}/>
          </button>
          <button type="button" aria-label={"Renomear " + r.title} onClick={() => { setSelectedRoutine(r.id); setEditingRoutine(r.id); setRoutineForm({ title: r.title, description: r.description }); }} className="rounded-lg p-2 text-slate-600 hover:bg-slate-50"><Pencil size={19}/></button>
          <button type="button" aria-label={"Excluir " + r.title} onClick={() => deleteRoutine(r)} className="rounded-lg p-2 text-red-600 hover:bg-red-50"><Trash2 size={19}/></button>
        </div>
        {selectedRoutine === r.id && <div className="space-y-3 border-t border-slate-100 pt-3">
          {editingRoutine === r.id && <div className="space-y-2 rounded-xl bg-amber-50 p-3">
            <label className="block text-xs text-slate-600">Nome<input className={input + " mt-1"} value={routineForm.title} onChange={e => setRoutineForm(v => ({...v, title: e.target.value}))} maxLength={90}/></label>
            <label className="block text-xs text-slate-600">Descrição<input className={input + " mt-1"} value={routineForm.description} onChange={e => setRoutineForm(v => ({...v, description: e.target.value}))}/></label>
            <div className="flex gap-2"><button className={primary + " flex-1"} onClick={updateRoutine} disabled={busy || !routineForm.title.trim()}>Salvar nome</button><button className={secondary} onClick={() => setEditingRoutine(null)}>Cancelar</button></div>
          </div>}
          {ownExercises(r.id).map((ex, i) => <div key={ex.id} className="flex items-center gap-2 rounded-xl bg-slate-50 p-3">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white text-xs font-bold text-slate-500">{i + 1}</span>
            <div className="min-w-0 flex-1"><p className="text-sm font-semibold text-slate-800">{ex.name}</p><p className="text-xs text-slate-500">{ex.target_sets} séries · {ex.target_reps} · {ex.rest_seconds}s</p></div>
            <button type="button" aria-label={"Editar " + ex.name} onClick={() => { setEditingExercise(ex.id); setNewExercise({ name: ex.name, target_sets: ex.target_sets, target_reps: ex.target_reps, rest_seconds: ex.rest_seconds }); }} className="rounded-lg p-2 text-slate-600"><Pencil size={18}/></button>
            <button type="button" aria-label={"Excluir " + ex.name} onClick={() => deleteExercise(ex)} className="rounded-lg p-2 text-red-600"><Trash2 size={18}/></button>
          </div>)}
          <div className="space-y-3 rounded-xl border border-dashed border-slate-300 p-3">
            <h4 className="text-sm font-semibold text-slate-700">{editingExercise ? "Editar exercício" : "Adicionar exercício"}</h4>
            <label className="block text-xs text-slate-600">Exercício<input className={input + " mt-1"} placeholder="Ex.: Remada baixa" value={newExercise.name} maxLength={120} onChange={e => setNewExercise(v => ({...v, name: e.target.value}))}/></label>
            <div className="grid grid-cols-3 gap-2">
              <label className="text-xs text-slate-600">Séries<input className={input + " mt-1"} type="number" min="1" max="10" inputMode="numeric" value={newExercise.target_sets} onChange={e => setNewExercise(v => ({...v, target_sets: Number(e.target.value)}))}/></label>
              <label className="text-xs text-slate-600">Repetições<input className={input + " mt-1"} value={newExercise.target_reps} maxLength={30} onChange={e => setNewExercise(v => ({...v, target_reps: e.target.value}))}/></label>
              <label className="text-xs text-slate-600">Descanso (s)<input className={input + " mt-1"} type="number" min="0" max="600" inputMode="numeric" value={newExercise.rest_seconds} onChange={e => setNewExercise(v => ({...v, rest_seconds: Number(e.target.value)}))}/></label>
            </div>
            <div className="flex gap-2"><button disabled={busy || !newExercise.name.trim()} onClick={saveExercise} className={primary + " flex-1"}><Save size={17}/>{editingExercise ? "Salvar alterações" : "Adicionar"}</button>
              {editingExercise && <button className={secondary} onClick={() => {setEditingExercise(null);setNewExercise(emptyExercise);}}><X size={17}/></button>}
            </div>
          </div>
        </div>}
      </article>)}
      {routines.length === 0 && <p className="text-center text-sm text-slate-500">Crie um treino acima ou use o modelo pronto para começar.</p>}
    </section>}

    {tab === "evolucao" && <section className="space-y-4">
      <div className={panel}>
        <h2 className={heading}>Minha evolução</h2>
        <p className="mt-1 text-sm text-slate-500">Acompanhe as cargas e sua frequência. Dados privados e sem ranking.</p>
        <div className="mt-4 grid grid-cols-2 gap-3">
          <div className="rounded-xl bg-slate-50 p-3"><div className="text-xs text-slate-500">Esta semana</div><div className="text-2xl font-bold text-[#1E293F]">{finishedWeek}</div><div className="text-xs text-slate-500">treinos</div></div>
          <div className="rounded-xl bg-slate-50 p-3"><div className="text-xs text-slate-500">Total concluído</div><div className="text-2xl font-bold text-[#1E293F]">{pastFinished.length}</div><div className="text-xs text-slate-500">sessões recentes</div></div>
        </div>
      </div>
      <div className={panel + " space-y-3"}>
        <h3 className="font-semibold text-[#1E293F]">Progressão de cargas</h3>
        {trends.length ? trends.slice(0, 12).map(t => <div key={t.name} className="rounded-xl border border-slate-100 p-3">
          <div className="flex items-center justify-between gap-3"><span className="text-sm font-semibold text-slate-700">{t.name}</span><span className="shrink-0 text-sm font-bold text-[#A11C27]">{Math.max(...t.values)} kg</span></div>
          <Trend values={t.values}/><p className="text-xs text-slate-400">{t.values.length} sessões com carga · maior carga por sessão</p>
        </div>) : <p className="text-sm text-slate-500">Seus gráficos aparecem depois dos primeiros treinos registrados.</p>}
      </div>
      <div className={panel + " space-y-3"}>
        <h3 className="flex items-center gap-2 font-semibold text-[#1E293F]"><History size={18}/> Histórico</h3>
        {pastFinished.length ? pastFinished.slice(0, 30).map(s => <div key={s.id} className="flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
          <div><p className="font-semibold text-sm text-slate-800">{s.routine_title}</p><p className="text-xs text-slate-500">{formatDay(s.completed_at!)}</p></div><div className="text-xs font-medium text-slate-500">{historySets.filter(row => row.session_id === s.id && row.done).length} séries</div>
        </div>) : <p className="text-sm text-slate-500">Nenhum treino concluído por enquanto.</p>}
      </div>
      <p className="px-1 text-center text-xs text-slate-500">Bioimpedância e medidas corporais poderão ser incluídas numa próxima versão, com controles de privacidade específicos.</p>
      <button type="button" disabled={busy} onClick={eraseAll} className={secondary + " w-full text-red-700"}><Trash2 size={16}/> Apagar todos os meus dados do Cuide-se</button>
    </section>}

    <nav aria-label="Navegação móvel do Cuide-se" className="fixed inset-x-0 bottom-0 z-30 flex border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-6px_25px_rgba(0,0,0,.06)] backdrop-blur sm:hidden">
      {([["hoje","Treinar",Dumbbell],["treinos","Treinos",Activity],["evolucao","Evolução",BarChart3]] as const).map(([key, label, Icon]) => (
        <button key={key} type="button" onClick={() => { setTab(key); window.scrollTo({ top: 0, behavior: "smooth" }); }}
          className={"flex min-h-[64px] flex-1 flex-col items-center justify-center gap-1 text-xs font-semibold " + (tab === key ? "text-[#A11C27]" : "text-slate-500")}>
          <Icon size={22}/>{label}
        </button>
      ))}
    </nav>
  </main>;
}
