# ⚖ NyayaTrack — न्याय ट्रैक
### Indian Court Case Tracking System

A full-stack web application for lawyers and legal professionals to manage and track court cases, hearings, clients, and case notes — built for the Indian legal system.

---

## 🚀 Quick Start

### Prerequisites
- **Node.js** v16 or higher → [nodejs.org](https://nodejs.org)
- **MongoDB** (local or Atlas) → [mongodb.com](https://www.mongodb.com/try/download/community)

### Step 1 — Install Dependencies
```bash
# Root dev tools (concurrently)
npm install

# Backend + frontend
npm run install:all
```
Or run `./setup.sh` (macOS/Linux) / `start.bat` (Windows), which also do Step 2 for you.

### Step 2 — Configure Environment
```bash
cd backend
npm run init-env      # creates backend/.env from .env.example with a random JWT_SECRET
```
Then open `backend/.env` and check `MONGO_URI`:
```env
PORT=5020
MONGO_URI=mongodb://localhost:27017/nyayatrack
JWT_SECRET=<generated for you>
JWT_EXPIRE=7d
CLIENT_ORIGIN=http://localhost:3010
NODE_ENV=development
```
`MONGO_URI` and `JWT_SECRET` are **required** — the server exits with a clear message if either is missing or if `JWT_SECRET` is still the placeholder from `.env.example`. `.env` is git-ignored; never commit it.

**Using MongoDB Atlas (cloud, free)?** Set `MONGO_URI=mongodb+srv://user:pass@cluster.mongodb.net/nyayatrack`.

**Frontend port (important):** the backend only accepts requests from `http://localhost:3010` (`CLIENT_ORIGIN`), but React defaults to port 3000. So the frontend needs its own `frontend/.env`:
```env
PORT=3010
BROWSER=none
```
`./setup.sh` (macOS/Linux) and `start.bat` (Windows) create this file for you **only if it does not already exist** — an existing `frontend/.env` is never overwritten. If you installed manually, create it yourself:
```bash
# macOS / Linux (does nothing if the file already exists)
[ -f frontend/.env ] || printf 'PORT=3010\nBROWSER=none\n' > frontend/.env
```
```powershell
# Windows PowerShell (does nothing if the file already exists)
if (-not (Test-Path frontend\.env)) { Set-Content frontend\.env "PORT=3010","BROWSER=none" }
```
`BROWSER=none` stops React opening a tab on its own; open **http://localhost:3010** yourself. Restart `npm start` after changing `frontend/.env`.

### Step 3 — Create an admin (optional)
Admins can **not** sign up through the app. Create or promote one from the command line:
```bash
cd backend
npm run create-admin -- admin@example.com StrongPassword123 "Admin Name"   # create a new admin
npm run create-admin -- existing@example.com                               # promote an existing user
npm run make-admin   -- existing@example.com                               # same command, older name
```
Once you have an admin, they can change other users' roles with `PUT /api/users/:id/role`.

### Step 4 — Start the App
```bash
# Option A — one command from the project root
npm run dev

# Option B — two terminals
cd backend  && npm run dev
cd frontend && npm start
```

### Step 5 — Open in Browser
- Frontend → **http://localhost:3010**
- Backend API → **http://localhost:5020/api/health**

Register an account (Lawyer or Client) and start adding cases.

---

## 🌟 Features

| Feature | Description |
|---|---|
| **Dashboard** | Stats overview, today's & upcoming hearings, case-type chart |
| **Case Management** | Add, view, **edit** (separate Edit screen), search, filter, archive, delete |
| **Hearing Tracker** | Timeline of hearings with outcomes; add / edit / delete; case next/last hearing dates stay in sync |
| **Calendar** | Monthly calendar with hearing markers |
| **Notes** | Per-case notes |
| **Indian Courts** | Court types, states, CNR numbers |
| **Status & Priority** | Active, Pending, Disposed, Adjourned, Stayed, Withdrawn, Decided · High / Medium / Low |
| **Roles** | Lawyer, Client (read-only) and Admin with enforced permissions |
| **Secure Auth** | JWT login, bcrypt hashing, validation, centralized error handling |

---

## 🔐 Roles & access

| Role   | Sees cases                                   | Create / edit / delete cases, hearings, notes | Users API |
|--------|----------------------------------------------|-----------------------------------------------|-----------|
| lawyer | Cases assigned to them (cases they created)  | Yes (own cases only)                          | No        |
| admin  | All cases                                    | Yes (any case)                                | Yes       |
| client | Cases whose **Client Email** equals their login email | **No — read-only**                   | No        |

- Public registration only creates `lawyer` or `client` accounts; asking for `admin` returns **403**.
- The UI hides create/edit/delete controls from clients and redirects `/cases/new` and `/cases/:id/edit` to `/cases`. **The API enforces the same rules**, so hiding buttons is a convenience, not the security boundary.
- A case you can't see returns **404** (same as a missing one), so IDs can't be probed.
- Deactivated users (`isActive: false`) cannot log in and existing tokens stop working.
- Case numbers are unique **per lawyer**, not globally.

---

## 🗂 Project Structure

```
NyayaTrack_Final/
├── package.json            # root scripts (install:all, dev)
├── setup.sh / start.bat    # one-shot setup + launch helpers
├── screenshots/            # UI screenshots (dashboard, cases, case-detail, calendar)
├── backend/
│   ├── server.js           # Express app entry (env checks, CORS, routes, error handler)
│   ├── .env.example        # copy to .env (or run `npm run init-env`)
│   ├── config/constants.js # shared enums, roles
│   ├── models/             # User, Case, Hearing (validation + indexes)
│   ├── routes/             # auth, cases, hearings, users
│   ├── validators/         # express-validator rules per resource
│   ├── middleware/         # auth (protect/authorize), validate, errorHandler
│   ├── utils/              # access (role scoping), pick, token, AppError, asyncHandler, escapeRegex
│   └── scripts/            # createAdmin.js (also `make-admin`), initEnv.js
└── frontend/
    └── src/
        ├── App.js                  # routes incl. role-guarded /cases/new and /cases/:id/edit
        ├── components/             # Layout.js, CaseForm.js (shared by New/Edit)
        ├── pages/                  # Login, Register, Dashboard, Cases, CaseDetail,
        │                           # NewCase, EditCase, Calendar, Profile
        ├── context/AuthContext.js  # auth state + token handling
        └── utils/api.js            # Axios instance (sends the JWT, handles expired sessions)
```

---

## 🔗 API Endpoints

All `/api/cases`, `/api/hearings`, `/api/users` and `/api/auth/me` routes need `Authorization: Bearer <token>`.

| Method | Endpoint | Who | Description |
|---|---|---|---|
| POST | `/api/auth/register` | public | Register a lawyer or client |
| POST | `/api/auth/login` | public | Login → `{ token, user }` |
| GET / PUT | `/api/auth/me` | any | Current user / update own profile |
| GET | `/api/cases` | any | List visible cases (`status`, `caseType`, `priority`, `search`, `page`, `limit≤100`) |
| GET | `/api/cases/stats` | any | Dashboard statistics |
| GET | `/api/cases/calendar` | any | Cases with a next hearing date |
| GET | `/api/cases/:id` | any (visible only) | Case detail + hearings |
| POST | `/api/cases` | lawyer, admin | Create case (assigned to the creator) |
| PUT | `/api/cases/:id` | lawyer, admin | Update case |
| PUT | `/api/cases/:id/archive` | lawyer, admin | Archive case |
| DELETE | `/api/cases/:id` | lawyer, admin | Delete case and its hearings |
| POST | `/api/cases/:id/notes` | lawyer, admin | Add note |
| GET | `/api/hearings/case/:caseId` | any (visible only) | Hearings of a case |
| GET | `/api/hearings/upcoming` | any | Upcoming scheduled hearings |
| POST / PUT / DELETE | `/api/hearings[/:id]` | lawyer, admin | Add / update / delete hearing |
| GET | `/api/users` | admin | List users |
| PUT | `/api/users/:id/role` | admin | Change a role (`lawyer`, `client`, `admin`) |

**Case hearing dates.** `nextHearingDate` and `lastHearingDate` on a case are re-derived from all of its hearings after every hearing create, update or delete (`backend/utils/hearingSync.js`):
- `nextHearingDate` = the earliest hearing still **Scheduled**. A hearing that is completed, cancelled, adjourned, rescheduled or deleted stops being the next hearing.
- If no Scheduled hearing remains, it falls back to the `nextDate` set on the most recent finished hearing (e.g. "adjourned to 5 Feb") **only while that date is today or later**; otherwise it is cleared.
- `lastHearingDate` = the latest Completed / Adjourned / Cancelled hearing.
- Run the logic checks with `cd backend && npm test` (no database needed).

**Responses:** success → `{ "success": true, ...data }` (e.g. `case`, `cases`, `hearings`, `user`, `token`). Errors → `{ "success": false, "message": "...", "errors": [{ "field", "message" }] }` with an accurate status (400 validation, 401 auth, 403 role, 404, 409 duplicate).

**Editable case fields** (anything else, such as `assignedLawyer` or `isArchived`, is ignored): `caseNumber, cnrNumber, title, description, caseType, status, priority, filingDate, nextHearingDate, lastHearingDate, court{}, petitioner{}, respondent{}, client{}, tags, documents`. Send `""` for `nextHearingDate`/`lastHearingDate` to clear them.

---

## 🛠 Tech Stack

**Backend:** Node.js, Express, MongoDB, Mongoose, JWT, bcryptjs, express-validator  
**Frontend:** React 18, React Router v6, Recharts, Axios, React Toastify  
**Fonts:** Cormorant Garamond (headings) + DM Sans (body)

---

## 📸 Screenshots

| Dashboard | Cases List |
|---|---|
| ![Dashboard](./screenshots/dashboard.png) | ![Cases](./screenshots/cases.png) |

| Case Detail & Hearings | Calendar |
|---|---|
| ![Case Detail](./screenshots/case-detail.png) | ![Calendar](./screenshots/calendar.png) |

---

## 🤖 AI Development Experience (Code0)

The **Code0 VS Code extension (`frigga.code0`)** was used during development to audit backend logic, verify security boundaries, and review frontend session handling:

1. **Hearing Date Sync Audit (`backend/utils/hearingSync.js`, `backend/tests/hearingSync.test.js`)**
   - **How Code0 helped:** Audited `computeCaseHearingDates` and `syncCaseHearingDates` against the `Hearing` model and routes, confirming the core recompute rules are sound while flagging three edge-case risks: a potential UTC vs. local midnight off-by-one boundary in `startOfToday()`, inconsistent `new Date()` string/Date parsing in `time()`, and non-deterministic tie-breaking on unsorted `Hearing.find({ case })` queries.
   - **What I independently verified:** Ran `cd backend && npm test` (all 20 unit tests passed) and verified create/update/adjourn/delete hearing flows in the live app.
   - **Final outcome:** Core sync logic validated as-is for the current release, with timezone normalization and deterministic query sorting documented as follow-up improvements.

2. **RBAC & Authorization Audit (`backend/utils/access.js`, `backend/middleware/auth.js`)**
   - **How Code0 helped:** Audited JWT verification (`HS256` pinning, `isActive` checks), `SELF_REGISTER_ROLES`, `caseScope()`, and `PUT /api/users/:id/role`. It flagged three potential issues: dot-notation querying (`'client.email'`) in `caseScope`, a perceived self-promotion risk on `PUT /api/users/:id/role`, and `isArchived: false` hiding archived cases from admins.
   - **What I independently verified:** Verified against Mongoose/MongoDB behavior and route middleware that two of the flags were false positives—dot notation (`'client.email'`) is valid MongoDB nested-field querying (not a bypass), and `PUT /api/users/:id/role` is already gated by `adminOnly` middleware (returning `403` for non-admins). Confirmed the archived-case filter for admins is intentional default behavior.
   - **Final outcome:** Retained the existing RBAC implementation without introducing breaking changes, confirming defense-in-depth across `protect`, `authorize`, `adminOnly`, and `caseScope`.

3. **401 Session-Expiry & Error Handling Review (`frontend/src/utils/api.js`, `frontend/src/pages/Login.js`, `frontend/src/context/AuthContext.js`)**
   - **How Code0 helped:** Reviewed the Axios response interceptor, `AuthContext` boot-time `/auth/me` check, and `Login.js` query-param toast handling. Confirmed the core flow (clearing stale tokens, skipping auth-endpoint 401s, redirecting to `/login?expired=1`, and deduplicating the toast via `toastId`) works reliably, while noting that all 401 responses (such as deactivated accounts) currently share the same expiry redirect and that `window.location.href` performs a full reload instead of SPA routing.
   - **What I independently verified:** Tested an expired JWT in `localStorage` to confirm redirect to `/login?expired=1`, single toast rendering under React 18 StrictMode, and clean URL replacement (`setSearchParams({}, { replace: true })`).
   - **Final outcome:** Kept the pragmatic full-reload redirect to guarantee clean state reset on session expiry, with distinct 401 error-code handling noted as a future enhancement.

---

## ⚠️ Known Limitations

- **Unverified client emails:** Client accounts are matched to cases by email without email verification at sign-up. Production use would require email verification tokens or invite-only onboarding.
- **Manual vs. synced hearing dates:** `nextHearingDate` and `lastHearingDate` can be entered manually on a case, but once hearings are logged, `hearingSync.js` treats the `Hearing` collection as the source of truth and re-derives both dates on every hearing mutation.
- **No binary file uploads:** Cases store document metadata/references; direct file upload to object storage (e.g., S3) is not yet implemented.
- **No pagination on per-case hearings:** The case list (`GET /api/cases`) is paginated (`limit ≤ 100`), while a single case's hearing timeline loads all hearings for that case in one request.

---

## 🔧 Troubleshooting

**Server exits immediately?** Read the message: it is almost always a missing `backend/.env` (run `npm run init-env`) or an unreachable `MONGO_URI`.

**MongoDB connection error?** Make sure MongoDB is running (`mongod` / `brew services start mongodb-community`) or use Atlas.

**Upgrading an existing database?** On startup the server replaces the old global-unique `caseNumber` index with the per-lawyer one. Client matching is by lower-cased email, so client emails saved in mixed case before this version are only matched after the case is next edited.

**Port already in use?** Backend uses 5020, frontend 3010. `lsof -ti:5020 | xargs kill`

**Frontend opens on port 3000 / "CORS" or network errors in the browser?** `frontend/.env` is missing. Create it as shown in Step 2 (`PORT=3010`), then restart the frontend.

**Frontend can't reach backend?** `"proxy": "http://localhost:5020"` in `frontend/package.json` handles this in development; start the backend first.

**Security note:** clients are matched to cases by email and email addresses are **not verified** at sign-up. Don't use client accounts for confidential matters until email verification is added.
