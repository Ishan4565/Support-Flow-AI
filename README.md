# SupportFlow AI

An AI copilot for customer-support teams. It classifies incoming tickets, estimates their priority, finds similar tickets and relevant help articles, and drafts a reply that a human reviews. It has two separate web apps: a customer portal, where people ask for help and follow the conversation, and an admin portal for support staff. Drafts are never sent automatically, and the app never takes account, payment, refund or order actions.

| Customer portal | Conversation |
|---|---|
| ![Customer portal](docs/screenshots/customer-landing.png) | ![Conversation](docs/screenshots/customer-request.png) |

**Admin portal**

![Dashboard](docs/screenshots/dashboard.png)

| Ticket and copilot | Model evaluation |
|---|---|
| ![Ticket](docs/screenshots/ticket.png) | ![Model](docs/screenshots/model.png) |

| Inbox | Knowledge base |
|---|---|
| ![Inbox](docs/screenshots/inbox.png) | ![Knowledge base](docs/screenshots/knowledge.png) |

<details><summary>More: analytics, customer home, mobile</summary>

![Analytics](docs/screenshots/analytics.png)
![Customer home](docs/screenshots/customer-home.png)
<img src="docs/screenshots/mobile-customer.png" width="280"> <img src="docs/screenshots/mobile-inbox.png" width="280">

</details>

## Run it (Windows PowerShell)

Requires Python 3.11+ and Node.js 22+. The first run needs internet access to download packages and the embedding model (about 90 MB).

First copy `.env.example` to `.env` and fill in the three required settings: a secret key and the administrator's email and password. The backend will not start without them.

```powershell
cd SupportFlowAI
powershell -ExecutionPolicy Bypass -File .\setup.ps1    # once
powershell -ExecutionPolicy Bypass -File .\start.ps1    # serves both portals
```

| App | Address | With `-Dev` |
|---|---|---|
| Customer portal | http://127.0.0.1:8000/ | http://localhost:5173/ |
| Admin portal | http://127.0.0.1:8000/admin/ | http://localhost:5174/admin/ |

- **Easiest start:** double-click `start.bat`. It opens both portals when they are ready. Keep its window open, because closing it stops the app and the site can't be reached.
- **Development with hot reload:** add `-Dev` to `start.ps1`. Each portal has its own dev server.
- **API docs:** http://127.0.0.1:8000/docs
- **Sign in:** administrators sign in at `/admin/` with the email and password from `.env`. Customers create an account in the customer portal. The two sessions are separate, so you can use both portals in one browser.
- **Admin shortcuts:** `J`/`K` move through tickets, `Enter` opens one, `/` searches, `C` creates a ticket, `R` jumps to the reply box, `U` returns to the inbox and `Ctrl+Enter` sends.
- **Changing the administrator password:** `.env` is only used to create the account the first time. Editing it later does not change the stored password, and the backend logs a warning when the two differ.
- **Back up:** stop the app and copy `database\supportflow.db` and the `database\uploads` folder, which holds the images. If an update needs a database change, a `supportflow.pre-migration-*.db` copy is made first.
- **Reset (deletes every account and ticket):** stop the app and run `Remove-Item database\supportflow.db, database\supportflow.db-*`, then delete `database\uploads`.

## Free online demo

[docs/DEPLOY_RENDER.md](docs/DEPLOY_RENDER.md) explains how to run a demo on Render's free plan. Its database and uploaded images are temporary and are erased on every restart.

## Images and languages

- **Images:** customers and administrators can attach up to 5 JPEG, PNG or WebP images (8 MB each) to a message. Files are checked by content, stored under random names in `database\uploads`, and served only to the ticket's customer and administrators. Administrators can also add staff-only images to a ticket.
- **Image analysis (needs an API key):** Claude describes visible damage, separates what is visible from what is only possible, and says whether the image fits the complaint. The ticket page labels this as AI observations. It never decides on a refund or exchange. Without a key, or if the analysis fails, the image is kept and marked "Not analysed" with the reason.
- **Languages:** each customer message is detected as English, Romanized Nepali or Nepali in Devanagari. Drafts use the language and script of the customer's latest meaningful message. A Claude draft in the wrong one is requested again, then replaced by a template.

### Optional: Claude-written drafts and image analysis

No paid account is needed: tickets, uploads, language detection and reply drafts all work without an API key. In that case, English drafts quote the best-matching help article word for word, Nepali drafts use fixed Nepali wording that asks for the missing details, and images are not analysed. To have Claude write them instead, set `ANTHROPIC_API_KEY` in `.env`. The default model is `claude-opus-5-6`, which requires 30-day data retention on the API account.

