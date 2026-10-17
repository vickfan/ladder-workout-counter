# Ladder Workout Counter

## Glossary

**Single mode** — One exercise. Ladder from its max reps. Rest between rungs. The final rung ends the session with no rest.

**Multi mode** — One or more exercises (max 20), each with a name and its own ladder. One shared rest timer.

**Exercise list** — Each row is a name and max reps. Add sits after the last row and above the rest field, and disables at 20. Each row has Remove, hidden when only one row remains. A handle on the row starts a drag for touch or mouse; the inputs stay editable. Dropping reorders immediately. Session order is the form order after the drop.

**Multi history** — Up to 10 dated multi setups, newest first, in localStorage key `ladder-workout-counter-multi-history`. Each record is `{ id, exercises: [{name, maxRep}], restSec, savedAt }`. Starting from the multi form adds a record, or if any existing record is identical in exercises (same order) and rest, that record is moved to the top with `savedAt` refreshed to now. Local list changes also refresh `ladder-workout-counter-multi-history-updated-at`. Separate from single-mode history.

**Legacy multi setup** — Older single record in `ladder-workout-counter-multi-setup` (no date). On boot, if localStorage’s multi list is empty, IndexedDB is consulted first; only if IndexedDB is also empty and this key exists is it seeded into the list with `savedAt = now`. The key is kept as a mirror of the newest history record for compatibility.

**Multi storage mirror** — Multi history is also written to IndexedDB. On boot, if localStorage’s multi list is missing/empty but IndexedDB has records, they are restored into localStorage (before any legacy seed) and the multi home is re-rendered when still on home with no workout running. After that restore, the client syncs with remote storage when available. Boot also calls `navigator.storage.persist()` when available. All storage access is try/catch-guarded.

**Remote storage (Cloudflare Workers KV)** — Multi history is synced to `/api/multi-history` (Pages Function → KV namespace binding `MULTI_HISTORY_KV`). The Function identifies the browser with an HttpOnly cookie `lwc_device_id` (random UUID) and stores one value per browser at KV key `multi-history/<deviceId>.json`. Payload shape is `{ records, updatedAt }`. Sync rule: keep localStorage + IndexedDB as the cache; on boot GET remote and if remote `updatedAt` is newer replace local (and re-render multi home when safe); if local is newer, or remote is empty while local has records, PUT local; after every local upsert/delete, background PUT. Fetch failures, non-JSON, 404, and 503 (`storage-unconfigured`) leave local unchanged. Single-mode history stays localStorage-only.

**Single history** — Up to 10 single-mode records. Shown only on the single-mode home.

**Multi home** — No history records: show the exercise form. Records exist: show “Recent setups” (count like `3/10`) first; each item shows its date, one row per exercise (name left, max reps right), and a “Rest Time” row. Tapping an item starts that workout. Swipe-left reveals Delete for that item only. A New button reveals the blank form; Back returns to the list and drops unsaved edits.

**New setup form** — Blank form: one empty exercise row and an empty rest field. If history records exist, back returns to the list and drops unsaved edits. Start stays disabled until every name is trimmed and non-empty, every max reps is an integer ≥ 1, and the shared rest is an integer ≥ 1. Duplicate names are allowed. The filled form survives a mode switch in the same visit. Back, reload, and a successful start clear it.

**Mode URLs** — Single home is `/single/` (and `/single`). Multi home is `/multi/` (and `/multi`). `/` opens the last home mode (or single on first visit) and replaces to that mode’s URL. The mode toggle is a link in the home header (top right) to the other mode URL. Hidden during a workout, so the mode cannot change mid-session. Reload drops an in-progress workout and returns home for the current URL.

**Workout screen** — Multi mode shows the exercise name centered above the big rep number. Single mode stays the number only. Hint is “Tap anywhere to continue” while another exercise remains in the round. Hint is “Tap anywhere to start rest timer” when the next tap starts rest, and on the final exercise.

**Ladder** — Rep targets `1, 2, … max, … 2, 1` for a max reps value.

**Round** — One pass over every exercise that still has a ladder rung left, in form order. A shorter ladder drops out of later rounds.

**Rest** — The shared countdown after a round. The final round has no rest; its last exercise ends the session. While the countdown is still running, tapping opens Previous / Next / Cancel. Previous cancels rest and returns to the exercise that started that rest, on the same rung; the next tap starts rest again and the round does not advance. Next advances to the next round. Cancel closes the menu. After the countdown reaches 0 (“Rest over.”), a tap (or Enter/Space) advances like Next.

**Finish screen** — Shown when the session completes (last rung tapped) in single and multi mode. Lists total reps per exercise from rungs actually completed in the session, plus a grand total, and a button back to home. Single mode uses one row labeled “Workout”. Multi keeps duplicate names as separate rows in form order. Completing a rung is recorded when the user taps the rep screen to leave it; returning via Rest → Previous and tapping again does not double-count that rung.

## Cloudflare Workers KV setup

R2 is **not** required. Workers KV is available on the Workers Free plan without a payment method.

Do **not** commit a `wrangler.toml` / `wrangler.jsonc`. Cloudflare warns that a committed config with `pages_build_output_dir` can override dashboard settings on deploy.

1. Create a **KV namespace** in the dashboard (Storage & databases → Workers KV), e.g. `ladder-multi-history`, or with `npx wrangler kv namespace create ladder-multi-history`.
2. In the Pages project (**Workers & Pages → ladder-workout-counter → Settings → Bindings**, or Settings → Functions → KV namespace bindings), add a **KV namespace** binding with variable name **`MULTI_HISTORY_KV`** pointing at that namespace, for both **Production** and **Preview**.
3. Redeploy after adding the binding; bindings only apply to deployments made after they are configured.
4. Deploy still uses the existing GitHub Actions workflow: from the repo root it copies static assets into `dist/` and runs `wrangler pages deploy dist`. The root `functions/` folder is picked up automatically alongside that deploy (no need to copy Functions into `dist`).
5. Without the binding, `/api/multi-history` returns 503 `storage-unconfigured` and the app keeps using localStorage + IndexedDB only.
6. Local Functions + KV: `npx wrangler pages dev . --kv MULTI_HISTORY_KV` (creates/uses a local KV simulator bound as `MULTI_HISTORY_KV`).
