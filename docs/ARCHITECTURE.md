# Architecture

```mermaid
flowchart LR
  CUST[Customer portal<br/>React, served at /] -->|/api| API[FastAPI]
  ADMIN[Admin portal<br/>React, served at /admin/] -->|/api| API
  API --> CLS[TF-IDF + logistic regression<br/>category, intent]
  API --> RULES[Priority rules]
  API --> EMB[MiniLM embeddings]
  EMB --> FAISS[FAISS index, in memory]
  API --> DB[(SQLite)]
  DB -->|rebuilt at startup| FAISS
  FAISS -->|passages scoring 0.50 or more| DRAFT[Draft writer]
  DRAFT -->|API key set| LLM[Claude]
  API --> FILES[(Private image folder)]
  FILES -->|reduced copies| VISION[Claude, image analysis]
  VISION -->|observations| DRAFT
  DRAFT -->|no key, or any failure| TPL[Template quoting the article]
```

## Folders

| Folder | Responsibility |
|---|---|
| `customer-portal/` | Customer website: public page, accounts, requests. Own package, theme and build. |
| `admin-portal/` | Staff tool: dashboard, inbox, ticket and copilot, knowledge base, analytics. Own package, theme and build. |
| `backend/app/` | HTTP layer (`routers/`), workflow logic (`services/`), validation (`schemas.py`) |
| `ml/` | Training, evaluation, inference (`predictor.py`), priority rules, language detection (`language.py`) |
| `retrieval/` | Embedding model, passage splitting, FAISS wrapper |
| `database/` | SQLAlchemy models, session, synthetic demo data, the SQLite file |
| `tests/` | Python tests, run against a temporary database |

## Life of a ticket

1. **Intake.** `POST /api/tickets` predicts category and intent, applies the priority rules, and stores the ticket with an unchangeable `predictions` row. The ticket is then embedded. If the embedding model is unavailable, the ticket is still saved and is indexed later.
2. **Context.** The ticket page asks for similar tickets and help passages. Scores are cosine similarities.
3. **Draft.** Only passages scoring 0.50 or more count as evidence. With none, the draft asks for the missing details and is marked as lacking evidence.
4. **Review.** The agent edits, approves or rejects. Approval stores the final text and moves an open ticket to Pending. For a portal customer the agent can then place it in the reply box and send it. A customer's answer reopens the ticket.
5. **Feedback.** Corrections change the ticket's current label but not the original prediction, so analytics can compare the two. Customers can rate a closed ticket, stored as `customer_rating` feedback.

## Decisions

- **Images are private files.** The database holds their details, and the bytes leave only through `/api/customer/attachments/{id}` or `/api/admin/attachments/{id}`, which check access. An `<img>` cannot send headers, so admin links add `?app=admin` to select the admin cookie.
- **Analysis is an observation with a status.** `complete`, `unavailable` (cannot work as configured) or `failed` (may work later) is stored with each image. It runs after the upload response, and again for unfinished images when a draft is made. Finished images are never sent twice.
- **Language is detected by rules, not by the model**, so the same check can also reject a draft written in the wrong language or script.
- **Vectors live in SQLite, FAISS is a cache.** There is one source of truth, and the index is rebuilt at startup. Exact search is fast enough at this scale.
- **Documents are split by paragraph.** Mixing topics in one passage blurred the embeddings and let unrelated articles pass as evidence.
- **Intent is limited to the predicted category**, so the two labels can never contradict each other.
- **Draft checks happen in code.** A Claude draft is discarded for the template if it cites an article that was not retrieved, claims evidence without citing any, stops early, or returns invalid JSON. Ticket text is passed as untrusted content.
- **One process in production.** FastAPI serves both built frontends, so Node is needed only to build.
- **The two frontends share no code.** Small helpers such as the API client exist in both, so either portal can change or be deployed without touching the other.
- **Sessions are signed cookies** (HttpOnly, SameSite=Strict, 7 days). The user's role is read from the database on every request, never from the cookie. Each portal sends `X-SupportFlow-App`, which selects its own cookie. The header grants no access, and signing in to the wrong portal is refused.

## API

Creating a customer ticket and sending a message accept JSON, or a form with the same fields plus `images`.

Everything except `/api/health` and signing in, registering or out needs a session. Everything except `/api/customer/*` and `/api/auth/*` also needs an administrator.

| Method and path | Purpose |
|---|---|
| `POST /api/auth/register`, `/login`, `/logout`, `GET /api/auth/me` | Accounts and sessions |
| `GET, POST /api/customer/tickets`, `GET /api/customer/tickets/{id}` | A customer's own tickets |
| `POST /api/customer/tickets/{id}/messages`, `/close`, `/feedback` | Reply, close, rate |
| `POST /api/admin/tickets/{id}/messages` | Reply to a portal customer |
| `GET /api/customer/attachments/{id}`, `/api/admin/attachments/{id}`, `.../upload-limits` | Open an image, read the limits |
| `POST /api/tickets/{id}/attachments`, `/image-analysis` | Add staff-only images, analyse unfinished images |
| `GET /api/health` | Status, model versions, index sizes |
| `GET, POST /api/tickets` | Search, filter, sort and page; create |
| `GET, PATCH, DELETE /api/tickets/{id}` | Read, change status, delete |
| `POST /api/predict` | Classify text without storing it |
| `GET /api/tickets/{id}/similar`, `/knowledge` | Related tickets and passages |
| `POST /api/tickets/{id}/suggestion` | Create a draft |
| `PATCH /api/responses/{id}`, `POST .../approve`, `.../reject` | Edit and review a draft |
| `POST /api/tickets/{id}/corrections`, `/feedback` | Correct labels, rate a suggestion |
| `GET /api/search/tickets`, `/api/kb/search` | Free-text semantic search |
| `GET, POST /api/kb`, `PUT, DELETE /api/kb/{id}`, `POST /api/kb/{id}/reindex`, `/api/kb/reindex` | Manage articles |
| `GET /api/analytics`, `/api/model` | Stored-data statistics, evaluation report |
| `POST, DELETE /api/demo` | Load or remove demo data |