With a key set, each draft request sends the ticket subject, the conversation, the customer's first name, image observations and matching help passages to the Anthropic API. New customer images are sent once for analysis, as reduced copies without metadata such as location. The customer's email address and surname fields are not sent, but anything typed into a message or visible in an image is. To turn off image analysis only, set `SUPPORTFLOW_IMAGE_ANALYSIS=false`.

## Model results

Measured by `python -m ml.train` and `python -m ml.external_eval`, and stored in [`ml/artifacts/metrics.json`](ml/artifacts/metrics.json). The app's **Analytics > Model evaluation** tab reads the same file.

| Category model (11 classes) | Rows | Accuracy | Macro F1 |
|---|---|---|---|
| Majority-class baseline | 4,722 | – | 0.032 |
| Held-out test set | 4,722 | 0.9989 | 0.9988 |
| **Real queries from another domain (Banking77)** | 320 | **0.731** | **0.762** |

Test set: macro precision 0.9988, macro recall 0.9988, weighted F1 0.9989. The 27-class intent model scores 0.9976 macro F1. Per-class results and the confusion matrix are in the app.

**Read the 99.9% with care.** The training dataset is template-generated, so its test questions look like its training questions. The external check is the better guide to unfamiliar wording. The model gets only 18% of "charged twice" queries right, for example. For queries scoring at or above the 0.60 review threshold (72% of them), accuracy rises to 85%. The interface flags everything below it.

How leakage was handled:

1. 3,263 repeated texts were removed after normalising case, typography and IDs.
2. `{{Order Number}}` and `{{Invoice Number}}` placeholders were merged into one neutral token, because the placeholder name gives away the label.
3. After an 80/20 stratified split, 11,458 training rows at least 80% similar to any test row were removed (18,887 down to 7,429).
4. Features were chosen by 3-fold cross-validation on training data only. The test set was scored once, and the model that was scored is the model that ships.

**Priority is rule-based, not learned.** The dataset has no priority labels. Each rule adds visible points, and the ticket page lists every rule that fired.

### Data

| Data | Used for | Source and license |
|---|---|---|
| [Bitext customer support](https://huggingface.co/datasets/bitext/Bitext-customer-support-llm-chatbot-training-dataset) | Training and testing | CDLA-Sharing-1.0, checksum verified |
| [Banking77](https://github.com/PolyAI-LDN/task-specific-datasets) | External check only | PolyAI, CC-BY-4.0 |
| `database/demo_data.py` | Demo tickets and articles only | Synthetic, written for this project |

Demo rows are stored with `is_demo = true`, labelled in the interface, and never used for training or metrics.

## Tests

```powershell
.venv\Scripts\python.exe -m pytest     # ML, retrieval, API, sign-in, portal, images, languages
cd customer-portal; npm test           # Sign-in, requests, replies, photos, rating
cd ..\admin-portal; npm test           # Sign-in, copilot, conversation, images, inbox
```

If Node came from the project's `.tools` folder, first run `$env:Path = "$PWD\.tools\node;$env:Path"` from the project root.

## Known limitations

- Classification is weaker on wording unlike the training data, as shown above. It is trained on English only. For Nepali, known words are swapped for English ones first, so category and article matches are rougher. Check them.
- Language detection uses word lists. Unusual spellings, very short messages and Hindi can be missed, and the draft is then in English.
- The Nepali templates and prompts have not been reviewed by a professional translator.
- Similarity thresholds (0.50 for evidence, 0.40 for similar tickets) were set by inspecting the demo data, not tuned on labelled relevance data.
- Claude drafts and image analysis are tested with a simulated API, including failures and invented citations. They have not been run against the live API.
- Citation checks confirm that a cited article was retrieved. They cannot prove that every sentence is supported, which is why a person approves each draft.
- Built for local use. Before exposing it to a network, serve it over HTTPS and set `SUPPORTFLOW_COOKIE_SECURE=true`.
- Signing out clears the browser's cookie. A copied session token stays valid until it expires, after 7 days.
- There is no password reset, email verification or email notification. Customers see replies in the portal.
- Tickets that an agent enters by hand have no portal customer, so replies to them are copied out, not sent.
- Agent corrections are stored and reported, but do not retrain the model.
- Documents can be pasted or imported as `.txt` or `.md`. PDF import was deferred.

## Next steps

1. Retrain on agent corrections, with a labelled set of real tickets for evaluation.
2. Calibrate model scores and tune the review threshold by cost of error.
3. Label query and article pairs, then measure retrieval with recall@k and MRR.
4. Add password reset, email notifications and an audit trail.
5. Add PDF import and a helpdesk integration that keeps the approval step.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for how it fits together.
