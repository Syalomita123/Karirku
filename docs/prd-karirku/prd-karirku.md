---
title: "KarirKu — Lightweight PRD (UAS MVP)"
template: prd-light
version: 1.0.0
status: final
created: "2026-11-28"
updated: "2026-11-28"
---

# KarirKu — Lightweight PRD (UAS MVP)

## Table of Contents

- [Vision](#vision) — product thesis, target audience, UAS MVP focus
- [Users and journeys](#users-and-journeys) — general job seekers, team roles, `UJ-1`–`UJ-2`
- [Features and requirements](#features-and-requirements) — `FR-1`–`FR-14` across auth, AI HR interview, CV export, job scraper, personalization, tracker
- [Non-goals](#non-goals) — deferred Phase 2+ items and explicit UAS scope cuts
- [Technical approach](#technical-approach) — React/Vite + Express 5/Prisma/PostgreSQL stack, schema delta, AI & scraper contracts
- [Success](#success) — UAS MVP validation criterion
- [Open questions](#open-questions) — `OQ-1`–`OQ-3` with team owners

## Vision

Most general job seekers undersell themselves on blank CV forms because they list generic duties instead of concrete problems they have solved. **KarirKu** (*Asisten Persiapan Kerja*) replaces blank-form CV creation with an **AI HR Interviewer** that probes real past scenarios, mistakes, and lessons learned — then synthesizes the candidate's hidden potential into a structured, exportable CV. From there, KarirKu discovers relevant job openings via web scraping, personalizes the CV for each target company, and tracks every application in one dashboard. Built by a 4-person student team for Semester 3 Web Programming **UAS**, this MVP validates the full job-preparation loop without the complexity of autonomous job submission.

## Users and journeys

**Target users:** General Indonesian job seekers across backgrounds who struggle to translate real experience into strong CVs and manage applications. **Non-users:** Corporate recruiters/HR teams and employers posting jobs.

**Team acting on this PRD:** (1) Frontend Developer & UI/UX, (2) Backend Developer & DBA (existing scaffold author), (3) AI Integration & Prompt Engineer, (4) Web Scraper & Data Engineer.

- **UJ-1 (AI HR Interview → CV & Export):** After registering, Dimas (a general job seeker) enters a text-chat interview where the AI HR Interviewer asks structured behavioral questions about real situations he handled, how he evaluated mistakes, and what he learned; once all framework questions are answered clearly, KarirKu reveals a **Potential Synthesis** (including latent skills Dimas did not realize he had), generates his structured CV, and lets him edit and export it as a PDF.
- **UJ-2 (Job Discovery → Personalize → Track):** With his CV ready, Dimas browses scraped jobs filtered by `posisi` and `lokasi` (with WFH/WFA listings included regardless of `lokasi`), selects a target role, generates a company-tailored CV version to preview, optionally save, or export as PDF, and logs the application in his **Job Application Tracker** to monitor status from `WISHLIST` through `INTERVIEW` and `OFFER`.

## Features and requirements

### 1. Authentication (Owner: Backend + Frontend)
- **FR-1:** A job seeker can register with `nama`, `email`, and `password` (min. 8 chars), log in to receive a JWT, and verify their session via `GET /api/auth/me` — *Checkable:* invalid credentials return 401 without leaking email existence; auth endpoints enforce rate limiting (implemented in `authController.js`).

### 2. AI HR Interviewer & Potential Synthesis (Owner: AI + Backend + Frontend)
- **FR-2:** A newly authenticated job seeker can start a text-chat **AI HR Interview** driven by a structured behavioral HR framework (real scenarios, actions taken, mistake evaluation, lessons learned — not generic self-rating prompts) — *Checkable:* AI asks follow-up probes on vague answers and tracks framework completion.
- **FR-3:** Once all framework questions are answered clearly, the system concludes the interview and generates a **Potential Synthesis** highlighting latent skills and strengths inferred from the candidate's stories — *Checkable:* response returns both explicit and inferred skills grounded in the interview transcript.
- **FR-4:** Upon interview completion, the system populates and saves a structured **CV** (`CvData` with `pendidikan`, `pengalaman`, `skills`, and `ringkasan`) for the authenticated user — *Checkable:* the generated CV appears in `GET /api/cv` and is editable via existing CV endpoints.
- **FR-5:** If the AI provider fails or times out, the system returns a clear 502 error while preserving chat progress in PostgreSQL (`InterviewSession`) or letting the user switch to manual CV creation — *Checkable:* refreshing or retrying after a transient AI failure loses zero interview answers.

### 3. CV Management & Export (Owner: Backend + Frontend)
- **FR-6:** A job seeker can create, list, view, edit, and delete multiple CVs and their child items (`pendidikan`, `pengalaman`, `skills`) — *Checkable:* cross-user access returns 404 (implemented in `cvController.js`).
- **FR-7:** A job seeker can export any saved or personalized CV as a downloadable PDF generated client-side in React — *Checkable:* exported PDF renders all CV sections cleanly on A4 without overflow.

### 4. Job Discovery & Web Scraper (Owner: Web Scraper + Backend + Frontend)
- **FR-8:** A job seeker can fetch scraped Indonesian job recommendations via `GET /api/jobs/recommendations` filtered by `posisi`, `lokasi`, and `limit` (1–50, default 10) — *Checkable:* results follow the `scraperService.js` `Lowongan` contract (`id`, `perusahaan`, `posisi`, `lokasi`, `tipe`, `gaji`, `linkLowongan`, `sumber`, `tanggalPosting`) with `meta.mock = false`.
- **FR-9:** The scraper uses native Node `fetch` against public JSON endpoints on **Kalibrr** and **Dealls** (Glints and JobStreet returned 403 anti-bot blocks on Day-1 probe), uses a **hybrid cache-first** strategy (6-hour TTL, live fetch on cache miss with 10s timeout and stale-cache fallback), deduplicates by `linkLowongan`, and respects `robots.txt` — *Checkable:* cached queries return in <50ms and demo never fails with 502 on temporary board blocks.
- **FR-10:** Scraped listings tagged or matched as **WFH/WFA** (remote) are kept in results and bypass the `lokasi` filter — *Checkable:* querying with a specific `lokasi` (e.g., `Semarang`) still includes matching WFH/WFA jobs clearly labeled as remote.

### 5. Per-Company CV Personalization (Owner: AI + Backend + Frontend)
- **FR-11:** A job seeker can select a saved CV and a target job (`posisi`, `perusahaan`, `deskripsi`, `kualifikasi`, `keterampilan`) to generate a tailored CV via `POST /api/ai/personalize-cv` — *Checkable:* returns `cvPersonalisasi` (matching `CvPayload`) plus a `perubahan` changelog without mutating the original CV in PostgreSQL.
- **FR-12:** After previewing the personalized CV, a job seeker can choose to save it as a new CV version (`POST /api/cv`) or export it directly as a PDF — *Checkable:* original base CV remains unchanged.

### 6. Job Application Tracker (Owner: Backend + Frontend)
- **FR-13:** A job seeker can create, filter (status, keyword `q`, date range `dari`–`sampai`), sort, paginate, update status (`WISHLIST`, `APPLIED`, `SCREENING`, `INTERVIEW`, `OFFER`, `ACCEPTED`, `REJECTED`, `WITHDRAWN`), link a `cvId`, and delete applications via `/api/tracker` — *Checkable:* all endpoints enforce ownership isolation (implemented in `trackerController.js`).
- **FR-14:** A job seeker can view an application status summary via `GET /api/tracker/stats` — *Checkable:* all 8 statuses appear with accurate counts (0 when empty).

## Non-goals

- **Autonomous OS/PC auto-apply agent** — deferred to Phase 2+; too high in engineering complexity, anti-bot risk, and account-ban liability for a UAS MVP.
- **AI CV Review (`POST /api/ai/review-cv`)** — cut from MVP despite the existing mock route; AI team focuses strictly on AI HR Interviewer and CV Personalization.
- **Voice/video interviews** — MVP is text-chat only to keep latency, cost, and frontend scope lean.
- **Recruiter/employer portal & direct job posting** — KarirKu is candidate-only.
- **OAuth/social login & email verification** — standard email + bcrypt/JWT auth suffices for UAS.

*(Leanness note: Adding the multi-turn AI HR Interviewer on top of the existing scaffold is the biggest UAS schedule risk. Keep the behavioral framework tight — 5–7 core questions — so the team finishes and tests end-to-end.)*

## Technical approach

- **Repository & platform:** Web application. Backend exists in `Karirku/` (Node.js CommonJS, **Express 5**, **Prisma 6**, **PostgreSQL**). Frontend is a **React + Vite** SPA (`CORS_ORIGIN=http://localhost:5173`; repo/folder placement decided by Frontend in `OQ-3`).
- **Existing backend & schema (keep as-is):** `users`, `cv_data`, `education`, `experience`, `skills`, `job_applications` in `prisma/schema.prisma`; JWT auth, Helmet, CORS, and rate limiting (`authLimiter`: 20/15m, `aiLimiter`: 30/hr) in `src/app.js`.
- **Required backend/DB additions (agree early):**
  - Add `InterviewSession` and `InterviewMessage` models in `prisma/schema.prisma` (or JSON transcript column on `InterviewSession`) linked to `User` and resulting `CvData`, plus endpoints (`POST /api/ai/interview/start`, `POST /api/ai/interview/:id/message`, `POST /api/ai/interview/:id/finalize`) so multi-turn state survives refreshes.
  - Extend `src/services/aiService.js` with interview + synthesis functions while keeping `personalizeCv` contract intact and flipping `IS_MOCK = false`.
- **Scraper integration:** Implement hybrid cache-first scraping (native Node `fetch` targeting Kalibrr & Dealls public JSON endpoints; JSON file cache `data/jobs-cache.json` + `npm run scrape` seed script for local UAS demo, or PostgreSQL `JobListing` table if cloud-deployed) inside `src/services/scraperService.js` without changing `jobController.js`, flipping `IS_MOCK = false`. Enforce 1s polite delay, 10s timeout, and stale-cache fallback.
- **Hosting & demo:** Local development environment (`localhost:3000` API + `localhost:5173` Vite + local PostgreSQL) is the UAS baseline; cloud hosting (e.g., Vercel + Railway/Render) is optional.

## Success

A lecturer or test user can sign up, complete one full **AI HR Interview** that surfaces latent skills and generates an exportable PDF CV, browse live scraped Indonesian jobs, personalize their CV for one job, and track that application's status change end-to-end with zero mock data (`meta.mock: false`).

## Open questions

- **OQ-1 (AI Integration & Prompt Engineer):** Which LLM API/provider (e.g., Gemini API, OpenAI, Groq) will power the AI HR Interviewer and CV Personalizer, and what is the free-tier/budget limit?
- **OQ-2 (Backend Dev & AI Engineer):** How many questions/stages are in the behavioral HR interview framework (proposed: 5–7 structured questions), and should the unused `/api/ai/review-cv` route be removed or left disabled?
- **OQ-3 (Frontend Dev):** Confirm the client-side PDF export library (e.g., `@react-pdf/renderer` or browser print stylesheet) and whether the frontend lives in a `/frontend` folder or a separate repo.
