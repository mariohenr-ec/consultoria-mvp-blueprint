import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Download, FileText, History, ScanText, Trash2, Upload } from "lucide-react";
import { readInvoice } from "@/lib/invoice.functions";
import type { InvoiceCheck } from "@/lib/invoice";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { addEvidence, listFindingRecords, logFindingEvent, removeEvidence } from "@/lib/evidence.functions";
import { EVIDENCE_BUCKET, MAX_EVIDENCE_BYTES, evidencePath, type Evidence } from "@/lib/evidence";
import { useAnalyses } from "./analysis-provider";
import { Button } from "./ui/button";
import { Input } from "./ui/input";

const kb = (n: number) => n > 1048576 ? `${(n / 1048576).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} MB` : `${Math.ceil(n / 1024)} KB`;
const when = (s: string) => new Date(s).toLocaleString("pt-BR");
async function sha256(file: File) {
  const hash = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return [...new Uint8Array(hash)].map(b => b.toString(16).padStart(2, "0")).join("");
}

export function useFindingRecords(findingKey: string) {
  const list = useServerFn(listFindingRecords);
  return useQuery({ queryKey: ["finding-records", findingKey], queryFn: () => list({ data: { finding_key: findingKey } }) });
}
export function useLogFindingEvent(findingKey: string) {
  const log = useServerFn(logFindingEvent);
  const client = useQueryClient();
  return (action: "Evidência baixada" | "Análise de IA gerada", detail = "") => log({ data: { finding_key: findingKey, action, detail } }).then(() => client.invalidateQueries({ queryKey: ["finding-records", findingKey] })).catch(() => {});
}

