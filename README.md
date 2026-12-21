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

> **Upgrading from an earlier copy?** The backend now also needs `helmet` and `express-rate-limit`. Run `npm install` inside `backend/` once (this also refreshes `backend/package-lock.json`; commit it). Then read the *Upgrading & migration* section below.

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
JWT_EXPIRE=1d
CLIENT_ORIGIN=http://localhost:3010
NODE_ENV=development
TRUST_PROXY=
```
`JWT_EXPIRE` is how long a login stays valid (default **1 day** if unset; use e.g. `7d` or `12h` to change it). `TRUST_PROXY` is only needed behind a reverse proxy or load balancer (set it to the number of proxy hops, e.g. `1`) so the login rate limiter sees real client IPs; leave it empty otherwise.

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
| **Notes** | Per-case notes, **private by default**; tick "Visible to client" to share one |
| **Client invites** | Lawyers/admins create a single-use, expiring invite link that links a client account to a case |
| **Indian Courts** | Court types, states, CNR numbers |
| **Status & Priority** | Active, Pending, Disposed, Adjourned, Stayed, Withdrawn, Decided · High / Medium / Low |
| **Roles** | Lawyer, Client (read-only) and Admin with enforced permissions |
| **Secure Auth** | JWT login (1-day default), bcrypt hashing, 8+ character passwords, login/register rate limiting, security headers, validation, centralized error handling |

---

## 🔐 Roles & access

| Role   | Sees cases                                   | Create / edit / delete cases, hearings, notes | Users API |
|--------|----------------------------------------------|-----------------------------------------------|-----------|
| lawyer | Cases assigned to them (cases they created)  | Yes (own cases only)                          | No        |
| admin  | All cases                                    | Yes (any case)                                | Yes       |
| client | Only cases **linked to their account by accepting an invite** (shared notes only) | **No — read-only** | No        |

- Public registration only creates `lawyer` or `client` accounts; asking for `admin` returns **403**.
- **Clients are never matched by e-mail.** E-mail addresses are not verified at sign-up, so the *Client Email* on a case is contact information only. A lawyer/admin opens the case → **Details → Client Access → Create invite link** and sends the link to the client privately. The link is single-use and expires after 7 days; only a hash of it is stored; creating a new link cancels the previous one. The client logs in (or registers, with any e-mail) as a `client`, opens the link and clicks **Accept invitation**. **Remove client access** unlinks them again.
- **Notes are private by default.** Clients only ever receive notes marked *Visible to client*, and only their text and date (never who wrote them), in every response that contains notes. Hearing details (outcome, judge, ...) and the case description/documents are visible to a linked client.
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
│   ├── models/             # User, Case, Hearing, CaseInvite (validation + indexes)
│   ├── routes/             # auth, cases, hearings, users, invites
│   ├── validators/         # express-validator rules per resource
│   ├── middleware/         # auth (protect/authorize), security (helmet + rate limits), validate, errorHandler
│   ├── utils/              # access (role scoping), caseView (response shaping), caseList (sort), hearingSync,
│   │                       # inviteToken, pick, token, AppError, asyncHandler, escapeRegex
│   ├── scripts/            # createAdmin.js (also `make-admin`), initEnv.js
│   └── tests/              # `npm test` (see Tests below); helpers/ holds the in-memory model stand-in
└── frontend/
    └── src/
        ├── App.js                  # routes incl. role-guarded /cases/new and /cases/:id/edit
        ├── components/             # Layout.js, CaseForm.js (shared by New/Edit), ClientAccess.js (invite control)
        ├── pages/                  # Login, Register, Dashboard, Cases, CaseDetail,
        │                           # NewCase, EditCase, Calendar, Profile, AcceptInvite
        ├── __tests__/              # component tests (react-scripts test)
        ├── context/AuthContext.js  # auth state + token handling
        └── utils/api.js            # Axios instance (sends the JWT, handles expired sessions)
```

---

## 🔗 API Endpoints

All `/api/cases`, `/api/hearings`, `/api/users` and `/api/auth/me` routes need `Authorization: Bearer <token>`.

