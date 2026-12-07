# AarogyaHub

AarogyaHub is a telemedicine platform for India. A patient finds a verified doctor, books a slot, sees the doctor on a video call, gets a digital prescription and orders the medicines from a partner pharmacy. Patients can also upload DICOM scans, and Google Gemini assists with a symptom chatbot, prescription drafts, scan notes and an AI fracture check. Every AI result is marked as not verified until a doctor reviews it.

| Part | Technology |
|---|---|
| Frontend | React 19, TypeScript, Vite, Tailwind CSS v4, React Router |
| Backend | FastAPI (Python 3.12), SQLAlchemy 2, Pydantic v2 |
| Database | MySQL 8 (TiDB Cloud in the free deployment) |
| AI | Google Gemini 2.5 Flash |
| Video | WebRTC, with a FastAPI WebSocket for signalling |
| Imaging | pydicom, NumPy, Pillow |
| Payments, maps, email | Razorpay, Google Maps and Places, SMTP |
| Tests | pytest, Vitest, Testing Library, MSW |

## User roles

| Role | Portal | What they do |
|---|---|---|
| Patient | `/patient` | Book doctors, join video calls, read prescriptions, upload and share reports and scans, run the AI fracture check, message doctors, order medicines |
| Doctor | `/doctor` (after admin approval) | Set weekly hours, run consultations, write notes and prescriptions with an AI draft, review shared scans and AI results, message patients |
| Pharmacy | `/pharmacy` (after admin approval) | Manage stock and prices, process orders from placed to delivered |
| Admin | `/admin` | Approve doctors and pharmacies, block patients, manage medicines, monitor AI, write help articles, read the audit log |

## Project structure

```
Aarogyahub/
  README.md                  this file
  DEPLOY.md                  free deployment on Render and TiDB Cloud
  Dockerfile                 builds the website and the API into one image
  render.yaml                Render Blueprint for the free web service
  docs/
    database-diagram.md      every table with its columns and rules
  backend/                   FastAPI API (see backend/README.md)
    app/
      main.py                creates the app, serves the built website
      api/v1/                routes: auth, doctors, appointments, consultations,
                             reports, dicom, messages, shop, orders, ai, admin/
      core/                  settings, security, dependencies, errors, file storage
      db/                    engine and session
      models/                SQLAlchemy tables
      schemas/               Pydantic request and response models
      services/              business logic: slots, calls, DICOM, Gemini, email,
                             payments, places, audit, knowledge base
      agents/                AI fracture check: agent, harness, guardrails,
                             imaging, rate limiter (see agents/README.md)
    scripts/                 create tables, seed data, create the admin
    evals/                   AI evals for the fracture check (see evals/README.md)
    tests/                   integration tests and offline AI evals
  frontend/                  React app (see frontend/README.md)
    src/
      app/                   router, layouts, route guards
      api/                   typed API client, one file per area
      components/ui/         buttons, forms, modals, charts
      features/              pages by area: public, auth, patient, doctor,
                             pharmacy, admin, consultation, chatbot, shop,
                             portal, security
      hooks/ lib/ store/     shared hooks, helpers, auth state
      styles/                Tailwind theme
      test/                  Vitest tests and the MSW fake API
```

## System architecture

The backend serves the API and the built website from one address. Video goes straight between the two browsers; the backend only relays the setup messages.

```mermaid
flowchart TB
    subgraph Browsers["Browsers (React app)"]
        direction TB
        P["Patient"]
        D["Doctor"]
        PH["Pharmacy and admin"]
        P <== "video and audio, peer to peer (WebRTC)" ==> D
    end

    subgraph Backend["FastAPI service (one Docker image)"]
        direction TB
        WEB["Website<br/>built React files"]
        API["REST API /api/v1<br/>auth, booking, reports, shop, admin"]
        WS["WebSocket signalling<br/>offer, answer, ICE"]
        AI["AI services and agent<br/>guardrails, rate limits"]
        DCM["DICOM parsing<br/>pydicom"]
    end

    subgraph Outside["Outside services (keys only on the server)"]
        direction TB
        DB[("MySQL / TiDB<br/>data and uploaded files")]
        GEM["Google Gemini<br/>2.5 Flash"]
        MAIL["SMTP<br/>(Brevo)"]
        MAPS["Google<br/>Places API"]
        PAY["Razorpay"]
    end

    Browsers -- "HTTPS with JWT, and WebSocket" --> Backend
    Backend --> Outside
```

