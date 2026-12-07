# AarogyaHub backend

FastAPI + MySQL. It has sign-up and login for patients and doctors, doctor profiles, and the admin routes for doctors and patients.

## Tables

| Table | What it holds |
|---|---|
| `users` | Every account: name, email, phone, city, password hash, role (patient, doctor, admin or pharmacy), blocked or not, and two-step sign-in: on or off, the encrypted authenticator key, the last code used, wrong tries and lock time |
| `email_codes` | Sign-up email codes: email, purpose, a hash of the code, wrong tries, expiry, when it was used |
| `backup_codes` | Each user's one-time backup codes for two-step sign-in, stored as hashes |
| `doctors` | A doctor's profile: speciality, licence number, council, experience, fee, qualifications, bio, and review status (pending, verified or rejected) with the rejection reason |
| `patients` | A patient's health details: date of birth, gender, blood group, allergies |
| `admins` | An admin's job title |
| `doctor_documents` | Licence, degree and ID files a doctor uploads for approval |
| `doctor_availability` | A doctor's weekly hours: day, start, end, slot length (5 to 30 minutes) |
| `appointments` | A booking: patient, doctor, start and end time (UTC), status, fee, reason |
| `consultations` | When a booked consultation started and ended |
| `consultation_reports` | The doctor's report: symptoms, diagnosis, other instructions, advice, follow-up date |
| `consultation_medicines` | The medicines in a report: name, dose, how often, days, notes, in order |
| `reports` | Files a patient uploads: PDFs, images and scans |
| `report_shares` | Which doctors a patient has shared each report with |
| `dicom_studies` | The scan inside a DICOM report: study UID, date, description, modality, body part, counts |
| `dicom_series` | Each series in a scan: series UID, number, modality, description, image count |
| `messages` | Chat messages between a patient and a doctor: who sent it, the text, when, and when it was read |
| `pharmacies` | Partner pharmacies: the owner's account, name, drug licence, GSTIN, address, map position, hours, delivery fee, minimum order, and review status |
| `medicines` | The medicine catalogue: name, salt and strength, form, pack, maker, MRP, prescription needed, shown in the shop or not |
| `pharmacy_stock` | What each pharmacy sells: its price (at most the MRP) and how many it has |
| `orders` | A medicine order: patient, pharmacy, status, payment method and status, totals, delivery address, prescription, Razorpay IDs |
| `order_items` | The medicines in an order, with the name, pack and price at the time of ordering |
| `ai_suggestions` | AI prescription drafts and scan findings: kind, status (pending, accepted, rejected), the doctor, the appointment or scan, the AI's answer, the model |
| `dicom_instances` | Each image in a series: SOP UID, number, size in pixels, and its name inside the zip |
| `fracture_checks` | AI fracture checks on a scan: who ran it, the verdict and confidence, the full answer, an image hash for the cache, model, prompt version, calls, tokens, time, and the doctor's review (agreed or disagreed, note) |
| `ai_calls` | One row per Gemini call made by the fracture check: purpose, model, outcome, error code, tokens, time. No prompt, image or answer text |
| `audit_events` | The audit log: who (and their name at the time), the action, what it was done to, a short summary, details, IP address, time |
| `kb_articles` | Knowledge base articles for the chatbot: title, category, text, draft or published, who edited last, dates |

## Routes

All routes start with `/api/v1`.