| Method | Endpoint | Who | Description |
|---|---|---|---|
| POST | `/api/auth/register` | public | Register a lawyer or client (password 8-72 characters) |
| POST | `/api/auth/login` | public | Login → `{ token, user }` (10 failed attempts / 15 min per IP + e-mail, then **429**) |
| GET / PUT | `/api/auth/me` | any | Current user / update own profile |
| GET | `/api/cases` | any | List visible cases (`status`, `caseType`, `priority`, `search`, `page`, `limit≤100`), soonest next hearing first, cases without one last |
| GET | `/api/cases/stats` | any | Dashboard statistics |
| GET | `/api/cases/calendar` | any | Cases with a next hearing date |
| GET | `/api/cases/:id` | any (visible only) | Case detail + hearings |
| POST | `/api/cases` | lawyer, admin | Create case (assigned to the creator) |
| PUT | `/api/cases/:id` | lawyer, admin | Update case |
| PUT | `/api/cases/:id/archive` | lawyer, admin | Archive case |
| DELETE | `/api/cases/:id` | lawyer, admin | Delete case and its hearings |
| POST | `/api/cases/:id/notes` | lawyer, admin | Add note (`content`, optional `visibleToClient: true`; private by default) |
| POST | `/api/cases/:id/invite` | lawyer, admin | Create the single-use client invite link → `{ invite: { token, path, expiresAt } }` (token shown once) |
| DELETE | `/api/cases/:id/client-link` | lawyer, admin | Remove the linked client's access |
| POST | `/api/invites/accept` | client | Accept an invite `{ token }`: links the case to the logged-in client |
| GET | `/api/hearings/case/:caseId` | any (visible only) | Hearings of a case |
| GET | `/api/hearings/upcoming` | any | Upcoming scheduled hearings |
| POST / PUT / DELETE | `/api/hearings[/:id]` | lawyer, admin | Add / update / delete hearing |
| GET | `/api/users` | admin | List users |
| PUT | `/api/users/:id/role` | admin | Change a role (`lawyer`, `client`, `admin`) |

**Case hearing dates.** The `nextHearingDate` the API returns is worked out like this (`backend/utils/hearingSync.js`), and re-derived from *all* of the case's hearings after every hearing create, update or delete, so nothing goes stale:
1. the earliest hearing that is still **Scheduled**; otherwise
2. the `nextDate` on the most recent finished hearing (e.g. "adjourned to 5 Feb"), if it is today or later; otherwise
3. the **date typed on the case form** (kept separately as `manualNextHearingDate`), if it is today or later; otherwise
4. nothing.

A date typed on the form is therefore never erased by logging a hearing: a scheduled hearing temporarily overrides it, and deleting or completing that hearing brings it back. Past typed dates are not returned. The frontend still reads and writes a plain `nextHearingDate`; the API maps it. The case form is pre-filled with the returned date, so sending that same date back unchanged is treated as "no change" (it does not become a typed date). Clearing the field removes the typed date (a still-scheduled hearing keeps driving the returned date). `lastHearingDate` = the latest Completed / Adjourned / Cancelled hearing.

**Responses:** success → `{ "success": true, ...data }` (e.g. `case`, `cases`, `hearings`, `user`, `token`). Errors → `{ "success": false, "message": "...", "errors": [{ "field", "message" }] }` with an accurate status (400 validation, 401 auth, 403 role, 404, 409 duplicate).

**Editable case fields** (anything else, such as `assignedLawyer` or `isArchived`, is ignored): `caseNumber, cnrNumber, title, description, caseType, status, priority, filingDate, nextHearingDate, lastHearingDate, court{}, petitioner{}, respondent{}, client{}, tags, documents`. Send `""` for `nextHearingDate`/`lastHearingDate` to clear them. `nextHearingDate` is the *typed* date (see above); `clientUser` can only be set through an invite.

---

## 🛠 Tech Stack

**Backend:** Node.js, Express, MongoDB, Mongoose, JWT, bcryptjs, express-validator, helmet, express-rate-limit  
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

1. **Hearing Date Sync Audit (`backend/utils/hearingSync.js`, `backend/tests/hearingSync.test.js`, `backend/tests/manualNextDate.test.js`)**
   - **How Code0 helped:** Audited `computeCaseHearingDates` and `syncCaseHearingDates` against the `Hearing` model and routes, confirming the core recompute rules are sound while flagging three edge-case risks: a potential UTC vs. local midnight off-by-one boundary in `startOfToday()`, inconsistent `new Date()` string/Date parsing in `time()`, and non-deterministic tie-breaking on unsorted `Hearing.find({ case })` queries.
   - **What I independently verified:** Ran `cd backend && npm test` (all unit tests passed) and verified create/update/adjourn/delete hearing flows in the live app.
   - **Final outcome:** Core sync logic validated and subsequently extended to preserve `manualNextHearingDate` across hearing mutations (covered by `manualNextDate.test.js`), with timezone normalization documented as a follow-up improvement.

