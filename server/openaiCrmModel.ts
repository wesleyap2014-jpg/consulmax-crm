// Preserve GPT-4.1's non-reasoning behavior on its supported replacement.
const fallback = "gpt-6-luna";
function resolveModel(configured?: string) {
  const model = configured?.trim();
  return !model || /^(?:gpt-4\.1-mini|gpt-4\.1-mini-2025-04-14)$/.test(model)
    ? fallback
    : model;
}
function isLuna(model: string) {
  return model === fallback || /^gpt-6-luna-\d{4}-\d{2}-\d{2}$/.test(model);
}
export function crmChatModel(configured?: string, limit?: number) {
  const model = resolveModel(configured);
  if (isLuna(model)) {
    return { model, reasoning_effort: "none" as const, ...(limit === undefined ? {} : { max_completion_tokens: limit }) };
  }
  return { model, ...(limit === undefined ? {} : { max_tokens: limit }) };
}
export function crmResponsesModel(configured?: string) {
  const model = resolveModel(configured);
  return isLuna(model) ? { model, reasoning: { effort: "none" as const } } : { model };
}
