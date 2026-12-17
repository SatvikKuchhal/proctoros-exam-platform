# ProctorOS — Online Examination & AI Proctoring Platform

Full-stack online examination and AI-assisted proctoring platform built with **Next.js 15, React 19, TypeScript, Tailwind CSS, Prisma ORM, Express + Socket.IO**, and **Cloudflare Workers / D1 / R2 / KV** support.

## Features

- **Student Portal**: Dashboard, 9-point pre-exam hardware/permission check, explicit privacy consent, distraction-free exam runner (`MCQ`, `MULTI_SELECT`, `NUMERICAL`, `DESCRIPTIVE`, `CODE`), auto-save, mark for review, and countdown auto-submit.
- **AI & Environment Proctoring**: MediaPipe computer vision (face presence, multiple faces, head pose, object detection, camera obstruction), Web Audio activity monitoring, Screen Capture API monitoring, multi-monitor/WebDriver/clipboard/shortcut detection, and preliminary 0–100 AI risk scoring.
- **Admin Portal**: Control center with analytics, exam & question builder (CSV/Excel import), student & batch management, live monitoring grid, full system & device forensics, evidence center, audit logs, and PDF/CSV/Excel reports.
- **Security**: Role-based access control (`SUPER_ADMIN`, `EXAM_ADMIN`, `PROCTOR`, `STUDENT`), `bcryptjs` password hashing, HttpOnly `jose` JWT sessions, AES-256-GCM helpers, and audit logging.

## Local Quickstart

```bash
cp .env.example .env
npm install
npx prisma db push
npx tsx prisma/seed.ts
npm run dev
```

For fast local production mode:
```bash
npm run build
npm run start
```

### Demo Accounts
- **Student**: `student@proctoros.edu` / `Student@123`
- **Super Admin**: `admin@proctoros.edu` / `Admin@123`
- **Proctor**: `proctor@proctoros.edu` / `Proctor@123`

## Cloudflare Workers Deployment

```bash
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