type Payment = { value: number; date: string; supplier: string };
export function EvidencePanel({ findingKey, payment }: { findingKey: string; payment?: Payment }) {
  const { userId } = useAnalyses();
  const client = useQueryClient();
  const q = useFindingRecords(findingKey);
  const add = useServerFn(addEvidence);
  const remove = useServerFn(removeEvidence);
  const log = useLogFindingEvent(findingKey);
  const [removing, setRemoving] = useState<Evidence | null>(null);
  const [reason, setReason] = useState("");
  const read = useServerFn(readInvoice);
  const [reading, setReading] = useState<string | null>(null);
  async function readNote(ev: Evidence) {
    if (!payment) return;
    setReading(ev.id);
    try {
      const r = await read({ data: { evidence_id: ev.id, payment } });
      if (r.error) toast.error(r.error); else toast.success(`Nota conferida: ${r.check?.verdict}`);
      await refresh();
    } catch { toast.error("Não foi possível ler a nota. Tente novamente."); }
    finally { setReading(null); }
  }
  const refresh = () => client.invalidateQueries({ queryKey: ["finding-records", findingKey] });

  const upload = useMutation({
    mutationFn: async (file: File) => {
      if (!userId) throw new Error("Entre na sua conta para anexar evidências.");
      if (file.size > MAX_EVIDENCE_BYTES) throw new Error("O arquivo passa de 20 MB.");
      const hash = await sha256(file);
      const safe = file.name.replace(/[^\w.\-]+/g, "_").slice(-120);
      const path = `${evidencePath(userId, findingKey)}${crypto.randomUUID()}-${safe}`;
      const { error } = await supabase.storage.from(EVIDENCE_BUCKET).upload(path, file, file.type ? { contentType: file.type } : {});
      if (error) throw new Error("Não foi possível enviar o arquivo. Use PDF, imagem, Excel, CSV ou Word.");
      await add({ data: { finding_key: findingKey, file_name: file.name.slice(0, 255), storage_path: path, size_bytes: file.size, mime_type: file.type, sha256: hash } });
    },
    onSuccess: () => { toast.success("Evidência anexada."); void refresh(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const retire = useMutation({
    mutationFn: (v: { id: string; reason: string }) => remove({ data: v }),
    onSuccess: () => { toast.success("Evidência retirada. O arquivo continua guardado na trilha."); setRemoving(null); setReason(""); void refresh(); },
    onError: (e: Error) => toast.error(e.message.includes("motivo") ? e.message : "Não foi possível retirar a evidência."),
  });
  async function download(ev: Evidence) {
    const { data, error } = await supabase.storage.from(EVIDENCE_BUCKET).createSignedUrl(ev.storage_path, 60, { download: ev.file_name });
    if (error || !data) { toast.error("Não foi possível baixar o arquivo."); return; }
    window.open(data.signedUrl, "_blank", "noopener");
    void log("Evidência baixada", ev.file_name);
  }

  const active = q.data?.evidences.filter(e => !e.removed_at) ?? [];
  const retired = q.data?.evidences.filter(e => e.removed_at) ?? [];
  return (
    <div className="rounded-lg border p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="text-[14px] font-semibold">Arquivos anexados</div>
        <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border px-3 text-[12px] hover:bg-muted">
          <Upload className="h-4 w-4" />{upload.isPending ? "Enviando…" : "Anexar evidência"}
          <input aria-label="Anexar evidência" type="file" className="sr-only" disabled={upload.isPending} accept=".pdf,image/*,.csv,.xlsx,.xls,.docx" onChange={e => { const f = e.target.files?.[0]; e.target.value = ""; if (f) upload.mutate(f); }} />
        </label>
      </div>
      {q.isPending ? <p role="status" className="text-[12.5px] text-muted-foreground">Carregando…</p> : q.isError ? <p role="alert" className="text-[12.5px]">Não foi possível carregar as evidências.</p> : <>
        {!active.length && <p className="py-1.5 text-[12.5px] text-muted-foreground">Nenhuma evidência anexada. Envie notas, extratos, contratos ou prints (até 20 MB).</p>}
        <ul className="flex flex-col divide-y">
          {active.map(ev => <li key={ev.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 py-2 text-[12.5px]">
            <div className="flex min-w-0 items-center gap-2"><FileText className="h-5 w-5 shrink-0 text-info" strokeWidth={1.5} /><div className="min-w-0"><div className="truncate font-medium">{ev.file_name}</div><div className="text-[11px] text-muted-foreground">{kb(ev.size_bytes)} · {ev.uploaded_by} · {when(ev.created_at)} · SHA-256 {ev.sha256.slice(0, 12)}…</div></div></div>
            <div className="flex gap-1">{payment && (ev.mime_type === "application/pdf" || ev.mime_type.startsWith("image/")) && <Button size="sm" variant="outline" disabled={reading !== null} onClick={() => readNote(ev)}><ScanText />{reading === ev.id ? "Lendo nota…" : ev.invoice_check ? "Ler de novo" : "Ler nota com IA"}</Button>}<Button size="icon" variant="ghost" aria-label={`Baixar ${ev.file_name}`} onClick={() => download(ev)}><Download /></Button><Button size="icon" variant="ghost" aria-label={`Retirar ${ev.file_name}`} onClick={() => { setRemoving(ev); setReason(""); }}><Trash2 /></Button></div>
            {ev.invoice_check && <InvoiceResult check={ev.invoice_check} />}
          </li>)}
        </ul>
        {removing && <div className="mt-2 rounded-md bg-muted p-2 text-[12.5px]">
          <p className="mb-1">Retirar <strong>{removing.file_name}</strong>? O arquivo continua guardado e a retirada fica registrada na trilha.</p>
          <div className="flex gap-2"><Input aria-label="Motivo da retirada" placeholder="Motivo da retirada" value={reason} onChange={e => setReason(e.target.value)} /><Button size="sm" variant="destructive" disabled={retire.isPending || reason.trim().length < 3} onClick={() => retire.mutate({ id: removing.id, reason })}>Retirar</Button><Button size="sm" variant="outline" onClick={() => setRemoving(null)}>Cancelar</Button></div>
        </div>}
        {retired.length > 0 && <p className="mt-2 text-[11px] text-muted-foreground">{retired.length} evidência(s) retirada(s) — veja na trilha de auditoria.</p>}
      </>}
    </div>
  );
}

export function AuditTrail({ findingKey }: { findingKey: string }) {
  const q = useFindingRecords(findingKey);
  const events = q.data?.events ?? [];
  return (
    <div className="mt-4 rounded-lg border p-3">
      <div className="mb-2 flex items-center gap-2 text-[14px] font-semibold"><History className="h-4 w-4 text-info" />Trilha de auditoria</div>
      {q.isPending ? <p role="status" className="text-[12.5px] text-muted-foreground">Carregando…</p> : !events.length ? <p className="text-[12.5px] text-muted-foreground">Nenhuma ação registrada neste achado ainda.</p> :
        <ol className="flex flex-col gap-2 text-[12.5px]">{events.map(e => <li key={e.id} className="grid grid-cols-[150px_minmax(0,1fr)] gap-3 border-l-2 border-info pl-3"><span className="text-muted-foreground">{when(e.created_at)}</span><span className="min-w-0"><strong>{e.action}</strong> por {e.actor}{e.detail && <span className="block truncate text-muted-foreground">{e.detail}</span>}</span></li>)}</ol>}
      <p className="mt-2 text-[11px] text-muted-foreground">Registros permanentes: não podem ser editados nem apagados.</p>
    </div>
  );
}

const tone = { ok: "text-low", divergente: "text-critical", "atenção": "text-medium" } as const;
function InvoiceResult({ check }: { check: InvoiceCheck }) {
  const x = check.extracted;
  const vt = check.verdict === "Confere" ? "bg-low/10 text-low" : check.verdict === "Divergente" ? "bg-critical/10 text-critical" : "bg-medium/10 text-medium";
  return (
    <div className="col-span-2 rounded-md bg-muted/60 p-2 text-[12px]">
      <div className="mb-1 flex flex-wrap items-center gap-2"><span className={`rounded px-2 py-0.5 font-semibold ${vt}`}>{check.verdict}</span><span className="text-muted-foreground">Leitura por IA · confiança {x.confidence} · {new Date(check.checked_at).toLocaleString("pt-BR")}</span></div>
      <div className="mb-1 text-muted-foreground">Nota {x.invoice_number || "s/ número"} · {x.issuer_name || "emitente não identificado"}</div>
      <ul className="flex flex-col gap-0.5">{check.items.map((i, n) => <li key={n}><strong className={tone[i.status]}>{i.label}:</strong> {i.detail}</li>)}</ul>
      {x.notes && <p className="mt-1 text-[11px] text-muted-foreground">{x.notes}</p>}
      <p className="mt-1 text-[11px] text-muted-foreground">Revise os dados extraídos antes de concluir o achado.</p>
    </div>
  );
}
