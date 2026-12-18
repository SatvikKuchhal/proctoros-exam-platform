# ProctorOS — Enterprise Online Examination & AI Proctoring Platform

**ProctorOS** is a full-stack online examination and AI-assisted proctoring platform built for educational institutions and assessment centers. It combines a distraction-free student examination interface, automated 9-point pre-exam hardware verification, multi-layered browser anti-cheat defenses, real-time live proctor monitoring, full system forensics, and human-reviewed AI risk analytics.

---

## Languages & Technology Stack

### Core Languages
- **TypeScript (`TS` / `TSX`):** Used across the entire frontend, Next.js App Router pages, API routes, custom Express/Socket.IO server (`server.ts`), database seeding (`prisma/seed.ts`), and end-to-end integration tests (`tests/e2e-workflow.ts`).
- **SQL / Prisma Schema Language (`PSL`):** Used for database modeling, migrations, and PostgreSQL / SQLite / Cloudflare D1 schemas (`prisma/`).
- **CSS (Tailwind CSS v4):** Used for dark/light theming, responsive layouts, and enterprise SaaS styling (`src/app/globals.css`).
- **Configuration Formats (`TOML`, `YAML`, `JSON`):** Used for Cloudflare Workers (`wrangler.toml`), Docker services (`docker-compose.yml`), and Node/TypeScript tooling (`package.json`, `tsconfig.json`).

### Frameworks & Libraries

| Layer | Technologies Used |
| :--- | :--- |
| **Frontend UI** | Next.js 15 (App Router), React 19, Tailwind CSS v4, Lucide Icons, `next-themes`, Recharts |
| **Real-Time & Streaming** | Socket.IO (`socket.io`, `socket.io-client`), WebRTC signaling, Screen Capture API, Web Audio API |
| **Backend Server** | Node.js, Custom Express 5 + Next.js server (`server.ts`), `express-rate-limit`, `zod` |
| **Database & Caching** | Prisma ORM (`@prisma/client`), SQLite (local dev), PostgreSQL (`prisma/schema.postgresql.prisma`), Cloudflare D1 (`@prisma/adapter-d1`), Redis (`ioredis`) / Cloudflare KV / in-memory TTL store |
| **Authentication & Security** | `bcryptjs` (password hashing), `jose` (HS256 JWT HttpOnly cookies), AES-256-GCM (`crypto`), Role-Based Access Control (RBAC), `AuditLog` |
| **AI & Computer Vision** | `@mediapipe/tasks-vision` (`FaceDetector`, `ObjectDetector`) with canvas luminance obstruction fallback |
| **Imports & Exports** | `papaparse` (CSV), `xlsx` (Excel `.xlsx`/`.xls`), `unpdf` (PDF question import), `jspdf` + `jspdf-autotable` (Forensic & Analytics PDF reports) |
| **Cloud & Deployment** | `@opennextjs/cloudflare`, `wrangler` (Cloudflare Workers, D1, R2, KV), Docker Compose (PostgreSQL 16 + Redis 7) |

---

## System Architecture

```mermaid
flowchart LR
  Student["Student Browser\n(Next.js + MediaPipe + WebAudio + ScreenCapture)"] -->|"HTTPS REST APIs\n(Auth, Answers, Events, Snapshots)"| Server["Node.js Express + Next.js\n(or Cloudflare Workers)"]
  Student <-->|"Socket.IO / HTTP Heartbeat"| Server
  Server -->|"Prisma ORM"| DB[("SQLite / PostgreSQL / D1")]
  Server -->|"Live Session Cache"| Cache[("Redis / Cloudflare KV")]
  Server -->|"Snapshots & Recordings"| Storage[("Local Disk / Cloudflare R2")]
  Admin["Admin & Proctor Console\n(Live Grid, Forensics, Reports)"] <-->|"Socket.IO + REST"| Server
```

---

## Complete System Explanation

### 1. Student Portal & Examination Flow
- **Dashboard (`/student`):** Displays student profile, Student ID, batch, active/upcoming examinations, instructions, duration, and completed scores.
- **9-Point Pre-Examination System Check (`/student/exam/[id]`):**
  Automatically verifies Internet connectivity, Browser compatibility, Device compatibility, Camera availability/permission, Microphone availability/permission, Webcam functionality, Microphone functionality, Screen-sharing availability/permission (`displaySurface: "monitor"`), and Screen-sharing functionality with `PASSED`, `FAILED`, or `PERMISSION_REQUIRED` statuses.
