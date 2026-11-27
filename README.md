# Say It, Schedule It

Type a plain-English sentence and get prioritized events on a calendar.

> "Biochem midterm next Thursday 7pm in NSC 1, study group Sunday 2-4, and remind me to email Dr. Smith tomorrow morning" ⏎

Claude pulls out each event or task, with its date, time, location, recurrence and a **High / Medium / Low** priority plus a one-line reason. Everything appears in a review panel first: you can edit, delete or approve each item. Nothing is saved until you approve it.

It's a local-first desktop app (Windows first; macOS and Linux builds also work). It has no server and no account, and your events never leave your computer. The only thing sent anywhere is the text you type, which goes to the Claude API for parsing.

---

## Features

- **Events vs deadlines.** Everything is either a 📅 **event** (something you attend: classes, exams, meetings) or a ⏰ **deadline** (something due: assignments, submissions, to-dos). The AI classifies each item, and you can switch it in the review panel or the edit dialog. Deadlines have a *done* checkbox and an optional course. Brightspace and Notion items come in as deadlines.
- **Tabs.** 📅 **Calendar** shows events; turn on the *⏰ Deadlines* chip to overlay due dates. ⏰ **Deadlines** is a to-do style list (Overdue / Today / Tomorrow / Next 7 days / Later / Done) with a course filter and countdowns. The **Upcoming** sidebar shows both kinds.
- **🎓 Grades.** **📄 Import syllabus** reads a syllabus PDF or screenshot with Claude: grade weights, dropped-lowest rules, how many of each item, the letter scale, and dated assessments (which you can add to your calendar in one click). Then tell it your grades in plain English ("got 42/50 on quiz 3 in BIOL 201") or paste a gradebook screenshot. Everything is shown for review before it's saved. Each course shows your current weighted average and letter grade, how much of the course is graded, and the average you need on the rest to hit your target. You can also add, edit or delete grades and weights by hand.
- **Images and PDFs.** Paste a screenshot (Ctrl+V), drag a file onto the text box, or click 📎. Syllabi, Brightspace/Notion screenshots and photos of a planner all work. Big phone photos are shrunk automatically. iPhone HEIC photos aren't supported, so screenshot them instead.
- **Plan with AI.** The **💬 Plan with AI** tab beside Upcoming is a conversation with Claude, which can look at your calendar and your grades. Ask things like "plan study sessions for my next exam" or "am I overloaded next week?". Anything it wants to add, move or delete appears as a card with **Apply** / **Dismiss**; applying is one undoable step. The chat is kept until you click *New chat* or restart the app.
- **Connected calendars (Brightspace, Canvas, Google, Outlook, Notion).** In **Settings → Connected calendars**, paste a calendar subscription link (Brightspace: *Calendar → Subscribe*) or connect a Notion database. New due dates are added automatically when the app starts and every hour, get AI priorities, and you get a notification listing them. If you edit a synced item, your version is kept; if you delete one, it won't come back. Notion items marked Done/Complete are skipped.
- **One text box.** Press Enter to parse; Shift+Enter adds a new line. One input can hold several events. If it holds none, the app tells you so and doesn't invent one.
- **Confirmation panel.** Edit any field (title, date, times, all-day, repeat, location, notes, priority), remove items, or *Approve all*. Anything the AI guessed or found ambiguous gets a yellow **⚠ check this** badge. Defaults the app filled in (e.g. "assumed 1 hour") are shown as grey notes.
- **Priorities.** Each priority has a color, an icon (▲ High, ◆ Medium, ▽ Low) and a text label, so it reads without color. The reason shows as a caption or tooltip. Click a badge to cycle the priority, or use the dropdown. A manual change is marked **user-set**, and the AI never overwrites it. If you write "high priority: …", "low priority", "priority: medium" or "p1" in your text, that wins over the AI's judgment.
- **Calendar.** Month, week and day views (FullCalendar). Click an event to edit it, drag or resize to reschedule, or select an empty slot to create an event. Filter by priority with the chips above the calendar.
- **Upcoming.** A 7-day agenda with High items pinned to the top of each day (or sorted by priority). Click a badge there to change the priority. *Re-assess priorities with AI* updates AI-set priorities for the next 30 days as time pressure changes; user-set priorities are left alone.
- **Conflict warnings.** These show in the review panel and the agenda, e.g. "High 'Biochem midterm' overlaps Low 'Gym' (Thu Dec 3, 7:30 PM) – suggest moving 'Gym'". Exact duplicates are called out as duplicates.
- **Undo** (Ctrl+Z or the header button) for the last add, priority change, edit, move, delete or import. It keeps a history, not just one step.
- **.ics export and import** (*Calendar file ▾*). Priority maps to iCalendar `PRIORITY` (High = 1, Medium = 5, Low = 9) and is also written into the description.
- **Tray, quick add and reminders.** Closing the window keeps the app in the system tray. **Ctrl+Shift+Space** (configurable) opens a small quick-add window from anywhere. Desktop notifications fire even while the window is closed, with lead times set per priority (default: High 1 day and 1 hour before, Medium 1 hour, Low none).
- Launch at login (off by default), single-instance lock, remembered window size and position, and light/dark mode that follows the system.
- Works offline for everything except AI parsing. If parsing fails, you get a clear error, your text stays in the box, and you can **Add manually**.