2. **RBAC & Authorization Audit (`backend/utils/access.js`, `backend/middleware/auth.js`)**
   - **How Code0 helped:** Audited JWT verification (`HS256` pinning, `isActive` checks), `SELF_REGISTER_ROLES`, `caseScope()`, and `PUT /api/users/:id/role`. It flagged three potential issues: dot-notation querying (`'client.email'`) in `caseScope`, a perceived self-promotion risk on `PUT /api/users/:id/role`, and `isArchived: false` hiding archived cases from admins.
   - **What I independently verified:** Verified against Mongoose/MongoDB behavior and route middleware that two of the flags were false positives—dot notation (`'client.email'`) was valid MongoDB nested-field querying, and `PUT /api/users/:id/role` is already gated by `adminOnly` middleware (returning `403` for non-admins). Confirmed the archived-case filter for admins is intentional default behavior.
   - **Final outcome:** Retained the core `protect`, `authorize`, and `adminOnly` defense-in-depth, and subsequently replaced email-based client matching with invite-linked `clientUser` ObjectId scoping (`CaseInvite.js`, audited in Item 4) to eliminate unverified-email access risks.

3. **401 Session-Expiry & Error Handling Review (`frontend/src/utils/api.js`, `frontend/src/pages/Login.js`, `frontend/src/context/AuthContext.js`)**
   - **How Code0 helped:** Reviewed the Axios response interceptor, `AuthContext` boot-time `/auth/me` check, and `Login.js` query-param toast handling. Confirmed the core flow (clearing stale tokens, skipping auth-endpoint 401s, redirecting to `/login?expired=1`, and deduplicating the toast via `toastId`) works reliably, while noting that all 401 responses (such as deactivated accounts) currently share the same expiry redirect and that `window.location.href` performs a full reload instead of SPA routing.
   - **What I independently verified:** Tested an expired JWT in `localStorage` to confirm redirect to `/login?expired=1`, single toast rendering under React 18 StrictMode, and clean URL replacement (`setSearchParams({}, { replace: true })`).
   - **Final outcome:** Kept the pragmatic full-reload redirect to guarantee clean state reset on session expiry, with distinct 401 error-code handling noted as a future enhancement.

4. **Client Invite Flow & Note Privacy Audit (`backend/routes/invites.js`, `backend/utils/access.js`, `backend/utils/caseView.js`)**
   - **How Code0 helped:** Ran a focused security review across `invites.js`, `access.js`, and `caseView.js` (tracing `accept`, `caseScope`, `serializeCase`, and `clientUser` references) to check for authorization bypasses, invite-token replay/reuse weaknesses, and client note leakage. Reported no vulnerabilities across the audited files.
   - **What I independently verified:** Ran `cd backend && npm test` (including `clientAccess.test.js`) to confirm uninvited clients cannot access cases via email, expired or reused invite tokens fail, and notes with `visibleToClient: false` never reach client responses.
   - **Final outcome:** Validated the invite-based `clientUser` scoping and note visibility filtering as secure with no changes required.

5. **Security Middleware & Case List Sorting Audit (`backend/middleware/security.js`, `backend/utils/caseList.js`, `backend/server.js`)**
   - **How Code0 helped:** Reviewed rate-limiting rules, Helmet defaults, and null-last pagination sorting. Confirmed Helmet is applied globally and `caseList.js` uses deterministic `createdAt` and `_id` tie-breakers, while flagging four edge cases: registration rate limiting skips successful requests and keys by email (allowing email-rotation abuse), default in-memory counters do not share state across multiple instances, `TRUST_PROXY=true` trusts the full forwarding chain (`X-Forwarded-For` spoofing risk if exposed directly), and the `9999-12-31` sentinel for null-last sorting has a theoretical upper-bound edge case.
   - **What I independently verified:** Ran `cd backend && npm test` (`securityConfig.test.js`, `auth.test.js`, and `caseList.test.js`) to verify 429 rate-limit enforcement, Helmet headers, and null-last pagination ordering across pages.
   - **Final outcome:** Retained the current implementation for single-instance deployment, documenting an IP-level registration cap, shared Redis rate-limit store, explicit proxy hop count, and boolean null-sort key as production-hardening follow-ups.


## ⚠️ Known Limitations

- **One client per case:** a case links to a single client account. Accepting a newer invite replaces the link.
- **Invite links are bearer links:** anyone holding an unused, unexpired link can accept it. Send it privately; it is single-use and expires after 7 days.
- **Fallback dates are corrected lazily:** an expired fallback date (rules 2-3 above) is hidden in every API response immediately, but the stored value that list sorting, the calendar query and dashboard counts use is refreshed on the next hearing change.
- **Token in browser storage:** the JWT is kept in `localStorage` (unchanged), so a cross-site-scripting bug would expose it.
- **No binary file uploads:** Cases store document metadata/references; direct file upload to object storage (e.g., S3) is not yet implemented.
- **No pagination on per-case hearings:** The case list (`GET /api/cases`) is paginated (`limit ≤ 100`), while a single case's hearing timeline loads all hearings for that case in one request.

