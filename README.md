# Daily v4

Simple multi-user, local-first Todo app for GitHub Pages.

## What it does

- No login
- First launch asks for a name
- Multiple users can exist on the same browser
- Each user gets a generated local ID
- Daily tasks by default
- One-time future tasks
- Optional time-bound future tasks with countdown
- History opens the reusable Day view
- Insights
- Local-first operation
- Optional Google Sheets sync

## Project layout

daily/
├── index.html
├── manifest.json
├── css/styles.css
├── js/app.js
├── js/api.js
├── js/state.js
├── js/storage.js
├── js/user.js
├── js/utils.js
├── js/views/day.js
├── js/views/today.js
├── js/views/history.js
├── js/views/insights.js
└── apps-script/Code.gs

## Google Sheets setup

1. Create a Google Sheet.
2. Copy the Sheet ID from the URL.
3. Open Google Apps Script.
4. Paste apps-script/Code.gs.
5. Replace PASTE_YOUR_GOOGLE_SHEET_ID.
6. Run setup() once and authorize.
7. Deploy -> New deployment -> Web app.
8. Execute as: Me.
9. Who has access: Anyone.
10. Copy the /exec URL.
11. Open js/api.js.
12. Replace PASTE_YOUR_APPS_SCRIPT_EXEC_URL_HERE.
13. Push the frontend files to GitHub Pages.

## GitHub Pages

The repository can be:

daily/
  index.html
  manifest.json
  css/
  js/

Enable:
Settings -> Pages -> Deploy from branch -> main -> /(root)

## Multi-user model

Users:
UserID | Name | CreatedAt | LastSeen

Tasks:
UserID | TaskID | Title | Active | ScheduleType | ScheduledDate | ScheduledTime | CreatedAt

Completions:
UserID | Date | TaskID | Completed

There is intentionally no authentication. A name is only a namespace/profile selector. This is suitable for a personal/family app, not for sensitive data.

## Sync

Local data is saved immediately.

If the Apps Script URL is configured, changes are automatically pushed after a short delay.

The Sync button pushes local data and then reads the cloud copy back.

For this basic version, the local browser copy is the source of truth. Concurrent edits from multiple browsers are not conflict-resolved.