| Route | Who | What it does |
|---|---|---|
| `POST /auth/register` | anyone | Creates a patient account |
| `POST /auth/email-code` | anyone | Emails a 6-digit code to a new address (once a minute) |
| `POST /auth/email-code/verify` | anyone | Checks the code and returns an `email_token` (30 minutes) |
| `POST /auth/register/doctor/mfa` | anyone with an `email_token` | Starts authenticator setup: QR code, key and a `setup_token` |
| `POST /auth/register/doctor/mfa/verify` | anyone with a `setup_token` | Checks the first app code and returns an `mfa_token` |
| `POST /auth/register/doctor` | anyone with both tokens | Creates a doctor account and profile, waiting for review, and returns 8 backup codes |
| `POST /auth/login` | anyone | Returns an access token and sets a refresh cookie, or `{mfa_required, mfa_token}` when two-step sign-in is on |
| `POST /auth/login/mfa` | anyone with an `mfa_token` | Takes an app code or a backup code and finishes the login |
| `GET /auth/mfa` | logged in | Two-step sign-in status and backup codes left |
| `POST /auth/mfa/setup` | logged in | Starts authenticator setup |
| `POST /auth/mfa/enable` | logged in | Checks the first app code, turns two-step sign-in on, returns backup codes |
| `POST /auth/mfa/disable` | logged in, not doctors | Turns it off (needs the password and a code) |
| `POST /auth/mfa/backup-codes` | logged in | Replaces the backup codes (needs a code) |
| `POST /auth/refresh` | anyone with the cookie | Returns a new access token |
| `POST /auth/logout` | anyone | Clears the refresh cookie |
| `GET /users/me` | signed in | The signed-in user's account |
| `GET /patients/me` | patient | The patient's own account and health details |
| `PUT /patients/me` | patient | Updates name, phone, city and health details |
| `GET /doctors/me` | doctor | The doctor's own profile and review status. `NO_DOCTOR_PROFILE` if there isn't one yet |
| `PUT /doctors/me` | doctor | Creates or updates the profile. A new or rejected profile goes for review |
| `GET /doctors` | anyone | Approved doctors, by search and speciality |
| `GET /doctors/{id}` | anyone | One approved doctor |
| `GET /doctors/{id}/slots?date=` | anyone | Free slots on a day |
| `GET`, `POST /doctors/me/availability` | approved doctor | Weekly hours |
| `DELETE /doctors/me/availability/{id}` | approved doctor | Remove hours |
| `GET`, `POST /doctors/me/documents` | doctor | List or upload documents (PDF, JPG, PNG) |
| `GET /doctors/me/documents/{id}/file` | doctor | Open own document |
| `DELETE /doctors/me/documents/{id}` | doctor, not yet approved | Remove a document |
| `POST /appointments` | patient | Book a free slot |
| `GET /appointments/me` | patient or doctor | Own appointments (`status`, `upcoming` filters) |
| `GET /appointments/{id}` | its patient or doctor | One appointment |
| `POST /appointments/{id}/cancel` | its patient or doctor | Cancel before it starts |
| `POST /appointments/{id}/no-show` | its doctor | Mark a no-show after the start time |
| `POST /appointments/{id}/consultation/start` | its doctor | Start, from 10 minutes before until the end time |
| `POST /appointments/{id}/consultation/end` | its doctor | End; the appointment becomes completed |
| `POST /appointments/{id}/consultation/join` | its patient or doctor | Check the call is open and get the STUN/TURN servers. The patient gets `waiting: true` until the doctor starts |
| `WS /appointments/{id}/consultation/signal` | its patient or doctor | WebRTC signalling for the video call |
| `GET /appointments/{id}/consultation` | its patient or doctor | Start and end times |
| `PUT /appointments/{id}/consultation/report` | its doctor | Write or update the consultation report and its medicine list |
| `GET /appointments/{id}/consultation/report` | its patient or doctor | Read the report, with the doctor and patient details for printing |
| `POST /reports` | patient | Upload a report (PDF, JPG, PNG, DCM, ZIP) |
| `GET /reports/me` | patient | Own reports, with who they're shared with |
| `GET /reports/shared-with-me` | doctor | Reports patients shared with this doctor |
| `GET /reports/{id}/file` | owner, or a doctor it's shared with | Open the file |
| `DELETE /reports/{id}` | owner | Delete a report and its file |
| `POST /reports/{id}/shares` | owner | Share with an approved doctor |
| `DELETE /reports/{id}/shares/{doctor_id}` | owner | Stop sharing |
| `GET /reports/{id}/dicom` | owner, or a doctor it's shared with | The scan's study and series. `NOT_DICOM` if it isn't a scan |
| `GET /reports/{id}/dicom/series/{series_id}` | owner, or a doctor it's shared with | The images in a series, in order |
| `GET /reports/{id}/dicom/instances/{instance_id}/file` | owner, or a doctor it's shared with | Download one image (`.dcm`) |
| `POST /ai/chat` | anyone | AI reply to a symptom message, with up to 3 recommended doctors |
| `POST /appointments/{id}/consultation/ai/prescription` | its doctor, once started | AI prescription draft (pending) |
| `POST /reports/{id}/dicom/ai` | a doctor the scan is shared with | AI findings for the scan (pending) |
| `GET /reports/{id}/dicom/ai` | owner, or a doctor it's shared with | Scan AI findings: the doctor's own, or only accepted ones for the patient |
| `POST /reports/{id}/dicom/fracture-checks` | owner, or a doctor it's shared with | Run the AI fracture check. Needs `{"consent": true}` |
| `GET /reports/{id}/dicom/fracture-checks` | owner, or a doctor it's shared with | The scan's fracture checks, newest first. Patients get a shorter result |
| `POST /fracture-checks/{id}/review` | a doctor the scan is shared with | Agree or disagree with a check, with a note the patient sees |
| `GET /admin/ai/usage` | admin | AI limits, calls in the last 24 hours, and tokens and time by purpose |
| `GET /admin/overview` | admin | Dashboard numbers, what needs attention, bookings for 14 days, recent admin activity |
| `GET /admin/ai/summary?days=` | admin | AI fracture check monitoring for 1 to 90 days: usage against limits, verdicts, doctor reviews, safety flags, cost, per-day counts |
| `GET /admin/ai/checks`, `GET /admin/ai/checks/{id}` | admin | Every fracture check (filter by `q`, `verdict`, `review`); one check with the full AI answer. Opening one is audited |
| `GET /admin/ai/evals` | admin | The latest live eval runs and their release gates, read from `evals/results/*.json` |
| `GET /admin/audit?q=&area=&from=&to=` | admin | The audit log, newest first |
| `GET /admin/audit/export` | admin | The same filters as a CSV file (up to 5000 rows). Exporting is audited |
| `GET`, `POST /admin/kb/articles`, `GET`, `PUT`, `DELETE /admin/kb/articles/{id}` | admin | Knowledge base articles. Only drafts can be deleted |
| `POST /admin/kb/articles/{id}/publish`, `/unpublish` | admin | Make an article live for the chatbot, or take it back to draft |
| `POST /ai/suggestions/{id}/accept`, `/reject` | the doctor who asked | Accept or reject an AI suggestion |
| `GET /messages/contacts` | patient, approved doctor | The people you can message, with last message, unread count, attended and last visit |
| `GET /messages/{contact_id}` | patient, approved doctor | The conversation, oldest first; marks the other side's messages read |
| `POST /messages/{contact_id}` | patient, approved doctor | Send a message (`contact_id` is the doctor's id for a patient, the patient's id for a doctor) |
| `POST /auth/register/pharmacy` | anyone | Pharmacy sign-up (waits for review) |
| `GET /pharmacies/nearby?lat=&lng=&radius_km=` | anyone | Live Google pharmacies plus partners near a point, nearest first |
| `GET /pharmacies?q=` | anyone | Live Google pharmacies plus partners for an area, city or pincode |
| `GET /medicines?q=&pharmacy_id=` | anyone | Search the catalogue, with the lowest price and how many pharmacies have it |
| `GET /medicines/{id}?lat=&lng=` | anyone | A medicine and the pharmacies that have it in stock |
| `GET /orders/checkout-options` | patient | Whether online payment is on, and the patient's prescriptions |
| `POST /orders` | patient | Place an order |
| `GET /orders/me`, `GET /orders/{id}` | patient | My orders, one order |
| `POST /orders/{id}/cancel` | patient | Cancel while placed or confirmed |
| `POST /orders/{id}/payment`, `/payment/verify` | patient | Start a Razorpay payment, then check its signature |
| `GET`, `PUT /pharmacy/me` | pharmacy | My pharmacy; change phone, hours, delivery fee, minimum order |
| `GET`, `POST /pharmacy/me/stock`, `PUT`, `DELETE /pharmacy/me/stock/{id}` | verified pharmacy | Stock: list (`q`, `low`), add, change, remove |
| `POST /pharmacy/me/medicines` | verified pharmacy | Add a missing medicine to the catalogue |
| `GET /pharmacy/me/orders?group=new\|active\|done` | verified pharmacy | My orders |
| `POST /pharmacy/me/orders/{id}/status` | verified pharmacy | Confirm, reject, pack, dispatch or deliver |
| `GET /pharmacy/me/orders/{id}/prescription` | verified pharmacy | Open the uploaded prescription |
| `GET /admin/pharmacies`, `POST /admin/pharmacies` | admin | List pharmacies; add a partner pharmacy (approved straight away) |
| `POST /admin/pharmacies/{id}/verify` | admin | Approve a sign-up, or reject it with a reason |
| `GET`, `POST /admin/medicines`, `PUT /admin/medicines/{id}` | admin | The catalogue |
| `GET /admin/orders` | admin | Every order, by status and search |
| `GET /admin/doctors` | admin | Doctors, filtered by status and search |
| `GET /admin/doctors/{id}` | admin | One doctor |
| `POST /admin/doctors/{id}/verify` | admin | Approve, or reject with a reason |
| `GET /admin/doctors/{id}/documents` | admin | A doctor's uploaded documents |
| `GET /admin/doctors/{id}/documents/{doc_id}/file` | admin | Open a document while reviewing |
| `GET /admin/appointments/summary` | admin | How many appointments there are in each status |
| `GET /admin/appointments` | admin | Every appointment, filtered by patient or doctor name, status and day |
| `GET /admin/appointments/{id}` | admin | One appointment with its consultation times and the doctor's notes and medicines |
| `GET /admin/patients` | admin | Patients, filtered by search and status |
| `GET /admin/patients/{id}` | admin | One patient, with health details |
| `PATCH /admin/patients/{id}/block` | admin | Block (with a reason) or unblock |
| `GET /health` | anyone | Is the API up and can it reach MySQL |

