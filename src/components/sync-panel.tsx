import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "./ui/button";
import { Panel } from "./kit";
import { useAnalyses } from "./analysis-provider";
import { listSyncLogs, syncNow } from "@/lib/sync.functions";

export function SyncButton() {
  const { userId, setOpen, refresh } = useAnalyses();
  const client = useQueryClient();
  const run = useServerFn(syncNow);
  const m = useMutation({
    mutationFn: () => run(),
    onSuccess: async res => {
      const failed = res.filter(r => r.status !== "Sucesso").length;
      failed ? toast.warning(`Sincronização concluída com ${failed} falha(s). Veja o registro de falhas.`) : toast.success("Sincronização concluída.");
      await Promise.all([client.invalidateQueries({ queryKey: ["sync-logs"] }), refresh()]);
    },
    onError: (e: Error) => { toast.error(e.message); void client.invalidateQueries({ queryKey: ["sync-logs"] }); },
  });
  return <Button size="sm" variant="outline" disabled={m.isPending} onClick={() => userId ? m.mutate() : setOpen(true)}><RefreshCw className={m.isPending ? "animate-spin" : ""} />{m.isPending ? "Sincronizando…" : "Sincronizar agora"}</Button>;
}

export function SyncLogPanel() {
  const { userId } = useAnalyses();
  const fetchLogs = useServerFn(listSyncLogs);
  const q = useQuery({ queryKey: ["sync-logs", userId], queryFn: () => fetchLogs(), enabled: !!userId });
  if (!userId) return null;
  const logs = q.data ?? [];
  const failures = logs.filter(l => l.status !== "Sucesso");
  return <Panel className="mb-3" title="Registro de falhas de sincronização" suffix={logs[0] ? `(última: ${new Date(logs[0].created_at).toLocaleString("pt-BR")})` : undefined}>
    {q.isPending ? <p role="status" className="text-sm text-muted-foreground">Carregando…</p> : q.isError ? <p role="alert" className="text-sm">Não foi possível carregar o registro.</p> : !failures.length ? <p className="text-sm text-muted-foreground">{logs.length ? "Nenhuma falha nas últimas sincronizações." : "Nenhuma sincronização executada ainda."}</p> :
      <div className="overflow-x-auto"><table className="w-full text-[12.5px]"><thead><tr className="text-left text-muted-foreground">{["Data", "Fonte", "Situação", "Lidos", "Rejeitados", "Importados", "Erro"].map(h => <th key={h} className="py-1 pr-3 font-medium">{h}</th>)}</tr></thead>
        <tbody>{failures.map(l => <tr key={l.id} className="border-t align-top"><td className="py-1.5 pr-3 whitespace-nowrap">{new Date(l.created_at).toLocaleString("pt-BR")}</td><td className="pr-3">{l.source}</td><td className={`pr-3 font-medium ${l.status === "Falha" ? "text-critical" : "text-medium"}`}>{l.status}</td><td className="pr-3">{l.records_read}</td><td className="pr-3">{l.records_rejected}</td><td className="pr-3">{l.records_imported}</td><td className="max-w-md">{l.message}</td></tr>)}</tbody></table></div>}
  </Panel>;
}
