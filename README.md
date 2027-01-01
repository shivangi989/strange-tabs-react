# Strange Tabs — Cloud Workspace & Tab Group Manager

Strange Tabs is a Chrome Extension (Manifest V3) that transforms browser tabs into cloud-synchronized workspaces linked to native browser Tab Groups.

Instead of simply bookmarking tabs, Strange Tabs dynamically links saved sessions to live Tab Groups, synchronizes them across devices via Supabase, detects group drift when the popup is open, and provides fast keyword search across all saved workspaces.

> **v1.0 Launch Focus:** AI features (summarization, vector embeddings, and semantic search) are temporarily **paused** to keep v1.0 fast, zero-cost, privacy-minimal, and straightforward to review on the Chrome Web Store. Core workspace sync and keyword search are live; local/on-device AI is planned for a future release (v2).

# ✨ Features

## 📂 Atomic Cloud Workspaces

Save selected non-pinned tabs as a workspace in a single atomic database transaction (`create_session_with_tabs`).

Each workspace stores:

* Title and portal color (mapped directly to Chrome's 9 native Tab Group colors)

* Tab titles and URLs

## 🔗 Reliable URL-Based Group Linking

Instead of relying on fragile browser-assigned group IDs in the cloud, Strange Tabs dynamically links saved workspaces to live Tab Groups using normalized URL overlap and title matching (`groupMatching.js`).

* Survives browser restarts and cross-device syncing (Chrome & Microsoft Edge)

* Stores ephemeral group hints in `chrome.storage.session` (auto-cleared on restart)

* Live status chips on every card: **Saved only**, **● Open**, and **● Out of sync**

## 🔄 Drift Detection & Two-Way Sync

When the popup is open and an active browser group diverges from its saved version, Strange Tabs flags it with an actionable banner:

* **Update saved:** Overwrites the cloud workspace with the browser group's current tabs

* **Revert browser:** Restores missing saved tabs into the group and ungroups extra tabs (without closing them)

* **Ignore:** Dismisses the banner for that specific diff signature until something else changes

Renames and color changes made directly inside Chrome Tab Groups are queued and applied the next time the popup opens.

## 📥 Import Unsaved Groups

Open tab groups created manually in the browser appear under **Open in this browser, not saved** and can be imported into Strange Tabs with one click.

## ✧ Sanctum Command Menu (`⋮`)

Each workspace card includes a clean contextual menu for:

* Renaming and changing portal colors (with live Chrome sync)

* Focusing an open group or manifesting a saved workspace

* Appending the active tab directly to an existing timeline

* Severing (ungrouping) or collapsing (closing) open groups

* Deleting saved-only or deleting + closing open tabs

Clicking any saved tab row jumps straight to the open tab—or opens it inside the linked group if closed.

## 🔍 Fast Keyword Search

Search saved tabs instantly by title or URL using PostgreSQL keyword matching (`search_tabs_keyword`).

*(Semantic "Meaning" search and AI summaries are currently paused for v1.0 and will return in a future update.)*

## 🔄 Smart Restoration

When restoring a workspace:

* Already-open linked groups are focused instead of duplicated

* Existing ungrouped matching tabs in the window are reused

* Missing tabs are recreated automatically as a native browser Tab Group

## 🧹 Clean Slate Protocol & ↩️ Temporal Undo Buffer

* **Clean Slate Protocol:** Optionally close saved tabs after creating a workspace while keeping the browser open with a safe fallback tab

* **Temporal Undo Buffer:** Accidentally banish a tab? Restore it within a 5-second recovery window (automatically re-added to the open browser group too)

## 🔐 Secure Authentication

Authentication is handled by Supabase Auth:

* User-scoped Row Level Security (RLS) in PostgreSQL

* No third-party AI API keys exposed or required in v1.0

* Auth tokens are automatically cleared from extension storage on sign-out

# 🏗️ Architecture

The project follows a modular, service-oriented architecture:

```
src
├── assets
│   ├── mysticalEffect.css
│   └── react.svg
├── components
│   ├── auth
│   │   └── AuthUI.jsx
│   ├── common
│   │   ├── EyeOfAgamotto.jsx
│   │   ├── Mandala.jsx
│   │   ├── Mystics.jsx
│   │   ├── Notification.jsx
│   │   └── sessionColors.js
│   ├── layout
│   │   └── Header.jsx
│   ├── search
│   │   └── StrangeSearch.jsx
│   ├── session
│   │   ├── SessionItem.jsx
│   │   ├── SessionList.jsx
│   │   ├── TabGroup.jsx
│   │   └── UnsavedGroups.jsx
│   └── tabs
│       └── TabSelector.jsx
├── extractors            # Dormant in v1.0 (reserved for future AI indexing)
│   ├── fallbackExtractor.js
│   ├── index.js
│   ├── readabilityExtractor.js
│   └── semanticExtractor.js
├── hooks
│   ├── useAnalytics.js
│   ├── useAuth.js
│   ├── useChromeTabs.js
│   ├── useGroupStatus.js
│   ├── useSessions.js
│   ├── useUndo.js
│   └── useWorkspace.js
├── lib
│   └── supabase.js
├── services
│   ├── aiService.js      # Dormant in v1.0 (AI paused)
│   ├── chromeService.js
│   ├── sessionService.js
│   └── syncService.js
├── store
│   └── sessionStore.js
├── utils
│   └── groupMatching.js
├── App.css
├── App.jsx
├── contentScript.js
├── index.css
└── main.jsx

supabase
├── functions             # Dormant in v1.0 (reserved for future cloud AI)
└── config.toml

```

### Core Responsibilities

* **`utils/groupMatching.js`:** URL normalization (strips tracking params), Jaccard/containment scoring, and 1-to-1 session-to-group matching.

* **`services/chromeService.js`:** Encapsulates `chrome.tabs`, `chrome.tabGroups`, `chrome.windows`, `chrome.storage.session`, group snapshots, and revert/focus logic.

* **`services/sessionService.js`:** Supabase CRUD, atomic `create_session_with_tabs` RPC, and keyword search.

* **`hooks/useGroupStatus.js`:** Chrome event listeners (active while the popup is open), drift diffing, dismissal tracking, and unlinked group discovery.

* **`hooks/useWorkspace.js`:** Workspace lifecycle, undo buffer, and browser-to-cloud sync draining.

* **`services/aiService.js` & `extractors/`:** Currently dormant while AI features are paused for v1.0.

# ⚙️ Tech Stack

* **Frontend:** React, Vite, Tailwind CSS v4

* **Backend / Database:** Supabase (PostgreSQL + Auth + RLS)

* **Browser APIs:** Chrome Extensions Manifest V3 (`chrome.tabs`, `chrome.tabGroups`, `chrome.storage`)

* **AI (Paused for v1.0 / Planned for v2):** Local embeddings (`Transformers.js`), Chrome Built-in `Summarizer` API, or optional BYOK Gemini

# 🚀 Installation

## 1. Clone & Install

```
git clone https://github.com/shivangi989/strange-tabs-react.git
cd strange-tabs-react
npm install

```

## 2. Configure Environment Variables

Create a `.env` file in the root directory:

```
VITE_SUPABASE_URL=YOUR_PROJECT_URL
VITE_SUPABASE_ANON_KEY=YOUR_ANON_KEY

```

*(No AI API keys are needed to run Strange Tabs v1.0.)*

## 3. Build & Load Extension

```
npm run build

```

1. Open `chrome://extensions`

2. Enable **Developer Mode**

3. Click **Load Unpacked**

4. Select the `dist/` folder

# 🛣️ Roadmap

### Phase 0 & 1 — Core & Reliable Sync (Done)

* \[x\] Cloud-synchronized workspaces & atomic saves (`create_session_with_tabs`)

* \[x\] Native browser Tab Groups with 9-color sync

* \[x\] URL-based dynamic group linking (restart- & cross-device-safe)

* \[x\] Drift detection when popup is open (**Update saved**, **Revert browser**, **Ignore**)

* \[x\] Import unsaved browser groups

* \[x\] Sanctum command menu (`⋮`), clickable tab rows, and Tailwind v4 cursor polish

* \[x\] Fast keyword search across saved tabs

### Phase 2 — v1.0 Launch Blockers (Current Focus)

* \[ \] Forgot-password code flow with real SMTP

* \[ \] Privacy policy page & first-run onboarding

* \[ \] Permission audit, store screenshots & clean-profile test

* \[ \] Submit **v1.0** to the Chrome Web Store

### Phase 3 — Core Expansion (v1.1)

* \[ \] Save and restore all windows

* \[ \] Duplicate tab highlighting & "Remove duplicates"

* \[ \] Close tabs directly from the selector

* \[ \] Auto-archive inactive tabs (with whitelist, save+discard default, and recently archived restore list)

### Phase 4 — Power User Features (v1.2)

* \[ \] JSON export/import & share as URL list

* \[ \] Keyboard shortcuts via manifest commands

* \[ \] Manual Suspend Group & pinned-tab support

* \[ \] Realtime sync with Supabase Realtime

### Phase 5 — AI & Differentiators (v2 — Coming Later)

* \[ \] On-device local embeddings (`Transformers.js` + Offscreen Document)

* \[ \] Chrome Built-in `Summarizer` API with optional BYOK Gemini fallback

* \[ \] AI opt-in toggle & domain exclusions list (e.g., banking/private sites)

* \[ \] Semantic search ("Meaning" & "Smart" modes)

* \[ \] AI "related tabs" grouping suggestions & auto workspace naming

* \[ \] Near-duplicate detection & Chrome Side Panel UI

# 👤 Author

**Shivangi Singh**

B.Tech — Engineering & Computational Mechanics

Motilal Nehru National Institute of Technology Allahabad (Class of 2028)

* GitHub: <https://github.com/shivangi989>

* LinkedIn: <https://www.linkedin.com/in/shivangisingh98/>

# 📄 License

Licensed under the MIT License.