## How doctor approval works

1. The doctor picks Doctor on the sign-up page (`/register?role=doctor`) and goes through five steps: account, email code, practice details, authenticator app, review. Everything is sent once, to `/auth/register/doctor` (see "How email codes and two-step sign-in work").
2. The profile starts as `pending`. The doctor can log in, but sees "under review" instead of the doctor portal.
3. An admin opens Doctors in the admin console and approves the profile, or rejects it with a reason.
4. Approved: the doctor portal opens. Rejected: the doctor sees the reason, fixes the details and sends them again (`PUT /doctors/me`), which sets the status back to `pending`.
5. A profile can only be approved or rejected while it is `pending`.

## How booking works

1. An approved doctor adds weekly hours. Times are in Indian time (IST).
2. `GET /doctors/{id}/slots?date=` turns those hours into slots for that day, leaving out past and booked slots.
3. The patient books one of those exact slot times. Anything else gets `SLOT_NOT_AVAILABLE`.
4. Two people can't book the same slot: `appointments.active_slot` holds the start time while the booking is active, and a unique key on (doctor, active_slot) blocks a second booking. Cancelling clears it, so the slot opens again.
5. The doctor starts the consultation from 10 minutes before the slot, ends it, and writes the consultation report: notes, a list of medicines, advice and a follow-up date. Saving again replaces the medicine list.
6. The patient reads the report and can print the prescription. It shows the doctor's registration number and the patient's age, gender and allergies.

## How video consultations work

Video uses WebRTC. The camera and microphone go **straight between the two browsers**. The backend never sees the video; it only checks who may join and passes short setup messages between the doctor and the patient over a WebSocket. There is no video service to sign up for.

### The big picture

```mermaid
flowchart LR
    D[Doctor's browser] -- "HTTPS: start, join, end, notes" --> API[FastAPI backend]
    P[Patient's browser] -- "HTTPS: join, read notes" --> API
    D <-- "WebSocket /consultation/signal<br/>offer, answer, ice, hangup" --> API
    P <-- "WebSocket /consultation/signal" --> API
    API --> DB[(MySQL)]
    D -. "STUN: find own public address" .-> S[STUN server]
    P -. "STUN" .-> S
    D <== "video and audio (peer to peer)" ==> P
```

| Path | What travels on it |
|---|---|
| HTTPS to the API | Appointment status, start and end, the notes and prescription |
| WebSocket to the API | Small JSON setup messages only (`offer`, `answer`, `ice`, `hangup`) |
| Browser to browser | The live video and audio, encrypted by WebRTC |
| STUN server | Each browser asks "what is my public address?" so the other side can reach it |

### Step by step

**1. Opening the call page**

From 10 minutes before the booked time, the appointments page shows **Open consultation** (doctor) or **Join call** (patient). Both go to `/doctor/consultation/:id` or `/patient/consultation/:id`, which loads `GET /appointments/{id}` and checks the status again every 10 seconds.

**2. The patient waits**

The patient's page calls `POST /appointments/{id}/consultation/join` every 5 seconds:

```json
{ "status": "scheduled", "waiting": true, "ice_servers": [] }
```

While `waiting` is `true`, the patient sees a waiting room with their camera preview.

**3. The doctor starts**

The doctor presses **Start consultation**, which calls `POST /consultation/start`. The appointment becomes `in_progress`. Now `/join` answers both of them with the servers to use:

```json
{
  "status": "in_progress",
  "waiting": false,
  "ice_servers": [{ "urls": "stun:stun.l.google.com:19302" }]
}
```

`/join` only works for that appointment's patient and doctor, from 10 minutes before the start until 15 minutes after the end (`OUTSIDE_JOIN_WINDOW`). It refuses finished calls (`CALL_CLOSED`), and tells the doctor to start first (`NOT_STARTED`).

**4. Each browser connects**

Once `waiting` is `false`, each browser:

1. asks for the camera and microphone (`getUserMedia`);
2. opens `ws://<site>/api/v1/appointments/{id}/consultation/signal`;
3. sends its login token as the first message, within 10 seconds:

```json
{ "type": "auth", "token": "<access token>" }
```

The server checks the token and the appointment. If something is wrong it closes the socket with a code:

| Code | Meaning | What the page shows |
|---|---|---|
| 4401 | Not logged in, or the token is wrong or missing | "Log in again to join the call." with **Rejoin** |
| 4404 | Not this appointment's patient or doctor | "We could not find that appointment." |
| 4409 | The consultation isn't in progress (not started, ended, or more than 15 minutes past the end) | "The call has ended." |
| 4000 | The same person opened the call in another tab; the older tab is closed | "You joined the call in another tab." |

If the check passes, the server puts the socket in that appointment's room (one doctor and one patient) and replies:

```json
{ "type": "ready", "peer": false }
```

`peer` says whether the other person is already in the room.

**5. Setting up the connection (signalling)**

Whoever was in the room first makes the offer. The server only forwards messages; it never reads the video settings inside them.

```mermaid
sequenceDiagram
    participant D as Doctor's browser
    participant S as Signal server (FastAPI)
    participant P as Patient's browser

    D->>S: auth (doctor token)
    S-->>D: ready, peer: false
    Note over D: Waiting for the patient
    P->>S: auth (patient token)
    S-->>P: ready, peer: true
    S-->>D: peer-joined
    D->>S: offer (SDP)
    S->>P: offer
    P->>S: answer (SDP)
    S->>D: answer
    D->>S: ice (candidate)
    S->>P: ice
    P->>S: ice (candidate)
    S->>D: ice
    D->>P: video and audio, browser to browser
    P->>D: video and audio, browser to browser
```

- **SDP** (in `offer` and `answer`) describes the media: which camera and microphone formats each side can use.
- **ICE candidates** (in `ice`) are possible network addresses for reaching each browser. The browsers try them until one works.
- Each browser handles the messages one at a time, in the order they arrive, so a candidate is never applied before its offer.

**6. During the call**

- The other person shows large, your own camera small in the corner.
- **Mute microphone** and **Turn camera off** switch your own tracks off; nothing goes to the server.
- The doctor writes the notes and prescription next to the video. Saving calls `PUT /consultation/report` over normal HTTPS.
- The doctor can open the reports the patient shared (`GET /reports/shared-with-me`, `GET /reports/{id}/file`).

**7. Someone leaves or the connection drops**