---

## 🔧 Troubleshooting

**Server exits immediately?** Read the message: it is almost always a missing `backend/.env` (run `npm run init-env`) or an unreachable `MONGO_URI`.

**MongoDB connection error?** Make sure MongoDB is running (`mongod` / `brew services start mongodb-community`) or use Atlas.

**Upgrading an existing database?** On startup the server replaces the old global-unique `caseNumber` index with the per-lawyer one. See the *Upgrading & migration* section below for what changed for clients, notes, passwords and tokens.

**Port already in use?** Backend uses 5020, frontend 3010. `lsof -ti:5020 | xargs kill`

**Frontend opens on port 3000 / "CORS" or network errors in the browser?** `frontend/.env` is missing. Create it as shown in Step 2 (`PORT=3010`), then restart the frontend.

**Frontend can't reach backend?** `"proxy": "http://localhost:5020"` in `frontend/package.json` handles this in development; start the backend first.

**Getting `429 Too many failed attempts`?** Login and register allow 10 failed attempts per 15 minutes per IP + e-mail. Wait 15 minutes (or restart the server in development, since the counters are in memory).

---

## 🔒 Security

- **Headers:** `helmet` defaults on every response; `x-powered-by` is off.
- **Rate limiting:** `/api/auth/login` and `/api/auth/register` allow 10 *failed* attempts per 15 minutes per IP + e-mail, then answer `429` in the normal error shape. Successful requests are not counted. Counters live in server memory (they reset on restart and are per process).
- **Passwords:** 8-72 characters for new passwords. Accounts created with shorter passwords earlier can still log in.
- **Sessions:** JWT, HS256 pinned, 1 day by default (`JWT_EXPIRE`).
- **Client privacy:** access only through accepted invites; private notes never leave the server for clients.
- **Secrets:** `backend/.env` is git-ignored and is never part of a release ZIP. **If an earlier ZIP that contained `backend/.env` was shared with anyone, treat its `JWT_SECRET` as exposed and rotate it:**
  ```bash
  node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"   # paste into JWT_SECRET in backend/.env
  ```
  Restart the backend. Everyone is signed out and must log in again. Also change any database password that appears in `MONGO_URI`.

---

## ⬆️ Upgrading & migration

1. **Dependencies:** run `npm install` in `backend/` (new: `helmet`, `express-rate-limit`).
2. **Existing clients lose access until invited.** Clients used to be matched to cases by e-mail. That is gone (it let anyone register with someone else's e-mail and read their case). After upgrading, every client account sees **no cases** until a lawyer/admin sends an invite for each case (Case → Details → Client Access). To list the cases that had a client e-mail but no linked client yet (`mongosh`):
   ```js
   db.cases.find({ "client.email": { $exists: true, $ne: "" }, clientUser: { $exists: false } }, { caseNumber: 1, title: 1, "client.email": 1 })
   ```
   The client can sign up or log in with **any** e-mail address and open the link.
3. **Existing notes stay private** (they have no `visibleToClient` flag). There is no per-note toggle yet: add a new note with *Visible to client* ticked, or in `mongosh` set `notes.$[n].visibleToClient: true` with an `arrayFilters` on the note's `_id`.
4. **Typed next-hearing dates:** a case whose `nextHearingDate` was typed on the form and is not explained by any hearing is adopted automatically as its typed date the next time one of its hearings changes. No action needed.
5. **Passwords:** unchanged for existing users; the 8-character minimum applies to new accounts.
6. **Tokens:** an existing `backend/.env` that sets `JWT_EXPIRE=7d` keeps 7 days until you change it; the built-in default is now `1d`. Already-issued tokens stay valid until they expire.

---

## 🧪 Tests

```bash
cd backend  && npm test                                   # all backend test files
cd frontend && CI=true npm test -- --watchAll=false       # component tests
cd frontend && npm run build                              # production build
```
- The backend route tests run the **real Express app, validators, auth middleware, Mongoose schemas and serializers** on a small in-memory stand-in for the model layer (`backend/tests/helpers/fakeDb.js`), so they need no MongoDB. They cannot prove real MongoDB behaviour (indexes, TTL expiry of invites, driver details).
- The rate-limit and security-header tests need the real `helmet` and `express-rate-limit` packages. Until `npm install` has been run in `backend/` they are printed as **skipped**, not passed.
