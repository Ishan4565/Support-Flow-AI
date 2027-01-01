# Free demo on Render

One Render web service runs the API and serves the customer portal at `/` and the admin portal at `/admin/`.

## Storage is temporary

Render's free plan has no persistent disk. The SQLite database and uploaded images are **erased whenever the service redeploys, restarts or spins down**, which happens after 15 minutes without traffic. Accounts, tickets and images created in the demo are lost. Each fresh start recreates the administrator from the environment variables and loads the synthetic demo tickets. Do not enter real customer data.

## Settings

| Setting | Value |
|---|---|
| Runtime | Python 3 (version from `.python-version`), Free plan |
| Build command | `pip install -r requirements-render.txt && npm --prefix customer-portal ci && npm --prefix customer-portal run build && npm --prefix admin-portal ci && npm --prefix admin-portal run build` |
| Start command | `python -m uvicorn backend.app.main:app --host 0.0.0.0 --port $PORT --workers 1 --no-proxy-headers` |
| Health check path | `/api/health` |

`render.yaml` contains the same settings. In Render, choose **New > Blueprint** and select the repository.

| Environment variable | Required | Value |
|---|---|---|
| `SUPPORTFLOW_SECRET_KEY` | Yes | At least 32 random characters. The Blueprint generates it. |
| `SUPPORTFLOW_ADMIN_EMAIL` | Yes | Administrator sign-in email. Enter it in Render. |
| `SUPPORTFLOW_ADMIN_PASSWORD` | Yes | A new, unique password of 10 or more characters. Enter it in Render. |
| `SUPPORTFLOW_COOKIE_SECURE` | Yes | `true`, because Render serves the app over HTTPS |
| `SUPPORTFLOW_DISABLE_EMBEDDINGS` | Yes | `1`, to stay within 512 MB of memory |
| `SUPPORTFLOW_SEED_DEMO` | No | `true` loads the demo tickets. `false` starts empty. |
| `ANTHROPIC_API_KEY` | No | Leave unset. Drafts then use templates and images are not analysed. |

Enter secrets only in the Render dashboard. To create one: `python -c "import secrets; print(secrets.token_urlsafe(24))"`. Anyone given the administrator password can read and delete everything in the demo.

## Differences from a local run

- **Off:** semantic search, similar tickets, help-article matches, and adding or editing articles. They need an embedding model that does not fit in 512 MB. Drafts use general templates instead of quoting an article.
- **On:** classification, priority, English and Nepali detection, both portals, conversations, image uploads, drafts and analytics.
- The first visit after a quiet period waits for the service to start, which takes a minute or more.
