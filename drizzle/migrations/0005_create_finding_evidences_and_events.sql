CREATE TABLE public.finding_evidences (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL DEFAULT auth.uid(),
 finding_key text NOT NULL,
 file_name text NOT NULL,
 storage_path text NOT NULL UNIQUE,
 size_bytes bigint NOT NULL,
 mime_type text NOT NULL DEFAULT '',
 sha256 text NOT NULL,
 uploaded_by text NOT NULL,
 removed_at timestamptz,
 removed_reason text NOT NULL DEFAULT '',
 created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.finding_evidences TO authenticated;
GRANT ALL ON public.finding_evidences TO service_role;
ALTER TABLE public.finding_evidences ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Read own evidences" ON public.finding_evidences FOR SELECT TO authenticated USING (user_id = (select auth.uid()));
CREATE POLICY "Create own evidences" ON public.finding_evidences FOR INSERT TO authenticated WITH CHECK (user_id = (select auth.uid()));
CREATE POLICY "Update own evidences" ON public.finding_evidences FOR UPDATE TO authenticated USING (user_id = (select auth.uid())) WITH CHECK (user_id = (select auth.uid()));
CREATE INDEX finding_evidences_owner_key ON public.finding_evidences(user_id, finding_key, created_at DESC);

CREATE TABLE public.finding_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL DEFAULT auth.uid(),
 finding_key text NOT NULL,
 action text NOT NULL,
 detail text NOT NULL DEFAULT '',
 actor text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT ON public.finding_events TO authenticated;
GRANT ALL ON public.finding_events TO service_role;
ALTER TABLE public.finding_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Read own finding events" ON public.finding_events FOR SELECT TO authenticated USING (user_id = (select auth.uid()));
CREATE POLICY "Create own finding events" ON public.finding_events FOR INSERT TO authenticated WITH CHECK (user_id = (select auth.uid()));
CREATE INDEX finding_events_owner_key ON public.finding_events(user_id, finding_key, created_at DESC);

CREATE POLICY "Upload own evidence files" ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'finding-evidences' AND (storage.foldername(name))[1] = (select auth.uid())::text);
CREATE POLICY "Read own evidence files" ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'finding-evidences' AND (storage.foldername(name))[1] = (select auth.uid())::text);