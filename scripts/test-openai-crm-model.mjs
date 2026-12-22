import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";

const read = (file) => readFileSync(new URL("../" + file, import.meta.url), "utf8");
const asModule = (source) => "data:text/javascript," + encodeURIComponent(stripTypeScriptTypes(source));
const modelUrl = asModule(read("server/openaiCrmModel.ts"));
const model = await import(modelUrl);
const handler = async (path) => (await import(asModule(read(path).replace("../server/openaiCrmModel.js", modelUrl)))).default;

assert.deepEqual(model.crmChatModel("gpt-4.1-mini-2025-04-14", 8000), {model:"gpt-6-luna",reasoning_effort:"none",max_completion_tokens:8000});
assert.deepEqual(model.crmChatModel("gpt-5-nano", 350), {model:"gpt-5-nano",max_tokens:350});
assert.deepEqual(model.crmResponsesModel("gpt-5-nano"), {model:"gpt-5-nano"});

const originalFetch = globalThis.fetch;
const previousKey = process.env.OPENAI_API_KEY;
const previousModel = process.env.OPENAI_MODEL;
const calls = [];
const invoke = async (fn, body) => {
  const res = {setHeader() {},status(code) {this.code = code; return this;},json(data) {this.data = data; return this;},end(str) {this.data = JSON.parse(str);}};
  await fn({method:"POST",body}, res);
  assert.equal(res.code,200);
  return res.data;
};
try {
  process.env.OPENAI_API_KEY = "synthetic-not-a-real-key";
  process.env.OPENAI_MODEL = "gpt-4.1-mini";
  globalThis.fetch = async (url, request) => {
    const body = JSON.parse(request.body);
    calls.push(body);
    if (url === "https://api.openai.com/v1/chat/completions") {
      return Response.json({choices:[{message:{content:"Resposta de teste"}}]});
    }
    assert.equal(url, "https://api.openai.com/v1/responses");
    return Response.json({output:[{content:[{text:JSON.stringify({rankedIds:["fora","oferta-a"],summary:"Resumo de teste"})}]}]});
  };
  assert.deepEqual(await invoke(await handler("api/max-chat.ts"), {prompt:"Simulação fictícia"}), {answer:"Resposta de teste"});
  const radar = await invoke(await handler("api/radar-ai-rank.ts"), {offers:[{id:"oferta-a"}]});
  assert.deepEqual(radar.rankedIds,["oferta-a"]);
  assert.equal(calls.length,2);
  assert.equal(calls[0].model,"gpt-6-luna");
  assert.equal(calls[0].reasoning_effort,"none");
  assert.equal(calls[0].temperature,0.7);
  assert.equal(calls[1].model,"gpt-6-luna");
  assert.deepEqual(calls[1].reasoning,{effort:"none"});
} finally {
  globalThis.fetch = originalFetch;
  if (previousKey === undefined) delete process.env.OPENAI_API_KEY; else process.env.OPENAI_API_KEY = previousKey;
  if (previousModel === undefined) delete process.env.OPENAI_MODEL; else process.env.OPENAI_MODEL = previousModel;
}
console.log("MAX: Chat Completions e Radar Responses validados com fetch simulado.");
