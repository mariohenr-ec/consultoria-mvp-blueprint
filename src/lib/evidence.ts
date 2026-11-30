import { z } from "zod";

export const EVIDENCE_BUCKET = "finding-evidences";
export const MAX_EVIDENCE_BYTES = 20 * 1024 * 1024;
export const eventActions = ["Evidência anexada", "Evidência retirada", "Evidência baixada", "Análise de IA gerada", "Nota fiscal conferida por IA"] as const;
export const findingKey = z.string().trim().min(1).max(400);

/** O arquivo precisa estar na pasta do próprio usuário e deste achado. */
export const evidencePath = (userId: string, key: string) => `${userId}/${encodeURIComponent(key).replace(/[^A-Za-z0-9._-]/g, "_")}/`;

export const addEvidenceSchema = z.object({
  finding_key: findingKey,
  file_name: z.string().trim().min(1).max(255),
  storage_path: z.string().min(1).max(1000),
  size_bytes: z.number().int().positive().max(MAX_EVIDENCE_BYTES),
  mime_type: z.string().max(200),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
});
export const removeEvidenceSchema = z.object({ id: z.string().uuid(), reason: z.string().trim().min(3, "Informe o motivo da retirada.").max(500) });
export const logEventSchema = z.object({ finding_key: findingKey, action: z.enum(eventActions), detail: z.string().max(500) });

export type Evidence = { id: string; file_name: string; storage_path: string; size_bytes: number; mime_type: string; sha256: string; uploaded_by: string; removed_at: string | null; removed_reason: string; created_at: string; invoice_check: import("./invoice").InvoiceCheck | null };
export type FindingEvent = { id: string; action: string; detail: string; actor: string; created_at: string };
