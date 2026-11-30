import { z } from "zod";

export const extractedInvoiceSchema = z.object({
  is_invoice: z.boolean(),
  invoice_number: z.string(),
  issuer_name: z.string(),
  issuer_cnpj: z.string(),
  issue_date: z.string(),
  total_value: z.number().nullable(),
  confidence: z.enum(["alta", "média", "baixa"]),
  notes: z.string(),
});
export type ExtractedInvoice = z.infer<typeof extractedInvoiceSchema>;

export const VALUE_TOLERANCE = 0.01; // mesma tolerância da regra "nota fiscal × pagamento"
export const MAX_DATE_GAP_DAYS = 60;

export function validCnpj(raw: string): boolean {
  const d = raw.replace(/\D/g, "");
  if (d.length !== 14 || /^(\d)\1+$/.test(d)) return false;
  const calc = (len: number) => {
    const w = len === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const s = w.reduce((acc, wi, i) => acc + Number(d[i]) * wi, 0) % 11;
    return s < 2 ? 0 : 11 - s;
  };
  return calc(12) === Number(d[12]) && calc(13) === Number(d[13]);
}
export const formatCnpj = (raw: string) => { const d = raw.replace(/\D/g, ""); return d.length === 14 ? d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5") : raw; };

const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\b(ltda|s\.?a|me|eireli|epp|comercio|servicos|de|da|do)\b/g, "").replace(/[^a-z0-9]/g, "");

export type CheckItem = { label: string; status: "ok" | "divergente" | "atenção"; detail: string };
export type InvoiceCheck = { extracted: ExtractedInvoice; items: CheckItem[]; verdict: "Confere" | "Divergente" | "Revisar"; checked_at: string };

export function compareInvoice(inv: ExtractedInvoice, payment: { value: number; date: string; supplier: string }, now = new Date()): InvoiceCheck {
  const items: CheckItem[] = [];
  if (!inv.is_invoice) items.push({ label: "Documento", status: "atenção", detail: "O arquivo não parece ser uma nota fiscal." });
  if (inv.total_value === null) items.push({ label: "Valor", status: "atenção", detail: "Valor total não encontrado na nota." });
  else {
    const diff = Math.abs(inv.total_value - payment.value);
    const ok = diff <= Math.max(payment.value, inv.total_value) * VALUE_TOLERANCE;
    items.push({ label: "Valor", status: ok ? "ok" : "divergente", detail: `Nota R$ ${inv.total_value.toLocaleString("pt-BR", { minimumFractionDigits: 2 })} × pagamento R$ ${payment.value.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}${ok ? "" : ` (diferença de R$ ${diff.toLocaleString("pt-BR", { minimumFractionDigits: 2 })})`}` });
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(inv.issue_date)) items.push({ label: "Data", status: "atenção", detail: "Data de emissão não encontrada." });
  else {
    const gap = Math.round((Date.parse(payment.date) - Date.parse(inv.issue_date)) / 86400000);
    const d = inv.issue_date.split("-").reverse().join("/");
    if (gap < 0) items.push({ label: "Data", status: "divergente", detail: `Nota emitida em ${d}, ${-gap} dia(s) depois do pagamento.` });
    else if (gap > MAX_DATE_GAP_DAYS) items.push({ label: "Data", status: "atenção", detail: `Pagamento ${gap} dias após a emissão (${d}).` });
    else items.push({ label: "Data", status: "ok", detail: `Emitida em ${d}, ${gap} dia(s) antes do pagamento.` });
    if (Date.parse(inv.issue_date) > now.getTime()) items.push({ label: "Data", status: "divergente", detail: "Data de emissão no futuro." });
  }
  if (!inv.issuer_cnpj) items.push({ label: "CNPJ", status: "atenção", detail: "CNPJ do emitente não encontrado." });
  else items.push({ label: "CNPJ", status: validCnpj(inv.issuer_cnpj) ? "ok" : "divergente", detail: validCnpj(inv.issuer_cnpj) ? `${formatCnpj(inv.issuer_cnpj)} válido.` : `${inv.issuer_cnpj} com dígitos verificadores inválidos.` });
  if (inv.issuer_name) {
    const a = norm(inv.issuer_name), b = norm(payment.supplier);
    const ok = !!a && !!b && (a.includes(b) || b.includes(a));
    items.push({ label: "Fornecedor", status: ok ? "ok" : "atenção", detail: `Emitente "${inv.issuer_name}" × fornecedor "${payment.supplier}".` });
  }
  const verdict = items.some(i => i.status === "divergente") ? "Divergente" : items.some(i => i.status === "atenção") || inv.confidence === "baixa" ? "Revisar" : "Confere";
  return { extracted: inv, items, verdict, checked_at: now.toISOString() };
}
