import { parseWorkbook, type TransactionInput } from "./analysis";

export type SyncLog = { id: string; source: string; status: "Sucesso" | "Falha" | "Parcial"; records_read: number; records_rejected: number; records_imported: number; message: string; created_at: string };
export type SourceKind = "sap" | "sqlserver" | null;

export function sourceKind(cfg: { type: string; system: string }): SourceKind {
  if (/sap/i.test(cfg.system)) return "sap";
  if (/sql\s*server|mssql/i.test(cfg.system)) return "sqlserver";
  return null;
}

/** Extrai a lista de registros de respostas OData v2 (d.results), v4 (value) ou array simples. */
export function extractRecords(body: unknown): Record<string, unknown>[] {
  const b = body as { d?: { results?: unknown } | unknown[]; value?: unknown; rows?: unknown; data?: unknown };
  const list = Array.isArray(body) ? body : Array.isArray((b?.d as { results?: unknown })?.results) ? (b.d as { results: unknown[] }).results : Array.isArray(b?.d) ? b.d : Array.isArray(b?.value) ? b.value : Array.isArray(b?.rows) ? b.rows : Array.isArray(b?.data) ? b.data : null;
  if (!list) throw new Error("Resposta sem lista de registros (esperado d.results, value, rows ou array).");
  return list.filter((r): r is Record<string, unknown> => !!r && typeof r === "object" && !Array.isArray(r));
}

/** Converte registros em transações com as mesmas regras da importação de planilhas; inválidos são rejeitados um a um. */
export function mapRecords(records: Record<string, unknown>[]): { transactions: TransactionInput[]; rejected: string[] } {
  const transactions: TransactionInput[] = []; const rejected: string[] = [];
  records.forEach((rec, i) => {
    const headers = Object.keys(rec);
    try {
      const tx = parseWorkbook([{ sheet: "Sync", data: [headers, headers.map(h => rec[h])] }]).transactions[0]!;
      if (transactions.some(t => t.id === tx.id)) throw new Error(`ID duplicado: ${tx.id}`);
      transactions.push(tx);
    } catch (e) { rejected.push(`Registro ${i + 1}: ${(e as Error).message}`); }
  });
  return { transactions, rejected };
}
