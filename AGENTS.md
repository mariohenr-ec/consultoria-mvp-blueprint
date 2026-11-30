<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Store audit analyses as owner-scoped Cloud records, validated through authenticated server functions; never mix illustrative demo totals into real analytical statistics.
- Derive saved-analysis dashboards from the shared evaluation and aggregation module so all content pages use identical rules and totals.
- Parse spreadsheets in the browser with read-excel-file and PapaParse, then validate all submitted rows again on the server; formulas are never executed.
- Store action plans as separate owner-scoped Cloud records using authenticated server functions and shared validation; their list and totals must not depend on the presence of saved analyses or include demo records.
- Store integration configuration metadata as owner-scoped records validated by authenticated server functions; never store provider credentials there or claim a source is connected before a real provider authorization and sync have succeeded.
- Sync SAP (OData, Basic auth) and SQL Server (via HTTPS bridge API; workerd cannot open TDS connections) in authenticated server functions using project secrets; map records through the shared spreadsheet parser and write every run to owner-scoped sync_logs.
- Store finding evidence files in the private finding-evidences bucket under <userId>/<findingKey>/ with metadata and SHA-256 in finding_evidences; removals are soft (removed_at + reason) and every action is appended to the insert-only finding_events trail so audits stay provable.
- Read invoices with the AI Gateway (structured JSON) in an authenticated server function, then compare against the payment with the pure, tested compareInvoice rules (1% value tolerance, CNPJ check digits, issue-date order); the AI only extracts, never decides the verdict.
- Finding review status (Aberto/Em revisão/Aprovado/Devolvido) is derived from review actions in the insert-only finding_events trail, with transitions validated server-side by the pure, tested checkTransition in src/lib/review.ts; no mutable status column, so every decision stays provable.