| Component | Job |
|---|---|
| React app | Four portals and the public site. Keeps the access token in memory and refreshes it with an HttpOnly cookie |
| REST API | Every business rule and permission check. Roles are enforced on the server |
| WebSocket signalling | Checks who may join a call, then forwards `offer`, `answer`, `ice` and `hangup` messages |
| AI services | Builds prompts, calls Gemini with a JSON schema, validates and cleans the answer |
| DICOM parsing | Indexes studies, series and images from `.dcm` and `.zip` uploads; renders pixels for AI |
| Database | All data, plus uploaded files in 1 MB chunks |
| STUN / TURN | Used by the browsers, not the backend, to find a network path for the video. Google's public STUN by default; TURN is optional |

## Data flow

### Care journey: booking to medicine delivery

```mermaid
sequenceDiagram
    actor P as Patient
    participant API as Backend
    participant DB as Database
    actor D as Doctor
    actor PH as Pharmacy

    P->>API: GET /doctors/{id}/slots?date=
    API->>DB: weekly hours minus booked slots (IST)
    P->>API: POST /appointments
    API->>DB: insert, unique (doctor, active_slot) blocks double booking
    D->>API: POST /consultation/start
    P->>API: POST /consultation/join
    Note over P,D: Video call, browser to browser
    D->>API: PUT /consultation/report (notes, medicines)
    D->>API: POST /consultation/end
    P->>API: GET prescription, then POST /orders
    API->>DB: lock stock, copy prices, create order (one transaction)
    PH->>API: confirm, pack, dispatch, deliver
    API->>DB: update status, put stock back on cancel
```

### Scan upload and AI fracture check

```mermaid
sequenceDiagram
    actor P as Patient
    participant API as Backend
    participant DB as Database
    participant G as Gemini
    actor D as Doctor

    P->>API: POST /reports (.dcm or .zip)
    API->>DB: file bytes into file_chunks
    API->>API: read DICOM headers only
    API->>DB: dicom_studies, dicom_series, dicom_instances
    P->>API: POST /reports/{id}/shares (doctor)
    P->>API: POST /reports/{id}/dicom/fracture-checks (consent)
    API->>API: quota, cache, burned-in text check, 768 px images
    API->>G: first read (pixels only)
    G-->>API: JSON verdict, findings, zoom areas
    opt unsure and asked to zoom
        API->>G: final read with crops
        G-->>API: JSON verdict
    end
    API->>API: guardrails and safety rules
    API->>DB: fracture_checks, ai_calls
    API-->>P: plain wording, "Not verified by a doctor"
    D->>API: GET check (full answer and trace)
    D->>API: POST /fracture-checks/{id}/review (agree or disagree)
```

### Sign-in

```mermaid
sequenceDiagram
    actor U as User
    participant FE as React app
    participant API as Backend

    U->>FE: email and password
    FE->>API: POST /auth/login
    alt two-step sign-in is on
        API-->>FE: MFA challenge
        U->>FE: authenticator or backup code
        FE->>API: POST /auth/login/mfa
    end
    API-->>FE: access token (15 min) + refresh cookie (7 days, HttpOnly)
    FE->>API: requests with Authorization: Bearer
    FE->>API: POST /auth/refresh on page load or after a 401
```

## Database relationships

29 tables. `users` holds every login; each role has one profile table linked to it. Full columns and rules are in [docs/database-diagram.md](docs/database-diagram.md).

