import assert from "node:assert/strict";
import {retryJobsSnapshot,isJobsSourceError,skipJobsSegments,groupFailureCounts} from "../dist/jobsRetry.js";
let attempts=0, waits=[], notices=[];
const rows=await retryJobsSnapshot(async()=>{if(++attempts<3)throw Error("Timeout");return ["validated"];},async ms=>waits.push(ms),(a,ms)=>notices.push([a,ms]));
assert.deepEqual(rows,["validated"]);assert.equal(attempts,3);assert.deepEqual(waits,[5000,15000]);assert.deepEqual(notices,[[2,5000],[3,15000]]);
attempts=0;
let failure;
try{await retryJobsSnapshot(async()=>{attempts++;throw Error("page.goto: Timeout 90000ms exceeded");},async()=>{});}catch(e){failure=e;}
assert.equal(attempts,3);assert.ok(isJobsSourceError(failure));assert.ok(!isJobsSourceError("Erro ao gravar grupo"));
const segments=["auto_ipca","auto_fipe","outros_bens","pesados","motocicleta","imoveis"];
const progress={segments:{auto_ipca:{status:"running"}}};
skipJobsSegments(progress,segments,failure.message);
assert.equal(Object.values(progress.segments).every(s=>s.status==="skipped"),true);
assert.deepEqual(groupFailureCounts(progress),{segmentsSuccess:0,segmentsError:0,segmentsSkipped:6,groupsSourceFailures:1,failures:1});
const ok={segments:{auto_ipca:{status:"done"}}};assert.equal(groupFailureCounts(ok).failures,0);
attempts=0;await assert.rejects(()=>retryJobsSnapshot(async()=>{attempts++;throw Error("Secret ausente: BB_ROBOT_USERNAME");},async()=>{}),isJobsSourceError);assert.equal(attempts,1);
console.log("BB: recuperação da exportação, falha compartilhada e preservação dos segmentos aprovadas.");

attempts=0;
await assert.rejects(()=>retryJobsSnapshot(async()=>{attempts++;throw Error("BBC_STAGE:aguardar_autenticacao: credenciais recusadas");},async()=>{}),e=>isJobsSourceError(e)&&e.message.includes("etapa aguardar_autenticacao"));
assert.equal(attempts,1);