- **Explicit Consent:** Clearly discloses what telemetry and media are collected and requires explicit student consent before initializing `ExamSession`.
- **Distraction-Free Exam Interface:**
  - Supports **5 question types**: `MCQ`, `MULTI_SELECT`, `NUMERICAL`, `DESCRIPTIVE`, and `CODE`, with clean diagram/image rendering for both question prompts (inside Closed Shadow DOM) and answer options.
  - Features a live countdown timer with **auto-submit on expiration**, question navigation palette (Answered, Marked for Review, Unvisited), automatic answer saving, and a live webcam status indicator.

### 2. Multi-Layered Anti-Cheat & AI Proctoring
- **Computer Vision (`src/lib/proctoring-client.ts`):** Uses MediaPipe to detect face presence, prolonged face absence, multiple faces, head pose orientation (looking away), unauthorized objects (`cell phone`, `book`, `laptop`), and camera obstruction.
- **Audio Activity Monitoring:** Uses Web Audio API `AnalyserNode` to detect sustained elevated audio/speech spikes.
- **Tab & Window Lockout + Periodic Screen Captures:**
  - Blocks `Ctrl+T/N/W/Tab`, `Ctrl+Shift+I/J/C/N/T`, `F12`, `PrintScreen`, right-click, and copy/cut/paste.
  - Switching tabs (`visibilitychange`), losing window focus (`blur`), or exiting full-screen triggers a **blocking lockout modal**, logs exact away duration (`TAB_RETURN`), and captures a **full-resolution shared-screen snapshot** (`1920px` max, JPEG `0.92`) immediately and **every 25 seconds** while the student stays away (`PROLONGED_TAB_AWAY`).
  - Automatically submits the exam on the **5th tab/window violation** (`AUTO_SUBMIT_VIOLATION_LIMIT`).
- **Anti-Extension & Anti-AI-Copilot Defenses:**
  - **Closed Shadow DOM (`src/components/protected-prompt.tsx`):** Question prompts render inside `attachShadow({ mode: "closed" })` with `user-select: none` to block DOM text scrapers.
  - **Synthetic Input Blocking (`event.isTrusted`):** Capture-phase listeners block and log `SYNTHETIC_INPUT_DETECTED` (`CRITICAL`) on script-dispatched clicks or keystrokes.
  - **DOM Injection Guard (`MutationObserver`):** Removes unauthorized extension overlays/iframes (`EXTENSION_DOM_INJECTION`).
  - **Bulk Text Injection & Side-Panel Detection:** Flags sudden `> 40`-character insertions (`BULK_TEXT_INJECTION`) and large window-to-viewport deltas (`SIDEPANEL_OR_DEVTOOLS_DETECTED`).

### 3. Full System & Device Forensics
At exam start, ProctorOS collects legitimate browser and connection metadata:
- IP address, approximate region, `User-Agent`, browser name/version/engine, OS, device type
- Screen resolution, viewport dimensions, outer window dimensions, pixel ratio, and **multi-monitor detection** (`screen.isExtended`)
- Hardware: CPU logical cores (`hardwareConcurrency`), RAM (`deviceMemory`), WebGL GPU renderer
- Media device labels (`cameraLabel`, `micLabel` to spot virtual cameras like OBS) and `navigator.webdriver` automation check

### 4. Preliminary AI Risk Engine (`src/lib/risk-engine.ts`)
- Aggregates all proctoring events into a **0–100 preliminary risk score**:
  - **Low Risk:** `0–30`
  - **Medium Risk:** `31–60`
  - **High Risk:** `61–100`
- **Human-in-the-Loop Policy:** AI scores are strictly preliminary indicators with evidence, confidence levels, and recommended actions. Administrators make the final decision (`REVIEWED`, `DISMISSED`, or `ESCALATED`) in **Forensics**.

