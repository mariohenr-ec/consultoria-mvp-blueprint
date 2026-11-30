import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { addEvidenceSchema, evidencePath, findingKey, logEventSchema, removeEvidenceSchema, type Evidence, type FindingEvent } from "./evidence";
import { checkTransition, reviewSchema, reviewState } from "./review";

const actorOf = (claims: Record<string, unknown>) => String(claims["email"] ?? "usuário");
const EVIDENCE_COLS = "id,file_name,storage_path,size_bytes,mime_type,sha256,uploaded_by,removed_at,removed_reason,created_at,invoice_check";

export const listFindingRecords = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).inputValidator(d => z.object({ finding_key: findingKey }).parse(d)).handler(async ({ data, context }): Promise<{ evidences: Evidence[]; events: FindingEvent[] }> => {
  const [ev, lg] = await Promise.all([
    context.supabase.from("finding_evidences").select(EVIDENCE_COLS).eq("finding_key", data.finding_key).order("created_at", { ascending: false }),
    context.supabase.from("finding_events").select("id,action,detail,actor,created_at").eq("finding_key", data.finding_key).order("created_at", { ascending: false }).limit(100),
  ]);
  if (ev.error || lg.error) throw new Error("Não foi possível carregar evidências e trilha.");
  return { evidences: (ev.data ?? []) as unknown as Evidence[], events: lg.data ?? [] };
});

export const addEvidence = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(d => addEvidenceSchema.parse(d)).handler(async ({ data, context }) => {
  if (!data.storage_path.startsWith(evidencePath(context.userId, data.finding_key))) throw new Error("Caminho de arquivo inválido.");
  const actor = actorOf(context.claims);
  const { error } = await context.supabase.from("finding_evidences").insert({ ...data, user_id: context.userId, uploaded_by: actor });
  if (error) throw new Error("Não foi possível registrar a evidência.");
  await context.supabase.from("finding_events").insert({ user_id: context.userId, finding_key: data.finding_key, action: "Evidência anexada", detail: `${data.file_name} (SHA-256 ${data.sha256.slice(0, 12)}…)`, actor });
  return { ok: true };
});

export const removeEvidence = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(d => removeEvidenceSchema.parse(d)).handler(async ({ data, context }) => {
  const { data: row, error } = await context.supabase.from("finding_evidences").update({ removed_at: new Date().toISOString(), removed_reason: data.reason }).eq("id", data.id).is("removed_at", null).select("finding_key,file_name").single();
  if (error || !row) throw new Error("Não foi possível retirar a evidência.");
  await context.supabase.from("finding_events").insert({ user_id: context.userId, finding_key: row.finding_key, action: "Evidência retirada", detail: `${row.file_name} — motivo: ${data.reason}`, actor: actorOf(context.claims) });
  return { ok: true };
});

export const logFindingEvent = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(d => logEventSchema.parse(d)).handler(async ({ data, context }) => {
  const { error } = await context.supabase.from("finding_events").insert({ ...data, user_id: context.userId, actor: actorOf(context.claims) });
  if (error) throw new Error("Não foi possível registrar o evento.");
  return { ok: true };
});

export const submitReview = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(d => reviewSchema.parse(d)).handler(async ({ data, context }) => {
  const [ev, lg] = await Promise.all([
    context.supabase.from("finding_evidences").select("id", { count: "exact", head: true }).eq("finding_key", data.finding_key).is("removed_at", null),
    context.supabase.from("finding_events").select("action,actor,created_at").eq("finding_key", data.finding_key),
  ]);
  if (ev.error || lg.error) throw new Error("Não foi possível verificar o achado.");
  const check = checkTransition(reviewState(lg.data ?? []).status, data.action, data.comment, ev.count ?? 0);
  if (!check.ok) throw new Error(check.error);
  const { error } = await context.supabase.from("finding_events").insert({ user_id: context.userId, finding_key: data.finding_key, action: data.action, detail: data.comment, actor: actorOf(context.claims) });
  if (error) throw new Error("Não foi possível registrar a revisão.");
  return { status: check.status };
});
