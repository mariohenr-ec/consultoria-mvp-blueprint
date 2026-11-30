import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { analysisSchema, type AnalysisInput } from "./analysis";
import { extractRecords, mapRecords, sourceKind, type SyncLog } from "./sync";
import type { Json } from "@/integrations/supabase/types";

export const listSyncLogs = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async ({ context }): Promise<SyncLog[]> => {
  const { data, error } = await context.supabase.from("sync_logs").select("id,source,status,records_read,records_rejected,records_imported,message,created_at").order("created_at", { ascending: false }).limit(20);
  if (error) throw new Error("Não foi possível carregar o registro de sincronizações.");
  return (data ?? []) as SyncLog[];
});

async function fetchSource(kind: "sap" | "sqlserver", reference: string): Promise<unknown> {
  const headers: Record<string, string> = { Accept: "application/json" };
  let url = reference;
  if (kind === "sap") {
    const user = process.env["SAP_USERNAME"], pass = process.env["SAP_PASSWORD"];
    if (!user || !pass) throw new Error("Login e senha do SAP não configurados.");
    if (!url) throw new Error("Endereço do serviço SAP não informado na integração.");
    headers["Authorization"] = `Basic ${btoa(`${user}:${pass}`)}`;
    const u = new URL(url); if (!u.searchParams.has("$format")) u.searchParams.set("$format", "json"); url = u.toString();
  } else {
    url = url || process.env["SQLSERVER_API_URL"] || "";
    const token = process.env["SQLSERVER_API_TOKEN"];
    if (!url) throw new Error("Endereço da API do SQL Server não configurado.");
    if (!token) throw new Error("Token da API do SQL Server não configurado.");
    headers["Authorization"] = `Bearer ${token}`;
  }
  const res = await fetch(url, { headers, redirect: "manual", signal: AbortSignal.timeout(25000) });
  if (res.status === 401 || res.status === 403) throw new Error(`Autenticação recusada pela fonte (HTTP ${res.status}).`);
  if (!res.ok) throw new Error(`A fonte respondeu HTTP ${res.status}.`);
  try { return await res.json(); } catch { throw new Error("A fonte não retornou JSON válido."); }
}

export const syncNow = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { supabase, userId } = context;
  const { data: configs, error } = await supabase.from("integration_configs").select("id,name,type,system,source_reference,area:data_scope,owner").eq("user_id", userId);
  if (error) throw new Error("Não foi possível carregar as integrações.");
  const targets = (configs ?? []).map(c => ({ ...c, kind: sourceKind(c) })).filter(c => c.kind);
  if (!targets.length) throw new Error("Nenhuma integração SAP ou SQL Server cadastrada. Cadastre em Integrações.");
  const results: { source: string; status: string }[] = [];
  for (const cfg of targets) {
    const log = { user_id: userId, integration_id: cfg.id, source: `${cfg.name} (${cfg.system})`, status: "Falha", records_read: 0, records_rejected: 0, records_imported: 0, message: "" };
    try {
      const records = extractRecords(await fetchSource(cfg.kind!, cfg.source_reference));
      const { transactions, rejected } = mapRecords(records);
      log.records_read = records.length; log.records_rejected = rejected.length;
      if (transactions.length) {
        const dates = transactions.map(t => t.date).sort();
        const analysis: AnalysisInput = analysisSchema.parse({ name: `Sincronização ${cfg.name} ${new Date().toISOString().slice(0, 16).replace("T", " ")}`, start_date: dates[0], end_date: dates.at(-1), area: "Integração", system: cfg.system, policy: "", reviewer: cfg.owner, source: "Integração", threshold: 50000, transactions: transactions.slice(0, 5000) });
        const { error: insErr } = await supabase.from("audit_analyses").insert({ ...analysis, user_id: userId, transactions: analysis.transactions as unknown as Json });
        if (insErr) throw new Error("Falha ao salvar os dados sincronizados.");
        log.records_imported = analysis.transactions.length;
      }
      log.status = rejected.length ? (transactions.length ? "Parcial" : "Falha") : "Sucesso";
      log.message = rejected.length ? rejected.slice(0, 3).join(" ") : records.length ? "Sincronização concluída." : "Nenhum registro retornado.";
    } catch (e) {
      console.error("sync failure", cfg.id, e);
      log.message = e instanceof Error ? e.message.slice(0, 500) : "Erro desconhecido.";
    }
    await supabase.from("sync_logs").insert(log);
    results.push({ source: log.source, status: log.status });
  }
  return results;
});
