# UFDR Analyzer

AI-assisted forensic dashboard for UFDR exports: dashboard stats, evidence search, rule-based AI assistant,
relationship graph, timeline, deleted-evidence view and PDF report. Runs on Node.js only: no MySQL, no Maven, no Java.

## Run
Requires Node.js 18 or newer (https://nodejs.org).

    npm start          (Windows: double-click start.bat)

Open http://localhost:8080 and log in with `admin` / `admin123`.
Dependencies are already included in `node_modules`; if you ever need them again run `npm install`.

## Pages
Dashboard | **Past Cases** (browse, open, close, delete, start a new case, and *Check past cases*: look up a phone number, name, email or wallet across every case) |
Upload UFDR | Messages | Calls | Contacts | Search | AI Assistant | **Relationship Graph** (top contacts only: click a circle for details) |
Timeline | Deleted Records | Reports (PDF) | Settings

Every upload goes into the ACTIVE case (shown top-right). Open a past case to review it; start a new case before uploading a new device.

## Notes
- First start creates demo data (100 contacts, 500 messages, 200 calls, 50 locations). Data is stored in `data/db.json`;
  delete that file to reset.
- Upload page accepts JSON or XML. Samples are in `sample-data/`.
- Change the port with `PORT=9000 npm start`; set `JWT_SECRET` for a fixed signing secret.
- `npm test` runs an API smoke test against a throwaway database.
- Change the default admin password before any use beyond a local demo.
- Charts/graph/PDF libraries are bundled in `public/lib`, so the app works offline (only the web fonts need internet).
