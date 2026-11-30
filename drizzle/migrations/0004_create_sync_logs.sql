CREATE TABLE public.sync_logs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL DEFAULT auth.uid(),
 integration_id uuid,
 source text NOT NULL,
 status text NOT NULL,
 records_read integer NOT NULL DEFAULT 0,
 records_rejected integer NOT NULL DEFAULT 0,
 records_imported integer NOT NULL DEFAULT 0,
 message text NOT NULL DEFAULT '',
 created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT ON public.sync_logs TO authenticated;
GRANT ALL ON public.sync_logs TO service_role;
ALTER TABLE public.sync_logs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Read own sync logs" ON public.sync_logs FOR SELECT TO authenticated USING (user_id = (select auth.uid()));
CREATE POLICY "Create own sync logs" ON public.sync_logs FOR INSERT TO authenticated WITH CHECK (user_id = (select auth.uid()));
CREATE INDEX sync_logs_owner_created ON public.sync_logs(user_id, created_at DESC);