- If the patient presses **Leave call** or closes the tab, their socket closes. The doctor gets `peer-left` and sees "Waiting for …" again. When the patient comes back, the server sends `peer-joined` and step 5 runs again.
- If the connection fails, the page shows the reason and a **Rejoin** button, which repeats steps 4 and 5.

**8. Ending the call**

```mermaid
sequenceDiagram
    participant D as Doctor's browser
    participant S as Backend
    participant P as Patient's browser

    D->>S: WebSocket: hangup
    S->>P: hangup
    Note over P: The call has ended
    D->>S: POST /consultation/end
    S-->>D: appointment is now completed
    P->>S: GET /appointments/{id}
    S-->>P: status: completed
    Note over P: Shows the notes and Print prescription
```

The doctor presses **End consultation**. The doctor's browser sends `hangup`, closes its camera and socket, and calls `POST /consultation/end`. The patient's browser gets `hangup`, stops its camera, reloads the appointment and shows the notes, the medicines and **Print prescription**.

### Messages

| Message | Sent by | Passed on to | Meaning |
|---|---|---|---|
| `auth` | browser | (checked, not passed on) | First message, carries the login token |
| `ready` | server | the one who joined | You're in; `peer` says if the other person is there |
| `peer-joined` | server | the one already waiting | The other person arrived; send an offer |
| `peer-left` | server | the one still there | The other person left; wait again |
| `offer` | first in the room | the other person | Video settings (SDP) to start the connection |
| `answer` | second in the room | the other person | Reply to the offer (SDP) |
| `ice` | both | the other person | A possible network address (ICE candidate) |
| `hangup` | doctor | the patient | The call is over |

Any other message type is ignored.

### What the call screen shows

| State | Shown |
|---|---|
| `starting` | "Starting your camera…" |
| `waiting` | "Waiting for … to join the call…" |
| `connecting` | "Connecting to …" |
| `connected` | The other person's video |
| `ended` | "The call has ended." |
| `failed` | The reason, and a **Rejoin** button |

### Files

| File | Job |
|---|---|
| `backend/app/api/v1/consultations.py` | `/start`, `/join`, `/end`, the notes routes, and the `/signal` WebSocket |
| `backend/app/services/calls.py` | Who may join, the rooms in memory, passing messages on, the STUN/TURN list |
| `frontend/src/features/consultation/ConsultationPage.tsx` | The call page: header, video area, notes panel, start and end buttons |
| `frontend/src/features/consultation/useCall.ts` | Calls `/join`, every 5 seconds while the patient waits |
| `frontend/src/features/consultation/usePeerCall.ts` | Camera and microphone, the WebSocket, and the WebRTC connection |
| `frontend/src/features/consultation/VideoRoom.tsx` | The video tiles, mute and camera buttons, waiting screens |
| `frontend/src/features/consultation/NotesPanel.tsx` | The doctor's notes form and shared reports; the patient's notes after the call |
| `frontend/vite.config.ts` | `ws: true` so the dev server passes WebSockets to the backend |

### Things to know

