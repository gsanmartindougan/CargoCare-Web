# CargoCare Web

React + TypeScript browser client. It is being migrated as an independent web application; the Go API and Flutter mobile client remain separate.

## Development

```sh
npm install
npm run dev
```

While Flutter Web remains available for comparison, Vite serves `http://127.0.0.1:4174` and proxies `/v1` to the local API at `127.0.0.1:8085`. The API port stays unchanged. For a deployed build, set `VITE_API_URL` to the exact API origin and allow the web origin in the API's exact CORS allowlist.

## Current React coverage

Implemented: sign in/register, persistent session, email verification, English/Spanish, browser-native routes, responsive navigation, home dashboard, workspace/receiver create and edit, receiver profile and sections, task create/edit/detail/results/incidents/history, instruction publishing, invitations sent/revoked, participant access, private attachments, shared monthly agendas, search, and account/sign out.

Also implemented: password recovery, accepting invitations by code or from the inbox, proposing/reviewing instruction changes, workspace membership administration, comments as care notes, cursor-based loading for long lists, and workspace editing. Workspace search filters fetched pages locally; the API does not currently expose a server-side member search parameter. The approved C44 and C47 directions are in the canonical FigCraft file.

Account verification and password recovery use email. Workspace invitations support existing contacts and public identifiers in the in-app invitation inbox, plus email invitations that are accepted with a code and verified recipient address. Receptor creation can assign active verified workspace members; receptor invitations show contacts and members in one list. Workspace member search covers loaded pages, while the cursor control fetches more results. Offline access remains out of scope for phase 1.