### 5. Admin & Proctor Portal
- **Overview (`/admin`):** 8 live KPIs, Recharts event-category bar chart, AI risk pie chart, recent exams, and alert feed.
- **Live Monitoring (`/admin/monitoring`):** Real-time grid of active students with Green/Yellow/Red status cards, live webcam previews, mic/screen/network badges, answer progress, risk score, and latest captured shared-screen snapshots.
- **Examination Management (`/admin/exams`):** Create, edit, duplicate, delete, configure proctoring rules, assign batches or all students, attach diagrams/images to both questions and MCQ/Multi-Select options, and bulk-import questions via **CSV, Excel (`.xlsx`/`.xls`), or PDF (`.pdf`)** (supports both a zero-key local parser and optional **Gemini 2.5 Flash** AI extraction for multi-column, math-heavy, or scanned PDFs via `GEMINI_API_KEY`).
- **Student & Batch Management (`/admin/students`):** Add individuals, bulk-import students via CSV, manage batches, and view exam histories.
- **Forensics (`/admin/forensics/[studentExamId]`), Evidence Center (`/admin/evidence`), Reports (`/admin/reports`), & Audit Logs (`/admin/audit`):** Chronological event timelines, media evidence with retention policies, Super Admin audit logs, and **PDF / CSV / Excel** report exports.

---

## Project Structure

```text
├── prisma/
│   ├── schema.prisma              # SQLite schema (local dev)
│   ├── schema.postgresql.prisma   # PostgreSQL schema (production)
│   ├── d1-init.sql                # Cloudflare D1 SQL schema
│   └── seed.ts                    # Roles, batches, users, and sample exams
├── src/
│   ├── app/
│   │   ├── admin/                 # Admin dashboard, exams, students, monitoring, forensics, evidence, reports, audit
│   │   ├── student/               # Student dashboard & proctored exam runner
│   │   ├── login/ & register/     # Authentication pages
│   │   └── api/                   # REST APIs (auth, admin, student, proctoring, recordings)
│   ├── components/                # UI primitives, theme toggle, Closed Shadow DOM ProtectedPrompt
│   └── lib/                       # Auth/JWT/RBAC, Prisma, Redis/KV, Cloudflare bindings, Risk Engine, Proctoring Client
├── tests/
│   └── e2e-workflow.ts            # Automated end-to-end API & RBAC integration test
├── server.ts                      # Custom Express + Socket.IO + Next.js server
├── docker-compose.yml             # PostgreSQL 16 + Redis 7 services
├── open-next.config.ts            # OpenNext Cloudflare adapter config
└── wrangler.toml                  # Cloudflare Workers, D1, R2, and KV config
```

---

## Getting Started

### 1. Local Setup (Zero-Config SQLite)
```powershell
cp .env.example .env
npm install
npx prisma db push
npx tsx prisma/seed.ts
```

- **Development mode:** `npm run dev`
- **Production mode (fast, pre-compiled):**
  ```powershell
  npm run build
  npm run start
  ```
- Open **http://localhost:3000**

### 2. Demo Credentials
| Role | Email | Password |
| :--- | :--- | :--- |
| **Student** | `student@proctoros.edu` | `Student@123` |
| **Super Admin** | `admin@proctoros.edu` | `Admin@123` |
| **Exam Admin** | `examadmin@proctoros.edu` | `Admin@123` |
| **Live Proctor** | `proctor@proctoros.edu` | `Proctor@123` |

### 3. Running End-to-End Tests
With the server running on `http://localhost:3000`:
```powershell
npx tsx tests/e2e-workflow.ts
```

---

## Production Deployment

### Option A: Docker (PostgreSQL + Redis + Node.js Server)
```powershell
docker compose up -d
# Copy prisma/schema.postgresql.prisma to prisma/schema.prisma and set DATABASE_URL & REDIS_URL in .env
npx prisma db push
npx tsx prisma/seed.ts
npm run build
npm run start
```

### Option B: Cloudflare Workers (D1 + R2 + KV)
```powershell
npx wrangler login
npx wrangler d1 create proctoros-db
npx wrangler r2 bucket create proctoros-recordings
npx wrangler kv namespace create SESSION_KV
# Update database_id and kv id in wrangler.toml
npx wrangler d1 execute proctoros-db --remote --file=./prisma/d1-init.sql
npx wrangler secret put JWT_SECRET
npx wrangler secret put ENCRYPTION_KEY
npm run cf:build
npm run cf:deploy
```

---

## Security & Privacy Notice
ProctorOS collects webcam, microphone, screen-sharing, and browser/device telemetry **only** after explicit student consent and through standard browser APIs (`getUserMedia`, `getDisplayMedia`, `Screen`, `Navigator`, `Performance`) and server connection metadata. Automated AI risk scores are preliminary signals and never replace human administrative review.