- Browsers only allow the camera on `localhost` or `https://`. To test with a second device, serve the site over HTTPS.
- `STUN_URLS` in `.env` sets the STUN servers (Google's free one by default). On some mobile, office or hospital networks the browsers can't connect directly. For those, add a TURN relay server with `TURN_URL`, `TURN_USERNAME` and `TURN_PASSWORD` (for example a coturn server you run). With TURN, the video passes through that relay instead of going directly.
- Who is in which call is kept in the server's memory, so run the backend as one process (the normal `uvicorn` command). Restarting the backend drops live calls; both sides can press **Rejoin**.
- Calls are not recorded, and the video is never stored.

## How the AI works

AarogyaHub uses Google Gemini in three places. A doctor accepts or rejects every AI prescription and scan report; patients never see AI output a doctor hasn't accepted.

```mermaid
flowchart LR
    P[Patient chat] -- "POST /ai/chat (message only)" --> API[FastAPI]
    D1[Doctor notes form] -- "POST /consultation/ai/prescription" --> API
    D2[Doctor scan panel] -- "POST /reports/{id}/dicom/ai" --> API
    API -- "prompt + JSON schema" --> G[Gemini]
    G -- "JSON answer" --> API
    API --> DB[(ai_suggestions: pending)]
    DB -- "doctor Accept / Reject" --> R[accepted or rejected]
    R -- "accepted scan findings only" --> PV[Patient's scan details]
```

**1. Home page chatbot**
1. The patient types how they feel. The browser sends the message to `POST /ai/chat`.
2. Emergency words (chest pain, can't breathe, stroke…) are caught first. The answer is "call 112", and Gemini isn't called.
3. Otherwise Gemini returns a short reply, whether it is urgent, and one speciality from the site's list.
4. The backend adds up to 3 real verified doctors of that speciality, soonest free slot first. The chat shows them with a **Book** button.
5. If there is no key or Gemini fails, the chat uses the simple keyword rules instead and still shows doctors.

**2. Prescription draft**
1. In the notes form, once there is a diagnosis, the doctor presses **Suggest prescription with AI**.
2. The backend sends the symptoms, the diagnosis, and the patient's age, gender and allergies (no name). Gemini drafts medicines, advice, a follow-up and warnings. Medicines that fail the normal checks are dropped.
3. The draft is saved as `pending` and shown in an **AI draft** card.
4. **Accept** fills the medicine rows, advice and follow-up date. The doctor can still edit them, and nothing reaches the patient until **Save report**. **Reject** discards it.

**3. Scan analysis**
1. On a DICOM scan a patient shared, the doctor opens **Scan details** and presses **Analyse with AI**.
2. The backend turns the middle image of the first series into a PNG. Only the pixels are sent, never the DICOM tags (which can hold the patient's name), together with the modality, body part and study name.
3. Gemini returns findings, an impression, a confidence level and limitations. They are saved as `pending`.
4. The doctor accepts or rejects them. The patient's **Scan details** shows only accepted findings, labelled "reviewed by Dr. …".

**What is sent to Gemini:** the chat message; or the symptoms, diagnosis, age, gender and allergies; or one scan image with its modality and body part. Names, emails, phone numbers, DICOM tags and the original files are never sent.

**Errors:**

| Code | Meaning |
|---|---|
| `AI_NOT_CONFIGURED` (503) | `GEMINI_API_KEY` is not set |
| `AI_ERROR` (502) | Gemini couldn't be reached or gave an answer we couldn't read |
| `SCAN_NOT_READABLE` (422) | The scan's pixels can't be read (for example some compressed formats) |
| `ALREADY_REVIEWED` (409) | The suggestion was already accepted or rejected |

**Turning it on:** get a key from Google AI Studio, add `GEMINI_API_KEY=...` to `backend/.env` (and `GEMINI_MODEL` if you want a different model), then restart the backend. On Google's free tier, prompts may be used to improve Google's products, so use a paid key (or Vertex AI) before real patient data goes through it.

## How the AI fracture check works

Patients (and doctors they share a scan with) can ask AI whether an X-ray may show a broken bone. It is a first look to help the doctor, not a diagnosis.

1. In **Scan details**, the user ticks the consent box and presses **Check for fractures**.
2. The backend picks up to 4 key images, refuses scans with names printed on the image, and sends only the pixels, resized to 768 px, to Gemini 2.5 Flash.
3. A small agent reads the images. If it is unsure, it zooms into up to 2 areas and looks again. It never makes more than 2 calls.
4. Guardrails clean the answer, and fixed safety rules turn unsafe "no fracture" answers into "unclear".
5. The patient sees a plain-language result from fixed templates, a **Not verified by a doctor** warning, what to do next, when to go to an emergency department, and a link to find a bone doctor.
6. A doctor the scan is shared with sees the full answer (radiology note, limits, safety flags and every step), and can **Agree** or **Disagree** with a note. The patient then sees "Dr. … agrees/disagrees" and the note.

The same images are answered from the cache. Patients can run 3 checks a day.

How the agent, harness, guardrails and free-tier limits work: [`app/agents/README.md`](app/agents/README.md). How it is measured: [`evals/README.md`](evals/README.md).

**Errors:**

| Code | Meaning |
|---|---|
| `CONSENT_REQUIRED` (400) | The consent box wasn't ticked |
| `TEXT_IN_IMAGE` (422) | The scan has personal details printed on the image, so it isn't sent |
| `SCAN_NOT_READABLE` (422) | The scan's pixels can't be read |
| `CHECK_LIMIT` (429) | The patient used their checks for today |
| `AI_BUSY` (429) | Too many AI calls this minute. `Retry-After` says how long to wait |
| `AI_DAILY_LIMIT` (429) | The server used its AI calls for today |
| `AI_DISABLED` (503) | `AI_SCAN_ENABLED` is `false` |

**Settings** (in `.env`):

| Setting | Default | Meaning |
|---|---|---|
| `AI_SCAN_ENABLED` | `true` | Turn the fracture check on or off |
| `AI_REQUESTS_PER_MINUTE` | 8 | Gemini calls a minute, for every AI feature together |
| `AI_REQUESTS_PER_DAY` | 200 | Gemini calls in any 24 hours |
| `AI_PATIENT_CHECKS_PER_DAY` | 3 | Fracture checks one patient can run in 24 hours |
| `AI_THINKING_BUDGET` | 1024 | Most thinking tokens per call |

### AI evals

- **Offline:** 15 golden cases plus safety checks run with the tests (`pytest tests/evals`). They need no key.
- **Live:** `python -m evals.fracture_eval --data <dataset split> --limit 20` scores the agent on labelled X-rays against release gates (referral sensitivity ≥ 0.90, specificity ≥ 0.50, no guardrail leaks, error rate ≤ 0.05, at most 1.6 calls per check).

Details and the latest results are in [`evals/README.md`](evals/README.md).

## How the admin portal works

- **Overview** (`/admin`): patients, verified doctors, today's appointments and open orders; a list of what is waiting (doctors and pharmacies to approve, unconfirmed orders, unreviewed AI checks) with links; bookings per day for 14 days; delivered order value; Gemini calls against the daily limit; the latest admin activity.
- **AI monitoring** (`/admin/ai`): see the next section.
- **Knowledge base** (`/admin/kb`): admins write help articles and publish them. When someone uses the home page chatbot, the backend picks up to 3 published articles that share the most words with the question (titles count more) and gives them to Gemini as reference text, marked as not being instructions. The chat shows which articles it used. Drafts are never used. This needs no extra AI calls and no embeddings, so it stays inside the free tier.
- **Audit log** (`/admin/audit`): every admin action is recorded in `audit_events`: approving or rejecting doctors and pharmacies, adding pharmacies, blocking and unblocking patients, adding and editing medicines, knowledge base changes, opening an AI check, exporting the log, and admin sign-ins (including wrong passwords). Entries keep the admin's name even if the account is later removed. There is no route to edit or delete them. The CSV export puts a `'` before any cell starting with `=`, `+`, `-` or `@` so spreadsheets don't run it as a formula.

### AI monitoring

The **AI monitoring** page shows the fracture check for the last 7 or 30 days:

- **Free tier:** Gemini calls in the last minute and 24 hours against the limits, with a warning at 80%.
- **Answers:** checks by verdict, run by patients or doctors, how often doctors agreed, how many still wait for a doctor and how many have waited over 48 hours.
- **Safety checks applied:** which guardrails and safety rules changed answers, and how often.
- **Cost and speed:** calls, rate limits and failures, calls per check, zoom rate, tokens and time per check.
- **Eval runs:** the latest live evals and whether each release gate passed. The eval runner writes `evals/results/<name>.json` for this.
- **All fracture checks:** a searchable list. Opening one shows the full AI answer and its steps, and is written to the audit log because it contains health data.

### AI evals

The admin numbers are production monitoring; they complement the evals in [`evals/README.md`](evals/README.md). Watch these together:

| Signal | Where | What to do |
|---|---|---|
| A release gate fails | Eval runs | Don't ship the prompt or model change |
| Doctor agreement drops | Answers | Read the disagreed checks; add the pattern as a golden case in `evals/cases/agent_cases.json` |
| A safety flag rises | Safety checks applied | Check whether the model's wording changed; the guardrail is doing its job but the prompt may need work |
| Calls per check or tokens rise | Cost and speed | Check the zoom rate; the free tier allows about 200 calls a day |

## How messages work

Patients and doctors can chat from **Messages** in their portals.

- **Who can chat:** a patient and a doctor can message each other once they have at least one appointment together (any status). Either side can write first. The server checks this on every request, so nobody else can read or send in that conversation (`NOT_FOUND`).
- **Patient:** sees every doctor they have booked, with the doctor's name, speciality, last message and unread count. **Message** on each appointment opens that chat (`/patient/messages?with=<doctor id>`).
- **Doctor:** has two tabs:
  - **Chats:** patients with messages, newest first, with unread counts.
  - **Attended:** every patient who had a completed appointment, with the last visit date. The doctor can start a chat from there.
- **Read and unread:** opening a chat marks the other person's messages as read; your own read messages show **Seen**.
- **Updates:** the open chat and the list check for new messages every 5 seconds while the page is open.
- Messages are 1 to 2000 characters. A chat shows the latest 200.

## How the pharmacy locator works

The home page has a **Pharmacy locator** section (navbar link **Pharmacies**). It shows **live** pharmacies from Google Maps plus AarogyaHub partner pharmacies, as cards next to a Google map.

```mermaid
flowchart LR
    B[Browser: Use my location or search an area] -- "GET /pharmacies/nearby or /pharmacies?q=" --> API[FastAPI]
    API -- "searchNearby / searchText (live, every time)" --> G[Google Places API]
    API -- "verified partners in the area" --> DB[(pharmacies)]
    G --> M[Merge: a Google result within 60 m of a partner is the same shop]
    DB --> M
    M -- "nearest first, open now, rating" --> B
```

1. The visitor presses **Use my location** (rounded to about 100 m before it is sent) and picks 3, 5 or 10 km, or types an area, city or pincode.
2. The backend asks Google Places (New) for pharmacies:
   - near a point: `places:searchNearby` with type `pharmacy`, ranked by distance, up to 20;
   - by text: `places:searchText` with "pharmacy in *your text*".
3. It adds the **verified partner pharmacies** from our database in the same area or matching the text.
4. If a Google result is within 60 m of a partner, it is the same shop: the partner card keeps its details and gets the Google rating and Maps link.
5. Each card shows open now (live from Google, or the partner's own hours), today's hours, the Google rating, **Call**, **Google Maps**, and for partners **Order medicines** and the delivery fee.
6. Google results are never saved (Google's terms allow keeping only the place ID), so every search is live.
7. If Google can't be reached or `GOOGLE_MAPS_API_KEY` is empty, the answer has `live: false`: only partner pharmacies are shown, with a note.

**Turning it on:**
1. In Google Cloud, create a project, turn on billing, and enable **Places API (New)** and **Maps JavaScript API**.
2. Make two keys:
   - a **server key** restricted to Places API (New): put it in `backend/.env` as `GOOGLE_MAPS_API_KEY`;
   - a **browser key** restricted to your site (for example `http://localhost:5173/*`) and to Maps JavaScript API: put it in `frontend/.env.local` as `VITE_GOOGLE_MAPS_API_KEY`.
3. Optionally create a Map ID in Google Cloud and set `VITE_GOOGLE_MAPS_MAP_ID` (the default `DEMO_MAP_ID` works for testing).
4. Restart the backend and the frontend.

## How partner pharmacies work

Pharmacies sign up on `/register` with the **I'm a pharmacy** card, the same way doctors do:

1. The owner gives their account details (with the password checker) and the shop details: name, drug licence number, GSTIN (optional), address, city, pincode, map position (**Use my location** inside the shop), hours, delivery fee and minimum order.
2. `POST /auth/register/pharmacy` creates a `pharmacy` user and a `pharmacies` row with status `pending`. A licence number can only be used once (`LICENCE_TAKEN`).
3. An admin opens **Pharmacies** in the admin console, checks the licence and the location, and approves it or rejects it with a reason.
4. Until it is approved, the pharmacy portal shows a review screen, and the pharmacy is hidden from the locator and the shop (`PHARMACY_NOT_VERIFIED`).
5. Once approved, the pharmacy portal (`/pharmacy`) has **Home** (new orders, orders being prepared, low stock), **Orders**, **Stock** and **Profile** (phone, hours, delivery fee, minimum order).

Admins can also add a partner pharmacy themselves: **Add pharmacy** on the admin Pharmacies page (`POST /admin/pharmacies`) uses the same form, approves the pharmacy straight away, and puts it on the map. The admin then shares the email and password with the owner.

## How ordering medicines works

```mermaid
flowchart LR
    A[Admin or pharmacy: catalogue] --> MED[(medicines)]
    P[Pharmacy: Stock page] -- "price ≤ MRP, quantity" --> ST[(pharmacy_stock)]
    U[Patient: /medicines] -- "search, pick a pharmacy, add to cart" --> C[Cart in the browser]
    C -- "POST /orders" --> O[(orders + order_items)]
    O -- "stock goes down" --> ST
    O --> PH[Pharmacy: confirm, pack, dispatch, deliver]
```

1. **Catalogue.** Admins add medicines under **Medicines**: name, salt and strength, form, pack, maker, MRP, and whether it needs a prescription. Pharmacies can add a missing medicine from their Stock page. `scripts.seed_medicines` adds a small starter list. Check each MRP before selling.
2. **Stock.** Each pharmacy sets its own price (never above the MRP, `PRICE_ABOVE_MRP`) and how many it has.
3. **Shop.** `/medicines` lists medicines with the lowest price and how many pharmacies have them. A medicine's page lists the verified pharmacies that have it in stock, with price, distance (**Nearest first**), open now and delivery fee.
4. **Cart.** The cart is kept in the browser. One order comes from one pharmacy, so adding from another pharmacy asks to empty the cart first. The pharmacy's minimum order must be reached before checkout.
5. **Checkout** (`/patient/checkout`, patients only; guests log in first): delivery address, a prescription if any item needs one, then payment.
6. **Placing the order** (`POST /orders`), in one database transaction:
   - each item's stock is locked and checked (`OUT_OF_STOCK` if there isn't enough), then reduced;
   - the prices are copied into `order_items`, so later price changes don't change the order;
   - the minimum order is checked (`BELOW_MIN_ORDER`), and the delivery fee is added;
   - prescription medicines need either a completed AarogyaHub consultation that has a report, or a prescription the patient uploaded to their reports (`PRESCRIPTION_REQUIRED`).
7. **Statuses:**

   | From | Action | To | Who |
   |---|---|---|---|
   | placed | confirm | confirmed | pharmacy (online orders must be paid first, `NOT_PAID`) |
   | placed | reject (with a reason) | rejected | pharmacy |
   | confirmed | pack | packed | pharmacy |
   | packed | dispatch | out for delivery | pharmacy |
   | out for delivery | deliver | delivered | pharmacy |
   | placed or confirmed | cancel | cancelled | patient |

   Cancelling or rejecting puts the stock back. Any other move gives `WRONG_STATUS` or `CANNOT_CANCEL`.
8. **Prescriptions.** The pharmacy sees the prescription on the order: the doctor's name, date and medicines for a consultation, or **Open prescription** for an uploaded file (`GET /pharmacy/me/orders/{id}/prescription`).

**Payments:**

- **Cash on delivery:** the order is marked paid when the pharmacy marks it delivered.
- **Pay online (Razorpay):**
  1. The order is placed as `pending` payment.
  2. `POST /orders/{id}/payment` creates a Razorpay order for the total (in paise) and returns the public key.
  3. The browser opens Razorpay Checkout. When the patient pays, Razorpay returns the order ID, payment ID and signature.
  4. `POST /orders/{id}/payment/verify` checks the signature (HMAC-SHA256 of `order_id|payment_id` with the key secret) before marking the order paid (`PAYMENT_NOT_VERIFIED` if it doesn't match).
  5. If a paid order is cancelled or rejected, its payment shows **refund due**: refund it from the Razorpay dashboard.
- Online payment only appears when `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` are set in `backend/.env`. Use your **test** keys from the Razorpay dashboard while developing; Razorpay's test cards and UPI IDs don't move real money.

## How scans work

1. A patient uploads a `.dcm` file, or a `.zip` of `.dcm` files, as a report.
2. The backend reads the DICOM headers with pydicom (not the pixels) and saves one row in `dicom_studies`, one per series in `dicom_series`, and one per image in `dicom_instances`. Files in the zip that aren't DICOM are skipped.
3. A file with no DICOM images gets `INVALID_DICOM`, and a zip with images from more than one study gets `MULTIPLE_STUDIES`. Nothing is saved in either case.
4. The zip isn't unpacked. Downloading an image reads it straight from the stored zip.
5. Deleting the report deletes its scan rows too.

## Uploaded files

Files are saved under `backend/uploads/` (set `UPLOAD_DIR` in `.env` to change it), up to `MAX_UPLOAD_MB` (20 MB). The folder isn't in git. Only the owner, a doctor a report is shared with, or an admin reviewing a doctor can open a file.

## How login works

1. **Register:** `/register` lets you pick patient, doctor or pharmacy. The password needs at least 8 characters and 3 of these 4: a lowercase letter, an uppercase letter, a number, a symbol. The page shows a strength meter (Too short, Weak, Good, Strong) and a checklist while you type, and only Good or Strong can be sent. The backend checks the same rule, so it can't be skipped (`VALIDATION_ERROR`). The password is hashed with argon2 and saved in `users.password_hash`. The plain password is never stored.
2. **Log in:** the backend checks the password and sends back two tokens:
   - an **access token** (lasts 15 minutes). The frontend keeps it in memory and sends it as `Authorization: Bearer <token>`.
   - a **refresh token** (lasts 7 days) in an HttpOnly cookie, which page scripts can't read.
3. **Page reload:** the frontend calls `/auth/refresh`. The browser sends the cookie, and the backend returns a new access token.
4. **Protected routes:** `get_current_user` reads the access token. `require_admin` and `require_doctor` allow only that role.
5. **Log out:** the cookie is cleared.
6. **Blocked users** can't log in or refresh.
7. **Two-step sign-in:** when it's on, the password alone doesn't log you in. See below.

## How email codes and two-step sign-in work

**Email codes (doctor sign-up)**

1. `POST /auth/email-code` makes a random 6-digit code and emails it. Only a hash of it is saved. A new code can be asked for once a minute (`CODE_RECENTLY_SENT`), and asking again cancels the old one.
2. A code lasts 10 minutes (`CODE_EXPIRED`) and allows 5 wrong tries (`TOO_MANY_ATTEMPTS`). The right code returns a signed `email_token` that proves the address for 30 minutes.
3. Email goes out through the SMTP server in `.env` (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_FROM`). With `SMTP_HOST` empty, nothing is sent and the email is printed in the backend console instead, which is handy while developing.

**Two-step sign-in (authenticator app)**

1. Setup makes a secret key and shows it as a QR code. Google Authenticator, Microsoft Authenticator or Authy turn it into a new 6-digit code every 30 seconds. Setup only finishes once the app's first code is right, so a bad scan can't lock anyone out.
2. The key is stored encrypted (Fernet, with a key made from `JWT_SECRET`). Changing `JWT_SECRET` makes saved keys unreadable, so users would have to set up their app again.
3. At login, a code from the current, previous or next 30 seconds is accepted, to allow for a phone clock that's a little off. A code can't be used twice.
4. Setup also gives 8 one-time backup codes (like `a1b2-c3d4`) for when the phone is lost. Only hashes are kept. They can be replaced from the profile page.
5. 5 wrong codes in a row lock two-step sign-in for 15 minutes (`MFA_LOCKED`).
6. Doctors must use it (`MFA_REQUIRED_FOR_DOCTORS=true`). Doctors who signed up before this see a setup screen the next time they open the doctor portal (`MFA_SETUP_REQUIRED`), and can't turn it off. Patients and pharmacies can turn it on or off from their profile page.

## Files

```
backend/
  app/
    main.py                  app, CORS, error format, routes
    core/
      config.py              settings from .env
      security.py            password hashing, tokens
      deps.py                get_db, get_current_user, role checks, current_doctor, verified_doctor, current_pharmacy, verified_pharmacy
      storage.py             save, send and delete uploaded files
      errors.py              AppError -> { "error": { "code", "message" } }
    db/
      base.py                SQLAlchemy base class
      session.py             MySQL connection
      pagination.py          page through a query
    models/
      user.py                users table
      doctor.py              doctors table
      patient.py             patients table
      document.py            doctor_documents table
      availability.py        doctor_availability table
      appointment.py         appointments table
      consultation.py        consultations, consultation_reports and consultation_medicines tables
      report.py              reports and report_shares tables
      dicom.py               dicom_studies, dicom_series and dicom_instances tables
      scan_ai.py             fracture_checks and ai_calls tables
      admin_tools.py         audit_events and kb_articles tables
      admin.py               admins table
      message.py             messages table
      pharmacy.py            pharmacies table
      shop.py                medicines, pharmacy_stock, orders and order_items tables
    schemas/
      auth.py                register, login, token shapes
      doctor.py              doctor sign-up, profile, review shapes
      patient.py             patient profile shapes
      pharmacy.py            pharmacy sign-up, settings and locator shapes
      shop.py                medicine, stock, order and payment shapes
      document.py, availability.py, appointment.py, consultation.py, report.py, dicom.py
      user.py                user shapes
      common.py              Page, date and blank-field helpers
    api/
      v1/
        router.py            collects every route file
        auth.py              register (patient, doctor and pharmacy), login, refresh, logout
        me.py                GET /users/me
        doctors.py           GET and PUT /doctors/me
        patients.py          GET and PUT /patients/me
        documents.py         doctor documents
        availability.py      doctor weekly hours
        appointments.py      book, list, cancel, no-show
        consultations.py     start, end, consultation report
        reports.py           patient reports and sharing
        messages.py          contacts, read and send messages
        dicom.py             scan study, series and image download
        fracture_checks.py   run, list and review AI fracture checks; AI usage for admins
        pharmacies.py        the live pharmacy locator
        medicines.py         the public medicine shop
        orders.py            a patient's orders and payments
        pharmacy_portal.py   a pharmacy's profile, stock and orders
        admin/
          doctors.py         list, detail, approve or reject
          appointments.py    summary, list, and one appointment with its consultation
          patients.py        list, detail, block or unblock
          pharmacies.py      list, add, approve or reject pharmacies
          medicines.py       the catalogue
          orders.py          every order
          overview.py        the dashboard numbers
          ai.py              AI monitoring: summary, checks, eval runs
          audit.py           the audit log and its CSV export
          kb.py              knowledge base articles
    agents/                  the AI fracture check agent (see app/agents/README.md)
      fracture.py            steps, prompts and schemas
      harness.py             step budget, trace, token and time counts
      guardrails.py          input checks, answer cleaning, safety rules, patient wording
      imaging.py             DICOM and image reading, resizing, zoom crops
      limiter.py             AI calls per minute and per day
    services/
      slots.py               turns weekly hours into free slots (IST)
      appointments.py        shared lookups for doctors and appointments
      reports.py             who can see a report
      dicom.py               reads DICOM headers from a .dcm or .zip, and turns an image into a PNG for AI
      gemini.py              calls the Gemini API: JSON output, thinking budget, retries, token usage
      scan_check.py          the fracture check: quota, image picking, cache, saving, call log
      audit.py               writes audit entries, searches them, makes the CSV
      kb.py                  picks the knowledge base articles for a chat message
      ai.py                  the chat, prescription and scan prompts
      messages.py            who can message whom, the contact list, reading a conversation
      calls.py               who may join a call, and passing WebRTC messages between the two browsers
      places.py              calls Google Places (nearby and text search)
      pharmacies.py          partner and Google results in one shape, distance, open now, merging
      medicines.py           one catalogue entry per name and pack
      orders.py              placing orders, prescriptions, statuses, putting stock back
      payments.py            Razorpay orders and signature checks
  scripts/
    seed_users.py            creates the tables, sample users, and any missing doctor, patient and admin profiles
    create_admin.py          creates your admin account, or resets its password
    create_shop_tables.py    adds the pharmacy role and creates the pharmacy, medicine and order tables
    seed_medicines.py        adds a small starter medicine catalogue
    seed_partners.py         adds 8 demo partner pharmacies with stock (--remove takes them out)
    add_security_columns.py  adds the two-step sign-in columns and the email code and backup code tables
    create_ai_tables.py      creates the fracture_checks and ai_calls tables
    create_admin_tables.py   creates the audit_events and kb_articles tables
  evals/                     AI evals for the fracture check (see evals/README.md)
    cases/agent_cases.json   golden cases
    fracture_eval.py         live eval on a labelled X-ray dataset
  tests/
    conftest.py
    integration/             one test file per area
    evals/                   runs the golden cases and tests the eval runner
  pyproject.toml
  .env.example
```

## Setup

Run these from the `backend` folder.

1. Create the database on your MySQL server:

   ```sql
   CREATE DATABASE aarogyahub CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
   ```

2. Copy `.env.example` to `.env` and fill in:
   - `DATABASE_URL`: your MySQL details
   - `GEMINI_API_KEY`, `GEMINI_MODEL`: optional, for the AI features (see "How the AI works")
   - `AI_SCAN_ENABLED`, `AI_REQUESTS_PER_MINUTE`, `AI_REQUESTS_PER_DAY`, `AI_PATIENT_CHECKS_PER_DAY`, `AI_THINKING_BUDGET`: optional, for the AI fracture check (see "How the AI fracture check works")
   - `GOOGLE_MAPS_API_KEY`: optional, for live pharmacies (see "How the pharmacy locator works")
   - `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`: optional, for online payment (see "How ordering medicines works")
   - `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_FROM`: optional, for sign-up email codes. Left empty, codes are printed in the backend console
   - `MFA_REQUIRED_FOR_DOCTORS`: `true` makes every doctor use an authenticator app
   - `STUN_URLS`, `TURN_URL`, `TURN_USERNAME`, `TURN_PASSWORD`: optional, for video calls (see "How video consultations work")
   - `JWT_SECRET`: a long random string. Make one with:

     ```bash
     python -c "import secrets; print(secrets.token_urlsafe(48))"
     ```

3. Install, then create the tables, the sample users and your admin:

   ```bash
   python -m venv .venv
   .venv/Scripts/python -m pip install -e ".[dev]"
   .venv/Scripts/python -m scripts.seed_users
   .venv/Scripts/python -m scripts.create_admin
   .venv/Scripts/python -m scripts.seed_medicines
   .venv/Scripts/python -m scripts.seed_partners
   ```

   `seed_partners` adds 8 approved demo partner pharmacies in Chandigarh, Mohali, Panchkula and Zirakpur. Their names end in "(Demo)" and their licence numbers start with `DEMO-`. Each one stocks most of the starter medicines, so you can try ordering. Like the sample users, the demo owners have no password. Remove them, with their stock and any orders placed with them, using `.venv/Scripts/python -m scripts.seed_partners --remove`.

   If your database was made before two-step sign-in existed, run `.venv/Scripts/python -m scripts.add_security_columns` once. It adds the new `users` columns and creates the `email_codes` and `backup_codes` tables.

   If your database was made before the audit log and knowledge base existed, run `.venv/Scripts/python -m scripts.create_admin_tables` once.

   If your database was made before the AI fracture check existed, run `.venv/Scripts/python -m scripts.create_ai_tables` once. It creates the `fracture_checks` and `ai_calls` tables.

   If your database was made before pharmacy accounts existed, run `.venv/Scripts/python -m scripts.create_shop_tables` once. It adds `pharmacy` to the user roles and creates the pharmacy, medicine and order tables.

   `create_admin` asks for an email and a password. The sample users have no password, so they can't log in. Register new accounts on the frontend's `/register` page.

## Run

```bash
.venv/Scripts/python -m uvicorn app.main:app --reload --port 8000
```

API docs: http://localhost:8000/docs

Restart the server after you change `.env`.

## Tests

```bash
.venv/Scripts/python -m pytest
```

`tests/evals` holds the offline AI evals; they run as part of this. For the live AI evals, see [`evals/README.md`](evals/README.md).

## Postman

`postman/` at the repo root has a small collection with one request for each basic create, read, update and delete action (37 requests):

| Folder | Requests |
|---|---|
| 1. Auth | register a patient and a doctor, log in as admin, doctor and patient, my account |
| 2. Admin | list and get doctors, approve the doctor, list and get patients, block, unblock |
| 3. Profiles | get and update the patient and doctor profiles |
| 4. Doctor availability | add and list weekly hours |
| 5. Appointments | list doctors, get a doctor with the next free slot, free slots, book, list, get, cancel |
| 6. Reports | upload, list, share, list shared, stop sharing, delete |
| 7. Doctor documents | upload, list, admin lists |
| 8. Clean up | delete the hours, log out |

Each request checks the status code and saves the IDs the next requests need. The first request makes a fresh patient and doctor, so the collection can be run again.

1. In Postman: **Import** → pick both files in `postman/`.
2. Choose the **AarogyaHub local** environment, and set `adminEmail` and `adminPassword` to the admin you created.
3. Set Postman's working directory to the repo root (Settings → General → Working directory), so the uploads find `postman/files/`.
4. With the server running, open the collection → **Run**, folders in order.

Or run it from the command line with the Postman CLI, from the repo root:

```bash
postman collection run postman/AarogyaHub.postman_collection.json -e postman/AarogyaHub-local.postman_environment.json --env-var adminPassword=YOUR_ADMIN_PASSWORD --working-dir .
```
