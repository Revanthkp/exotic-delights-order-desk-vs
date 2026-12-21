<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `get_connector_setup_url` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules

- Data access: pages under `src/routes/_authenticated/` read and write through the browser Lovable Cloud client in `src/lib/data.ts`; access is enforced by row-level rules that check the `owner` role, so no server functions sit in between. Why: one owner, no secrets needed, fewer moving parts.
- Multi-row writes (an order plus its products) go through a database function (`save_order`), never several client calls. Why: an order must never be saved half-way.
- Pure rules (validation, totals, CSV, import mapping) live in `src/lib/*.ts` without Cloud imports and are covered by `src/test/`. Why: they can be tested without a database.
- Colours, fonts and shadows come from tokens in `src/styles.css` (cream, brown, gold; light and dark). Why: both themes must stay in step.
