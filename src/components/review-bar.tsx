import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { submitReview } from "@/lib/evidence.functions";
import { availableActions, needsComment, reviewState, type ReviewAction } from "@/lib/review";
import { useFindingRecords } from "./evidence-panel";
import { Button } from "./ui/button";
import { Input } from "./ui/input";

const tone = { "Aberto": "bg-muted text-muted-foreground", "Em revisão": "bg-info/10 text-info", "Aprovado": "bg-low/10 text-low", "Devolvido": "bg-critical/10 text-critical" } as const;
const label: Record<ReviewAction, string> = { "Enviado para revisão": "Enviar para revisão", "Aprovado na revisão": "Aprovar", "Devolvido na revisão": "Devolver", "Achado reaberto": "Reabrir" };

export function ReviewBar({ findingKey }: { findingKey: string }) {
  const q = useFindingRecords(findingKey);
  const client = useQueryClient();
  const submit = useServerFn(submitReview);
  const [comment, setComment] = useState("");
  const m = useMutation({
    mutationFn: (action: ReviewAction) => submit({ data: { finding_key: findingKey, action, comment } }),
    onSuccess: r => { setComment(""); toast.success(`Achado agora está: ${r.status}`); client.invalidateQueries({ queryKey: ["finding-records", findingKey] }); },
    onError: e => toast.error(e instanceof Error ? e.message : "Falha na revisão."),
  });
  if (q.isPending) return null;
  const s = reviewState(q.data?.events ?? []);
  const actions = availableActions(s.status);
  return (
    <div className="mt-3 rounded-lg border p-3 text-[13px]" data-testid="review-bar">
      <div className="flex flex-wrap items-center gap-2">
        <ShieldCheck className="h-4 w-4 text-info" /><strong>Revisão:</strong>
        <span className={`rounded px-2 py-0.5 font-semibold ${tone[s.status]}`}>{s.status}</span>
        {s.last && <span className="text-muted-foreground">por {s.last.actor} em {new Date(s.last.created_at).toLocaleString("pt-BR")}</span>}
        {s.selfApproved && <span className="rounded bg-medium/10 px-2 py-0.5 text-medium">Autoaprovação: mesmo usuário enviou e aprovou</span>}
      </div>
      {s.status === "Devolvido" && s.last?.detail && <p className="mt-1 text-muted-foreground">Motivo: {s.last.detail}</p>}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Input aria-label="Comentário da revisão" className="h-8 max-w-sm flex-1" placeholder={actions.some(needsComment) ? "Comentário (obrigatório para devolver/reabrir)" : "Comentário (opcional)"} value={comment} maxLength={500} onChange={e => setComment(e.target.value)} />
        {actions.map(a => <Button key={a} size="sm" variant={a === "Aprovado na revisão" ? "default" : "outline"} disabled={m.isPending} onClick={() => m.mutate(a)}>{label[a]}</Button>)}
      </div>
    </div>
  );
}
