# JalDrishti – Community Water Issue Mapper

A civic-tech web platform where citizens report local water issues (leakage, contamination, shortage, flooding) with interactive map pins, area search, GPS detection, and photos—while municipal staff triage complaints, update resolution timelines, inspect ward maps, and monitor service analytics.

---

## Core Features

### Citizen Portal
- **Authentication & Profile**: Citizen registration, sign in (`HttpOnly` JWT cookies), profile editing, and password updates.
- **Report a Water Issue** (`/report.html`): Interactive Leaflet street map (Esri World Street Map), click-to-pin & draggable pin, **Find on Map** address/landmark search (Nominatim), browser GPS detection, ward auto-centering, and optional Cloudinary image uploads (up to 3 images).
- **Community Water Issues** (`/community.html`): Browse reported water complaints across wards with live search, ward/category/status filters, sticky ward map, and "Locate on map" focus to avoid duplicate reports.
- **Citizen Dashboard & Tracking** (`/dashboard.html`, `/my-reports.html`, `/issue.html`): KPI overview, personal complaint list with pagination, and full status timeline.

### Administration Console
- **Unified Top Navigation** (`/admin/index.html`): Responsive top navbar across all admin views (`Overview`, `Complaints`, `Live Map`, `Analytics`, `User Accounts`, live `API Healthy` badge).
- **Complaint Management** (`/admin/complaints.html`, `/admin/issue.html`): Search, filter, paginate, inspect reporter/image evidence, and transition status (`Pending` → `In Progress` → `Resolved`) with required resolution notes.
- **Live Complaint Map** (`/admin/map.html`): Geo-mapped pins color-coded by status with instant ward/category/date filters and nearby radius search (`GET /api/v1/admin/issues/nearby`).
- **Water Service Analytics** (`/stats.html`): Admin-only Chart.js visualizations (category bars, severity/status doughnuts, 6/12/24-month reported vs. resolved trends), operational insights, and ward performance table.
- **User Account Management** (`/admin/users.html`): Search, filter, and manage citizen/admin roles and active status.

---

## Tech Stack

| Layer | Stack |
| --- | --- |
| **Frontend** | HTML5, CSS3 (Watermelon UI-inspired design tokens), Bootstrap 5.3, Vanilla ES Modules, Chart.js 4, Leaflet 1.9 |
| **Backend** | Node.js (ESM), Express 4, Mongoose 9, Zod 4, JWT (`HttpOnly` cookies), bcrypt, Helmet, express-rate-limit |
| **Database** | MongoDB Atlas (with automatic `mongodb-memory-server` fallback + auto-seeding in `development` if Atlas is unreachable) |
| **Tooling & Tests** | Node.js built-in test runner (`node --test`), ESLint 9, Prettier 3 |

---

## Project Structure

```text
JALDRISHTI/
├─ client/                     # Static frontend served by Express (and Netlify-ready)
│  ├─ admin/                   # Admin workspace pages (index, complaints, issue, map, users, login)
│  ├─ assets/
│  │  ├─ css/                  # Layered stylesheets: tokens, base, layout, components, pages
│  │  └─ img/                  # Custom SVG brand logo, favicon, and auth photography
│  ├─ js/
│  │  ├─ core/                 # API client, config, auth state, route guards
│  │  ├─ pages/                # Page controllers (home, report, community, analytics, admin-*, etc.)
│  │  ├─ services/             # Typed fetch/axios service wrappers
│  │  ├─ ui/                   # Shared navbar, admin topbar, badges, toast notifications
│  │  └─ utils/                # DOM helpers, formatters, form validators, constants
│  ├─ tests/                   # Client unit tests
│  ├─ community.html           # Citizen community issues board & ward map
│  ├─ dashboard.html           # Citizen dashboard
│  ├─ index.html               # Portal landing page
│  ├─ issue.html               # Citizen complaint details & timeline
│  ├─ login.html               # Citizen sign in
│  ├─ my-reports.html          # Citizen submitted complaints
│  ├─ profile.html             # Account profile & password management
│  ├─ register.html            # Citizen registration
│  ├─ report.html              # Issue submission form with map & GPS
│  ├─ stats.html               # Admin water service analytics
│  ├─ style-guide.html         # Design tokens & UI primitives reference
│  └─ 404.html                 # Fallback not-found page
├─ server/
│  ├─ scripts/                 # Idempotent seeders (seed-wards, seed-admin, seed-demo)
│  ├─ src/
│  │  ├─ config/               # Env validation (Zod) and MongoDB/memory-fallback connection
│  │  ├─ controllers/          # Express route handlers
│  │  ├─ middleware/           # Auth, RBAC, CORS, origin, validation, rate limit, error handler
│  │  ├─ models/               # Mongoose schemas (User, Issue, Location, Comment, StatusHistory)
│  │  ├─ routes/               # Versioned /api/v1 routes + /healthz & /readyz
│  │  ├─ services/             # Business logic & analytics aggregations
│  │  ├─ utils/                # Helpers & constants
│  │  ├─ validators/           # Zod request schemas
│  │  ├─ app.js                # Express app & Helmet CSP configuration
│  │  └─ server.js             # Server startup & graceful shutdown
│  ├─ tests/                   # 66 API & integration tests across 11 suites
│  ├─ .env.example             # Environment variable template
│  └─ package.json
├─ .github/workflows/ci.yml    # CI lint, format, and test workflow
├─ DEPLOYMENT.md               # Production hosting & environment guide
├─ DESIGN.md                   # UI/UX token & design specification
├─ PROJECT_PLAN.md             # Architecture & implementation plan
└─ package.json                # Root workspace scripts
```

---

## Quick Start

1. **Install dependencies** from the root folder:
   ```bash
   npm install
   ```

2. **Configure environment** (`server/.env`):
   ```bash
   cp server/.env.example server/.env
   ```
   Fill in `MONGODB_URI`, `JWT_SECRET` (32+ chars), `ADMIN_EMAIL`, and `ADMIN_PASSWORD`.
   > If MongoDB Atlas is unreachable in `development` (e.g., IP not whitelisted), the server automatically falls back to an in-memory MongoDB instance and seeds wards, admin, and demo issues on startup.

3. **Seed database (when connecting to MongoDB Atlas)**:
   ```bash
   npm run seed:wards
   npm run seed:admin
   npm run seed:demo
   ```

4. **Start the application**:
   ```bash
   npm start
   ```
   Open **http://localhost:5000** in your browser.

---

## Demo Accounts (Local / Seeded)

- **Citizen Portal** (`/login.html`):
  - `aarav.citizen@jaldrishti.demo` / `CitizenDemo123`
  - `meera.citizen@jaldrishti.demo` / `CitizenDemo123`
- **Administration Portal** (`/admin/login.html`):
  - `triage.admin@jaldrishti.demo` / `CitizenDemo123`
  - *(Plus the `ADMIN_EMAIL` / `ADMIN_PASSWORD` configured in `server/.env`)*

---

## Scripts & Verification

| Command | Description |
| --- | --- |
| `npm start` | Start production/local server on `http://localhost:5000` |
| `npm run dev` | Start server with `nodemon` auto-reload |
| `npm test` | Run all 66 server API & integration tests |
| `node --test client/tests` | Run client unit tests |
| `npm run lint` | Run ESLint across `server/src`, `server/scripts`, and `client/js` |
| `npm run format:check` | Check Prettier formatting |