---

## Android app and syncing with your PC

There's an Android version with the same features: typing or snapping a photo of a syllabus/whiteboard, the review panel, Calendar, Deadlines, Grades and the planner chat. It uses a phone layout with a bottom tab bar. Reminders are normal Android notifications; the app hands Android the next 14 days of reminders whenever anything changes.

**Phone-only differences:** the global hotkey, tray and quick-add window are desktop features. Brightspace/Notion connections, the priority rubric and .ics files are managed in the PC app; their due dates reach the phone through sync.

### Install on Android
1. On your phone, open the GitHub release page (**Releases → latest** in your repository; you need to be signed in to GitHub because the repository is private).
2. Tap **SayItScheduleIt.apk**. When Android asks, allow your browser to install apps (Settings → *Install unknown apps*), then tap **Install**.
3. Open the app, go to ⚙ Settings, and paste your Anthropic API key. It's stored in the Android Keystore.

New versions install over the old one and keep your data, because every build is signed with the same key (`android/signing/`, committed to your **private** repository. Don't make the repository public.)

### Sync between PC and phone (Google Drive)
Both apps keep **one encrypted file**, `say-it-schedule-it.sync`, in your own Google Drive (My Drive). The app can only see files it created itself, not the rest of your Drive (Google doesn't allow the hidden app-data folder with this phone-friendly sign-in). Don't delete or rename the file. Everything is encrypted with a **sync password** you choose (AES-256), so Google can't read your calendar or grades. Changes merge item by item:
- the newest edit wins
- additions on both devices are kept
- a deletion is remembered so the other device doesn't bring the item back

Syncing happens a few seconds after each change, every 2 minutes, and when the app opens.

Connect: **Settings → Sync with your phone / computer → Connect Google Drive**. The app shows a code; go to google.com/device on any device, sign in, and enter it. Then choose a sync password, and use the same password on the other device. If you forget it, *Start over with a new password* replaces the Drive copy with the current device's data; the other device merges its data back in once you enter the new password there.

### One-time Google setup (about 10 minutes, on your PC)
Google requires the app to have its own "OAuth client". You create it in a free Google Cloud project that belongs to you:
1. Go to **console.cloud.google.com** and sign in with the Google account you'll sync with. Create a project (top bar → project picker → **New project**, name it "Say It Schedule It").
2. **APIs & Services → Library**, search **Google Drive API**, click **Enable**.
3. **Google Auth Platform** (OAuth consent screen) → **Get started**: app name "Say It Schedule It", your email as support and contact email, audience **External**, accept and **Create**.
4. **Audience → Publish app → Confirm** (status "In production"). In "Testing" mode Google signs you out every 7 days. This app only asks for the app-data folder, which Google classes as non-sensitive. Because the app isn't verified, Google shows an "unverified app" screen at sign-in; click **Advanced → Go to Say It Schedule It**.
5. **Clients → Create client → Application type: "TVs and Limited Input devices"** → Create. Copy the **Client ID** and **Client secret**.
6. In your GitHub repository: **Settings → Secrets and variables → Actions → New repository secret**. Add `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, then re-run the build (**Actions → Build apps → Run workflow**). Both apps then have sign-in built in.
   (Alternatively, paste the ID and secret into **Settings → Sync → Google client** in each app.)

## Builds on GitHub

`.github/workflows/build.yml` runs on every push to `main`: it runs the tests, builds the Windows installer on a Windows machine and the Android APK on Linux, and publishes both to the **latest** release with stable names (`SayItScheduleIt-Setup.exe`, `SayItScheduleIt.apk`).

Local Android build (needs the Android SDK and JDK 21): `npm run android:apk`. The APK ends up in `android/app/build/outputs/apk/release/`. `npm run dev:mobile` runs the phone UI in a browser.

## Development setup

Requirements: **Node.js 20+** (tested with Node 22) and npm. On Windows, run these in PowerShell or cmd.

```bash
npm install
```

```bash
npm run dev
```

`npm run dev` starts the Electron window with hot reload. Other scripts:

| Command | What it does |
|---|---|
| `npm test` | Unit tests (Vitest): date resolution, schema validation, priority overrides, user-set lock, reminders, recurrence/DST, .ics, conflicts |
| `npm run typecheck` | TypeScript check for main, preload and renderer |
| `npm run build` | Production build into `out/` |
| `npm run icons` | Regenerate the placeholder icon (`build/`, `resources/icons/`) |
| `npm run dist` | Build the Windows installer (see below) |

For development you can skip the Settings screen by setting `ANTHROPIC_API_KEY` in your environment. The app uses it when no key has been saved.

---

## Get and enter an Anthropic API key

1. Go to **https://console.anthropic.com**, sign in, and open **Settings → API Keys**. Click **Create Key** and copy it (it starts with `sk-ant-`). AI parsing is billed to that account. The app uses a fast, inexpensive model (`claude-haiku-5-5`), so each parse costs a small fraction of a cent.
2. Start the app. On first launch the **Settings** screen opens. You can also click **⚙ Settings** at any time.
3. Paste the key and click **Save**. The app tests the key straight away.

How the key is protected:
- It is encrypted with Electron `safeStorage`: **Windows DPAPI**, macOS Keychain, or libsecret/KWallet on Linux. It is saved as `api-key.enc` and is never stored in plain text.
- Only the main (background) process reads it. The window's web page can't see it; it only learns *whether* a key exists. All Claude calls happen in the main process.
- On Linux without a keyring, the app refuses to save the key rather than store it weakly. Use the `ANTHROPIC_API_KEY` environment variable instead.

Models are set in `src/core/config.ts`: `MODEL` reads typed text, images and grades, and `CHAT_MODEL` runs the planning chat and syllabus import. Both are `claude-haiku-5-5` (fast and inexpensive: parsing costs a fraction of a cent, a planning message or a syllabus import well under a cent). For more careful planning advice, set `CHAT_MODEL` to `claude-sonnet-5-5` (about 20× the price).

---

## Build the Windows installer

```bash
npm install
```

```bash
npm run dist
```

Output:

```
release/1.0.0/SayItScheduleIt-Setup-1.0.0.exe
```

(The path is relative to the project folder. The version comes from `package.json`.)

**Install:** double-click `SayItScheduleIt-Setup-1.0.0.exe`.

1. The installer isn't code-signed, so Windows SmartScreen may say "Windows protected your PC". Click **More info → Run anyway**.
2. Choose *Only for me* (no admin needed) or *Anyone who uses this computer*, then pick the install folder.
3. On the last page, tick **Run Say It, Schedule It** and/or **Create a desktop shortcut**.

A Start Menu shortcut is always created. To uninstall, use **Settings → Apps → Installed apps → Say It, Schedule It → Uninstall**, or the uninstaller in the install folder. Uninstalling keeps your data folder (see below), so a reinstall picks up your events.

The installer is built with electron-builder (NSIS). Configuration is in `electron-builder.yml`; the finish-page checkbox and uninstall cleanup are in `build/installer.nsh`.

**Other platforms (bonus):** `npm run dist:linux` builds an AppImage and a .deb. `npm run dist:mac` builds a .dmg and must run on a Mac. Building the Windows installer on macOS or Linux works without Wine: `scripts/dist.mjs` uses electron-builder's built-in JavaScript uninstaller extractor.

---

## Where your data is stored

Everything lives in the per-user app data folder (`app.getPath("userData")`):

| OS | Folder |
|---|---|
| Windows | `%APPDATA%\Say It, Schedule It\` (e.g. `C:\Users\you\AppData\Roaming\Say It, Schedule It\`) |
| macOS | `~/Library/Application Support/Say It, Schedule It/` |
| Linux | `~/.config/Say It, Schedule It/` |

| File | Contents |
|---|---|
| `events.json` | Your events (written atomically; if it's ever corrupt it is set aside, not overwritten) |
| `settings.json` | Hotkey, reminder lead times, window position, etc. |
| `api-key.enc` | Your API key, encrypted with the OS key store |
| `grades.json` | Your courses, grade weights and grades |
| `sync-secrets.enc` | Google sign-in token and sync password, encrypted with the OS key store |
| `notion-token.enc` | Your Notion integration key (if connected), encrypted the same way |
| `reminders-state.json` | Which reminders were already shown (so you don't get duplicates) |
| `priority-rubric.md` | Your copy of the priority rubric (installed app) |

Open it from **Settings → Your data → Open data folder**. Development (`npm run dev`) uses the same folder.

---

## Tune the priority rubric

How the AI picks High, Medium or Low is controlled by one Markdown file. It's sent to the model with every request, so edits apply to the next thing you type, with no restart.

- **Installed app:** click **Settings → Priority rubric → Open rubric file**. That opens `%APPDATA%\Say It, Schedule It\priority-rubric.md`. **Reset to default** restores the shipped version.
- **Development:** edit `prompts/priority-rubric.md` in the repo. That file is also the default that ships with the installer.

Tips: keep the three level names exactly `High`, `Medium` and `Low`; list concrete examples under each; keep the "Reason" section so you keep getting one-line reasons. Explicit wording in your input ("high priority: …") always overrides the rubric, and priorities you set by hand are never changed.

The rest of the parsing instructions (date conventions, flagging rules) are in `src/shared/prompt.ts`.

---

## How dates are interpreted

Every request includes the current date and time, your system time zone, and a 21-day calendar. The model returns local wall-clock dates and times. The app then:

- re-checks common relative phrases with tested code. If that disagrees with the model, the code's date is used and the item is flagged. Weeks start on Monday:
  - "tomorrow", "in 2 weeks", "Dec 10"
  - "Friday" means the next Friday after today
  - "this Friday" means the coming Friday (today counts)
  - "next Friday" means Friday of *next week*. It's flagged when it could also mean the coming Friday; "next Monday" said on a Monday is simply 7 days later.
- converts times to exact moments using your time zone, so daylight-saving changes are handled:
  - a time that doesn't exist (2:30 AM on spring-forward) moves to 3:30
  - recurring events stay at the same wall-clock time across DST
  - an end time earlier than the start time ("10pm–2am") ends the next day
  - "due at midnight Friday" means the end of Friday
- adds a visible flag for anything guessed (no time given, "morning" read as 9:00, an ambiguous "2-4", and so on).

---

## How grades are calculated

- **Category average:** "Each equal" (the default) averages each item's percentage; "By points" divides total points earned by total possible. *Drop lowest N* removes the N lowest percentages once there are more than N grades.
- **Current grade:** a weighted average over the categories that have at least one grade, re-scaled to the weight graded so far. This is how Brightspace and Canvas show a "current grade". Bonus marks can take a category above 100%.
- **"Need X% on the rest":** what you'd need to average on all remaining work to reach your target. It uses the syllabus's "how many" counts for partly graded categories, and ignores dropped-lowest rules when projecting.
- If your weights don't add up to 100%, the course card warns you. Grades not in any category don't count until you assign them.

## Connecting Brightspace and Notion

**Brightspace (or Canvas, Google Calendar, Outlook):**
1. In Brightspace, open **Calendar** and click **Subscribe** (it's sometimes under a ⋯ or settings menu). Choose *All courses* and copy the link.
2. In the app, open **Settings → Connected calendars**, paste the link, give it a name, and click **Connect**.

Some schools turn the calendar feed off. If you can't find *Subscribe*, use screenshots instead: paste one into the text box.

**Notion:**
1. Go to **notion.so/profile/integrations** → **New integration** → choose your workspace, type **Internal** → save, and copy the **Internal Integration Secret** (starts with `ntn_`).
2. In Notion, open your assignments/tasks database → **•••** (top right) → **Connections** → add your integration.
3. In the app: **Settings → Connected calendars → Notion**, paste the secret, then click **Sync this** next to the database.

The app reads the database's date property (it prefers one named "Due" or "Deadline") and skips pages whose Done checkbox or Status says they're finished. It uses Notion API version 2022-06-28, which works with standard databases. Notion databases with multiple data sources may not sync.

## Keyboard shortcuts

| Keys | Action |
|---|---|
| Enter / Shift+Enter | Parse / new line |
| Ctrl+Enter | Approve all (review panel) or Save (event dialog) |
| Ctrl+Z | Undo |
| Ctrl+K | Focus the text box |
| Ctrl+N | New event |
| Ctrl+Shift+Space | Quick add from anywhere (change it in Settings) |
| Esc | Close a dialog or the quick-add window |

---

## Security

- `contextIsolation: true`, `nodeIntegration: false` and `sandbox: true` for every window. A minimal preload (`src/preload/index.ts`) exposes only named IPC calls.
- Every IPC handler checks the sender's origin and validates its arguments with zod.
- A strict Content Security Policy: `script-src 'self'`, `connect-src 'none'`, so the UI can't make network requests at all.
- New windows and navigation away from the app are blocked, and all device permission requests are denied.
- The Anthropic SDK is used only in the main process. AI output is validated twice: by structured outputs on the API side and by zod in the app.

---

## Project layout

```
prompts/priority-rubric.md   editable priority rubric (default copy)
build/                       installer icon + NSIS customisation
resources/icons/             runtime icons (window, tray, notifications)
scripts/                     icon generator, dist wrapper
src/shared/                  pure logic, unit-tested: types, zod schema, dates, normalize,
                             priority, recurrence, reminders, conflicts, ics, prompt
src/main/                    Electron main: storage, encrypted key, Claude calls, IPC,
                             windows, tray, hotkey, reminder service
src/preload/                 the minimal bridge API
src/renderer/                React + Tailwind UI (main window + quick-add window)
tests/                       Vitest tests
```

---

## Known limitations

- Google Calendar is supported read-only, through its secret iCal link (Settings → Connected calendars). Two-way Google Calendar sync over OAuth is not implemented.
- Syncing is one-way: changes you make in the app are not sent back to Brightspace or Notion.
- Recurring events are edited as a whole series in the event dialog. You can delete a single occurrence, but recurring events can't be dragged.
- Importing an .ics skips "modified single occurrence" overrides (`RECURRENCE-ID`) and tells you how many it skipped.
- Launch-at-login isn't available on Linux (Electron limitation).
- The installer is unsigned, so SmartScreen will warn on first run. Signing needs a code-signing certificate (`CSC_LINK` / `CSC_KEY_PASSWORD` for electron-builder).