```mermaid
erDiagram
    users ||--o| patients : "has profile"
    users ||--o| doctors : "has profile"
    users ||--o| admins : "has profile"
    users ||--o| pharmacies : "owns"
    users ||--o{ backup_codes : "has"
    doctors ||--o{ doctor_documents : "uploads"
    doctors ||--o{ doctor_availability : "sets hours"
    users ||--o{ appointments : "books"
    doctors ||--o{ appointments : "attends"
    appointments ||--o| consultations : "takes place as"
    consultations ||--o| consultation_reports : "has"
    consultation_reports ||--o{ consultation_medicines : "prescribes"
    users ||--o{ messages : "chats"
    doctors ||--o{ messages : "chats"
    users ||--o{ reports : "uploads"
    reports ||--o{ report_shares : "shared through"
    doctors ||--o{ report_shares : "can view"
    reports ||--o| dicom_studies : "scan"
    dicom_studies ||--o{ dicom_series : "has"
    dicom_series ||--o{ dicom_instances : "has"
    appointments |o--o{ ai_suggestions : "prescription drafts"
    reports |o--o{ ai_suggestions : "scan findings"
    doctors ||--o{ ai_suggestions : "reviews"
    reports ||--o{ fracture_checks : "AI checks"
    users ||--o{ fracture_checks : "runs"
    doctors |o--o{ fracture_checks : "reviews"
    pharmacies ||--o{ pharmacy_stock : "sells"
    medicines ||--o{ pharmacy_stock : "stocked as"
    users ||--o{ orders : "places"
    pharmacies ||--o{ orders : "fulfils"
    orders ||--|{ order_items : "contains"
    medicines ||--o{ order_items : "ordered as"
    appointments |o--o{ orders : "prescription from"
    reports |o--o{ orders : "prescription file"
    users |o--o{ audit_events : "did (admin)"
    users |o--o{ kb_articles : "wrote (admin)"
```

Three tables have no foreign keys on purpose:

| Table | Matched by | Why |
|---|---|---|
| `email_codes` | email | Codes are sent before the account exists |
| `ai_calls` | nothing | A usage log of tokens and timings that outlives deleted checks |
| `file_chunks` | `storage_path` | File bytes for reports and doctor documents; deleted with them |

Rules the database enforces: no double booking (unique doctor and slot), one profile per account, unique email, phone, licence and drug licence numbers, a medicine listed once per pharmacy, a report shared once per doctor, and one consultation per appointment.

## Running it locally

You need Python 3.12, Node 20 or newer, and MySQL 8.

```powershell
cd backend
python -m venv .venv
.venv\Scripts\python -m pip install -e ".[dev]"
copy .env.example .env
.venv\Scripts\python -m scripts.seed_users
.venv\Scripts\python -m scripts.create_admin
.venv\Scripts\python -m uvicorn app.main:app --reload --port 8000
```

Fill in `backend/.env` before running the scripts (database URL and `JWT_SECRET` at least). Then, in a second terminal:

```powershell
cd frontend
npm install
npm run dev
```

Open http://localhost:5173. Full setup, settings and optional keys are in [backend/README.md](backend/README.md) and [frontend/README.md](frontend/README.md).

## Tests

```powershell
cd backend; .venv\Scripts\python -m pytest
```

```powershell
cd frontend; npm test
```

248 backend tests (including 15 offline AI eval cases) and 109 frontend tests. The live AI eval is described in [backend/evals/README.md](backend/evals/README.md).

## Deployment

The app deploys for free as one Docker web service on Render, with TiDB Cloud as the database and Brevo for email. Step by step: [DEPLOY.md](DEPLOY.md).

## More documentation

| File | What it covers |
|---|---|
| [backend/README.md](backend/README.md) | Every table and route, how booking, video, AI, pharmacy, login and the admin portal work |
| [backend/app/agents/README.md](backend/app/agents/README.md) | The fracture check agent, harness, guardrails and free-tier limits |
| [backend/evals/README.md](backend/evals/README.md) | AI evals, release gates and results |
| [frontend/README.md](frontend/README.md) | Frontend structure, pages and conventions |
| [docs/database-diagram.md](docs/database-diagram.md) | Full database diagram with columns |
| [DEPLOY.md](DEPLOY.md) | Free deployment |
