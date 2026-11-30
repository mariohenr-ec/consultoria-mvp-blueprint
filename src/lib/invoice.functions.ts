import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { streamResponse, GatewayError } from "@lovable.dev/ai-gateway";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { EVIDENCE_BUCKET } from "./evidence";
import { compareInvoice, extractedInvoiceSchema, type InvoiceCheck } from "./invoice";
import type { Json } from "@/integrations/supabase/types";

const inputSchema = z.object({
  evidence_id: z.string().uuid(),
  payment: z.object({ value: z.number().finite().nonnegative(), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), supplier: z.string().max(200) }),
});
const jsonSchema = {
  type: "object", additionalProperties: false,
  required: ["is_invoice", "invoice_number", "issuer_name", "issuer_cnpj", "issue_date", "total_value", "confidence", "notes"],
  properties: {
    is_invoice: { type: "boolean" }, invoice_number: { type: "string" }, issuer_name: { type: "string" },
    issuer_cnpj: { type: "string", description: "Somente dígitos, 14 caracteres, ou vazio" },
    issue_date: { type: "string", description: "AAAA-MM-DD ou vazio" },
    total_value: { type: ["number", "null"], description: "Valor total da nota em reais" },
    confidence: { type: "string", enum: ["alta", "média", "baixa"] }, notes: { type: "string" },
  },
};

export const readInvoice = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).inputValidator(d => inputSchema.parse(d)).handler(async ({ data, context }): Promise<{ check: InvoiceCheck | null; error: string }> => {
  const { supabase, userId, claims } = context;
  const { data: ev, error } = await supabase.from("finding_evidences").select("id,finding_key,file_name,storage_path,mime_type,removed_at").eq("id", data.evidence_id).single();
  if (error || !ev || ev.removed_at) return { check: null, error: "Evidência não encontrada." };
  const isPdf = ev.mime_type === "application/pdf", isImage = ev.mime_type.startsWith("image/");
  if (!isPdf && !isImage) return { check: null, error: "A leitura automática aceita PDF ou imagem da nota." };
  const { data: blob, error: dlErr } = await supabase.storage.from(EVIDENCE_BUCKET).download(ev.storage_path);
  if (dlErr || !blob) return { check: null, error: "Não foi possível abrir o arquivo." };
  const b64 = Buffer.from(await blob.arrayBuffer()).toString("base64");
  const dataUrl = `data:${ev.mime_type};base64,${b64}`;
  let text = "";
  try {
    const stream = await streamResponse({
      model: "openai/gpt-6-astra",
      instructions: "Você extrai dados de notas fiscais brasileiras (NF-e, NFS-e, DANFE, cupom). Leia apenas o que está no documento; nunca invente. Campos ausentes ficam vazios ou null. Use o valor total da nota.",
      input: [{ role: "user", content: [
        { type: "input_text", text: "Extraia número, emitente, CNPJ do emitente, data de emissão e valor total desta nota fiscal." },
        isPdf ? { type: "input_file", filename: ev.file_name, file_data: dataUrl } : { type: "input_image", image_url: dataUrl, detail: "high" },
      ] }],
      text: { format: { type: "json_schema", name: "nota_fiscal", schema: jsonSchema, strict: true } },
    });
    for await (const event of stream) {
      const e = event as { type?: string; delta?: string };
      if (e.type === "response.output_text.delta" && e.delta) text += e.delta;
    }
  } catch (e) {
    if (e instanceof GatewayError) { console.error("invoice ai", e.code, e.ids); return { check: null, error: "O serviço de IA está indisponível no momento. Tente novamente em instantes." }; }
    throw e;
  }
  const parsed = (() => { try { return extractedInvoiceSchema.safeParse(JSON.parse(text)); } catch { return null; } })();
  if (!parsed?.success) return { check: null, error: "A IA não conseguiu ler a nota. Verifique a qualidade do arquivo." };
  const check = compareInvoice(parsed.data, data.payment);
  await supabase.from("finding_evidences").update({ invoice_check: check as unknown as Json }).eq("id", ev.id);
  await supabase.from("finding_events").insert({ user_id: userId, finding_key: ev.finding_key, action: "Nota fiscal conferida por IA", detail: `${ev.file_name}: ${check.verdict}`, actor: String(claims["email"] ?? "usuário") });
  return { check, error: "" };
});
