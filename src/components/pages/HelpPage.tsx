import React, { useState } from "react";
import { useFinance } from "../../context/FinanceContext";
import {
  BookOpen, ExternalLink, ChevronDown, ChevronRight,
  Table2, Layers, GitBranch, AlertTriangle, Server,
  FileText, BarChart3, Database, ArrowRight,
  HelpCircle, MessageCircleQuestion, Wrench
} from "lucide-react";

/* ── FAQ data ─────────────────────────────────────────────────────────── */
export const FAQ = [
  {
    q: "How are the AP totals on the Hub worked out? Why might they be lower than the original bill amounts?",
    a: "Every AP total on the Hub (AP Unpaid card, the red 'bills past due' banner, the vendor chips and the Ruby's / TI / MSDx Payables cards) counts the amount still owed on each bill: the original amount minus any partial payments recorded in the portal. This is the same remaining-balance rule the AP page uses, so a $5,000 bill with $3,000 already paid counts as $2,000. The bill counts are unaffected.",
  },
  {
    q: "Why is the portal taking 30–60 seconds to load?",
    a: "The portal runs on Render's free tier, which spins the server down after 15 minutes of inactivity. The first request after sleep wakes it up — that cold-start delay is normal. Once it's up, navigation is instant. Upgrade to Render Starter ($7/mo) to keep it always-on.",
  },
  {
    q: "Why isn't my data syncing to Google Sheets?",
    a: "Most sync failures are a disconnected Google token. Look for the amber 'Google Auth' toast at the bottom of the screen and click 'Reconnect Google Sheets.' If no toast appears, try refreshing the page and signing in again. Your data is always saved locally even when sync fails.",
  },
  {
    q: "Is my data safe if the portal goes down?",
    a: "Yes. All data lives in Google Sheets — the portal only reads and writes to it. Even if the portal is completely unreachable, you can open the sheets directly and your data is untouched. The portal also caches a local copy in your browser for offline viewing.",
  },
  {
    q: "How do I mark a bill as paid?",
    a: "Open the AP page, find the bill, and click the green 'Mark Paid' button. A date picker will appear — confirm the payment date and the bill moves to the Paid section and writes back to the sheet immediately.",
  },
  {
    q: "How are bill copies named, filed and downloaded?",
    a: "Every bill copy saved from the portal — whether you scan a bill in Add Bill, attach a copy while adding a bill, or attach/replace one from a bill's Edit window — is saved in Google Drive as {Entity}_{Vendor}_{InvoiceNo}_{YYYY-MM-DD}.{ext} (the date is the bill's due date; the invoice number is left out when the bill has none; characters Drive can't use become '-', spaces become '_'), for example Ruby's_Alsco_LOGD1834748_2026-09-11.pdf. It is filed under FinanceOps Portal / year / entity / month (full month name, by due date), with one extra folder only for TI bills of a sub-company such as 4G, E1 or 4YR. Anyone with the link can open it. When you click 'View Bill Copy' and then the Download arrow in the viewer, the file downloads with that same name, built from the bill's current vendor, invoice number and due date (so it follows the convention even if the file in Drive was named differently or the bill was edited later). The viewer's own PDF toolbar is hidden so its Download button can't save a random file name. The portal checks the sheet row (vendor, due date, invoice number) before it writes the link, so a copy can't end up on the neighbouring bill; if it can't find exactly one matching bill it writes nothing and the link is saved with the bill instead.",
  },
  {
    q: "How do I flag a bill and leave comments?",
    a: "Open the bill (click its vendor row on Accounts Payables; for a vendor with several bills, open that bill's arrow), then click the rose 'Flag' button next to Put On Hold. Pick a reason (Wrong amount, Duplicate, Missing bill copy, Needs approval, Dispute, or Other and type your own), add an optional comment, and click 'Flag invoice'. Each flag belongs to that one bill only. The bill shows a flag chip with the reason, its vendor row shows a small flag count, the 'Flagged' button in the filter bar lists every open flagged bill (click one to open it), and Accounts Payables in the sidebar shows a rose flag count next to the unpaid badge. Anyone can add comments, edit or delete any comment (pencil and trash icons beside it; an edited comment shows 'edited', a deleted one is hidden but kept in the sheet), edit the reason, resolve, and reopen. If a bill was flagged by mistake and needs no resolution, click 'Remove flag' in the flag box (the row stays in the sheet as 'removed' but disappears from the portal). Flags and comments are portal-only: they are saved in the 'Bill Flags' and 'Bill Comments' tabs of the shared settings sheet and never written into the bill sheets. Others get a toast when someone flags or comments (the portal checks every minute). A flag follows its bill when the amount changes or part of it is paid; changing the bill's vendor, invoice number or due date detaches the flag from it. Ask Calc 'which bills are flagged' to list them.",
  },
  {
    q: "What's the difference between Ruby's, TI, and MSDx tabs?",
    a: "Each tab represents a separate legal entity: Ruby's Pizzeria & Grill, Timm Investments LLC, and Mobile Swallowing Diagnostics. They each have their own column layout in the sheet (see AP Column Maps in the Reference tab), their own bills, and their own vendor metadata.",
  },
  {
    q: "What does 'On Hold' mean for a bill?",
    a: "On Hold flags a bill as temporarily paused — it won't appear in the due-soon buckets or urgent lists. The flag is written to column S (Ruby's/MSDx) or W (TI) in the sheet. Use it for disputed invoices or intentionally delayed payments.",
  },
  {
    q: "How do I reconnect Google Sheets after a token expires?",
    a: "Click the ⚙️ gear icon → your profile area or wait for the amber 'Google Auth' banner at the top of any page. Click 'Reconnect Google Sheets' and complete the Google OAuth flow. Tokens expire every hour — the portal detects both 401 and 403 errors on any page (Calendar, AR, AP, etc.) and shows the amber reconnect banner globally, not just on one page.",
  },
  {
    q: "Why are some bills not showing up in the portal?",
    a: "Check that the bill's row is within the data range (e.g. Ruby's: A5:S5004). Rows outside that range are ignored. Also verify the Due Date column has a valid date — rows with blank due dates may be filtered out by the bucket logic.",
  },
  {
    q: "Can multiple people use the portal at the same time?",
    a: "Yes. The portal uses BroadcastChannel to keep browser tabs in sync — when one tab completes a live data pull, all other open tabs on the same machine automatically refresh from the updated cache within seconds. Across different machines, the source of truth is always Google Sheets, so a manual Sync on any machine picks up the latest data. If two people edit the same bill simultaneously, the last write wins in the sheet. Use the Activity Log (⚙️ → Portal Logs) to see what was changed and when.",
  },
  {
    q: "How do I clear the portal cache if something looks wrong?",
    a: "Go to ⚙️ → Settings & Data Sync and use the clear cache option there. You can also clear the Drive link cache specifically from ⚙️ → Service Limits & Usage (the 'Clear' button on the Drive Link Cache card). In an emergency (page won't load), the Error screen has a 'Clear cache & reload' button. Clearing cache resets local state but does not affect your Google Sheets data.",
  },
  {
    q: "How do I use the PDF Data Extractor?",
    a: "Go to the PDF Data Extractor page from the sidebar. Upload one or more PDFs (financial documents, reports, invoices, or timesheets) — you can upload from your device OR click the 'Google Drive' tab to pick files directly from your Drive without downloading them first. Gemini AI automatically scans each file and extracts all tables and text. Choose an extraction mode — Auto, Tables Only, Text Only, or Key-Value — before or after upload. Review the extracted sections in the panel on the right; you can rename or delete individual sections. When ready, export everything as CSV, XLSX (Excel), or DOCX (Word) using the export buttons at the top.",
  },
  {
    q: "How does the AI Invoice Scanner work?",
    a: "On the AR / Invoices page, click 'Add Invoice' and then choose 'Scan with AI'. Upload a photo or PDF of the invoice. Gemini AI reads all fields — vendor, amount, due date, invoice number, etc. — and pre-fills the Add Invoice form automatically. Review every field and make any corrections, then click Save. Nothing is written until you confirm.",
  },
  {
    q: "How do I create a repeating calendar event?",
    a: "When adding a calendar event, fill in the title, date, category, description, urgency, and optional assignee. Then use the 'Repeat' dropdown to choose a recurrence: Does not repeat, Daily, Weekly, Monthly, or Annually. When any repeat option other than 'Does not repeat' is selected, an 'Occurrences' field appears (2–52) — set how many total events to create. For example, Weekly + 4 occurrences creates 4 events spaced 7 days apart. Each occurrence is written as a separate row in the Calendar Sheet. Assignee info and color are stored in their own columns (not in the event title). After saving, the calendar reloads from the sheet so all occurrences show with the correct sheetRow for done-sync.",
  },
  {
    q: "How do I use the Payables Calendar?",
    a: "The Payables Calendar (sidebar: Payables Calendar, under Accounts Payables) shows all AP bills spread across a 7-day Monday–Sunday grid for the selected week. Each bill appears as a card in the column matching its due date, with a colored left-accent bar and entity badge: Ruby's (pink), MSDx (teal), and TI sub-entities — 4G, 4YR, E1, Corner, or TI — in blue. Unpaid past-due bills are highlighted in red; paid bills are dimmed. Navigate weeks with the ← → arrows or jump back to the current week with 'This Week'. A day-total footer shows the unpaid subtotal per day, and the bottom bar breaks totals by entity. Use the entity filter pills in the page header (ALL / Ruby's / TI / MSDx) to narrow the view. The layout is screenshot-friendly for weekly review meetings.",
  },
  {
    q: "How does the AI Bill Scanner work?",
    a: "On the AP / Bills page, click 'Add Bill' → 'Scan with AI'. Upload a photo, scanned PDF, or digital PDF of the bill. Gemini AI extracts vendor, amount, due date, and other fields. The scanned vendor name is fuzzy-matched to the closest existing vendor in your bill history — so category, description, and sub-company fields auto-populate from the matched vendor's prior bill. Review all pre-filled fields, add your own remarks if needed, and click Save to confirm.",
  },
  {
    q: "How does the AI Timesheet Scanner work?",
    a: "On the 4YR Payroll page, open 'Add Record' and use the 'Scan Timesheet' panel. Upload a photo or PDF of the timesheet. Gemini AI extracts employee name, job location, and per-day hours (clock in, clock out, total hours). Each day is shown as a pill — click a day to pre-fill the form. Employee name and job location are fuzzy-matched to the closest existing entry to handle OCR discrepancies. For multi-day scans, the modal stays open after each entry is saved so you can log every day. To close with scan data loaded, click × or Cancel — a confirmation dialog will prompt you to verify all required entries have been logged before discarding the scan.",
  },
  {
    q: "How do I track bank statements?",
    a: "Open the Bank Statements Tracker from the sidebar. The page has two sections: a collapsible Legacy Entries section (frozen — pre-redesign records only, collapsed by default, never auto-touched; surface it manually via the filters for historic lookup) and the main Statement Tracker below it, which is where all current activity happens. As soon as a bank's Cut-Off Date is filled in on the reference table (the account list in columns N–T of the Bank Statements Data sheet tab), the portal automatically creates that bank's Statement Tracker entry 2 days BEFORE the Cut-Off Date (Philippine time): the Statement Date runs from the previous cut-off + 1 day to the cut-off, e.g. a cut-off on the 28th creates the entry on the 26th. A cut-off that has already passed this month with no entry yet is created right away. It never creates a duplicate for the same bank/entity/cut-off month. If you CHANGE a bank's Cut-Off Date, its not-downloaded entries for the old date are marked 'OLD DUE DATE …' in column K of the Bank Statements Data tab and hidden in the portal (never deleted, never re-created); downloaded entries are history and are left alone. Not-downloaded entries whose due date is still more than 2 days away are marked 'WAITING until <date>' in column K and hidden, and reappear on their own 2 days before the due date. The check runs whenever anyone loads the portal while signed in, at most once every 5 minutes, and the first run each Saturday (Philippine time) re-checks the whole sheet; there is no timer, so if nobody opens the portal the work happens the next time it is opened. The 'Due next week' line on the Bank Statements page lists the banks due in the coming Mon–Sun. To un-hide a row yourself, clear its column K cell. The Statement Date on each auto-generated entry is the previous cut-off + 1 day through the current cut-off (e.g. cut-off on the 28th → 'Jul 29 – Aug 28'), not a plain calendar month. Use the Month, Bank, and Entity filters at the top to narrow down entries across both sections. Pending entries appear first (sorted A–Z by bank), followed by downloaded entries (sorted by entity). To order the Statement Tracker by Cut-Off Date, use the 'Sort' dropdown at the top (Default / Cut-Off Date: earliest first / Cut-Off Date: latest first) or click the 'Cut-Off Date' column header (click again to reverse, a third time to clear); your choice is remembered in this browser. Click 'Mark Downloaded' on any entry once you've retrieved and filed the statement. Use 'Add Entry' to manually log a statement — the old 'Generate Monthly' batch button was removed (it created duplicate coverage for banks already handled by Cut-Off Date auto-generation).",
  },
  {
    q: "How does the Email Invoice Scanner work?",
    a: "The Email Invoice Scanner scans your Gmail inbox for financial emails. Found emails appear in a review queue; nothing is saved automatically. For each email you can create a Bill or Invoice: Gemini AI scans any PDF attachment and extracts vendor, amount, due date, invoice number, and description. The scanned vendor name is fuzzy-matched to your closest existing vendor in bill history — so category, entity, and description auto-populate from the matched vendor. The email's Gmail link is automatically placed in the Remarks field so you can trace the bill back to its source. Review all pre-filled fields in the AP/AR form, then save to confirm.",
  },
  {
    q: "What is Gemini AI used for in the portal?",
    a: "Gemini AI powers all of the AI scanning features: bill scanner, invoice scanner, timesheet scanner, PDF data extractor, and email invoice scanner. No setup is needed on your end — the portal uses a server-side API key stored securely in the Render environment. The portal tries Gemini 2.5 Flash first (fastest), then falls back to 2.5 Flash-Lite, 2.5 Pro, 2.0 Flash, and 1.5 Flash if quota is exhausted. You can check current API status and usage on the Service Limits & Usage page.",
  },
  {
    q: "Why is the Email Invoice Scanner 'Scan' button greyed out after connecting?",
    a: "The Connect Inbox button requests both Gmail read and userinfo.email scopes. If the connection appears to succeed but the Scan button stays disabled, try clicking 'Connect Inbox' again to re-authorize with the correct scopes. This is fixed in the latest version — connecting should now correctly unlock the Scan button.",
  },
  {
    q: "Why does 'Connect Inbox' fail with an origin error on the Email Scanner?",
    a: "Google Identity Services requires the page's exact origin (e.g. https://financeops-portal.onrender.com) to be listed as an Authorized JavaScript Origin on the OAuth 2.0 Client ID in Google Cloud Console → APIs & Services → Credentials. Add the Render URL there, wait 1–5 minutes for it to propagate, then retry. This is separate from adding an authorized redirect URI.",
  },
  {
    q: "Why does Gmail scanning fail with 'Gmail API not enabled'?",
    a: "The Gmail API must be explicitly enabled in the GCP project. Go to console.developers.google.com/apis/api/gmail.googleapis.com/overview?project=982066512597 and click Enable. The change takes effect within 1–2 minutes. This is a one-time setup step.",
  },
  {
    q: "Where are portal login and activity logs stored?",
    a: "All logs are written to a single shared Google Sheet: '⛔ DO NOT DELETE — FinanceOps Portal Logs' (ID: 19ColN3UOnuGbk1CkHtZswxPZf7oj7Zs2pKaqmGlN4m8). Every sign-in is recorded in the Login History tab (timestamp, email, device, IP, location). Every portal action (add, edit, delete, scan) is recorded in the Activity Log tab. You can view and filter logs from the Portal Logs page (⚙️ → Portal Logs).",
  },
  {
    q: "What is the Workspace / Member Workspace?",
    a: "The Workspace section in the sidebar has four areas: Tools & sheets (internal tools like Receipt Renamer, PDF Extractor), Platforms (external SaaS links), Drive Folders (Google Drive shortcuts), and Automations (the Python automation runner). Member Workspaces (Norlan, Micah, Monica) are personal areas for each team member.",
  },
  {
    q: "What is the Automation Runner and how do I use it?",
    a: "The Automation Runner is a background server (hosted on Render) that runs Python scripts on your behalf — headlessly, no computer required. It logs into Toast, QuickBooks, Amazon, etc. using browser cookies you upload, and pastes results directly into Google Sheets.\n\nTo use it:\n1. Install Cookie-Editor or EditThisCookie in Brave/Chrome.\n2. Log in to the target site (e.g. toasttab.com, quickbooks.intuit.com).\n3. Open Cookie-Editor → Export as JSON → save the file.\n4. In the Automations page, scroll to Cookie Sync, pick the matching profile, upload the JSON.\n5. Click Run on a script card and watch the live log.\n\nCookie profiles: 'toasttab' (Ruby's Toast Recon + FTA), 'quickbooks' (QBO Report), 'amazon' (CPRO Report).\n\nNote: The runner sleeps after 15 minutes of inactivity on the free Render tier. The first load takes ~30 seconds to wake up — the banner shows 'waking up' during that time. Cookies expire periodically; if a script fails with an auth error, re-export and re-upload cookies for that profile.",
  },
  {
    q: "Why does the portal paint data instantly before the Google sync finishes?",
    a: "The portal uses a localStorage cache ('financeops_data_cache_v2') with a 20-minute TTL. On every load it paints your last session's data immediately while the live Google Sheets pull runs in the background. Once the live pull finishes, the display updates automatically. If the live pull fails, a red toast appears with a 'Sync' prompt — your cached data is still shown.",
  },
  {
    q: "How do bill copy links (View Bill Copy) work?",
    a: "Bill copy Drive URLs are stored permanently in the Google Sheet: column AM for Ruby's Bills and column AA for TI and MSDx Bills. When you upload a bill copy via the 📎 icon on a bill card, the file is saved to the Bills Root folder in Drive and its URL is written immediately to the correct column in the sheet. On every Pull All (or auto-pull after sign-in), the portal reads these columns and shows the 'View Bill Copy' button. Google Sheets is always the source of truth — if you delete the URL from the sheet and do a Pull All, the link disappears from the portal permanently.",
  },
  {
    q: "I deleted a bill copy link from the sheet but it keeps coming back — why?",
    a: "This was a bug in an earlier version where a hardcoded list (KNOWN_DRIVE_FILES) and stale localStorage cache were re-applying deleted links after every Pull All. Both have been removed. If a link reappears now, check that (a) the cell in column AM / AA is truly empty in the sheet (not just visually cleared), and (b) you did a full Pull All after clearing it. The portal no longer writes bill copy URLs back to the sheet on its own — they only come from the sheet.",
  },
  {
    q: "Why does the portal automatically sync all data right after I log in?",
    a: "After you sign in with Google, the portal waits 1 second for the OAuth token to settle and then automatically runs a full Pull All — fetching all AP bills, banks, loans, AR, calendar, and notes from Google Sheets. This means you always see fresh, live data immediately after login without having to click the Sync button manually.",
  },
  {
    q: "What happens if the live data pull fails on startup?",
    a: "The portal retries once after 3 seconds. If both attempts fail, a red error toast appears at the bottom: 'Live data refresh failed — showing cached data. Click Sync to retry.' Your data from the last successful session is still displayed. Click the Sync button in the Data Sync page or any page header to retry manually.",
  },
  {
    q: "Are my sheet mapping customizations saved if the server restarts?",
    a: "Yes. Sheet mapping changes are now written to a '_config' tab in the shared FinanceOps Portal Logs Google Sheet (ID: 19ColN3UOnuGbk1CkHtZswxPZf7oj7Zs2pKaqmGlN4m8) in addition to the server. On every startup, the portal reads this config tab so all users — across all devices — see the latest mappings. Render server restarts no longer lose your customizations.",
  },
  {
    q: "What is the Portal Health Audit?",
    a: "Every 48 hours, the portal automatically runs a background health check after your data loads. It scans for: unpaid bills overdue >60 days, bank accounts with negative balances, loan payments past due, AR overdue >90 days, sync errors, data freshness, and improvement opportunities. Findings appear in a modal sorted by severity (Critical → Warning → Improvement) with a one-click link to the affected page. Dismiss closes it for 48 hours. The next audit timestamp is stored in localStorage.",
  },
  {
    q: "What happens to activity log entries when I'm not connected to Google?",
    a: "If no OAuth token is available when you take an action, the log entry is queued in localStorage ('financeops_pending_logs', max 50 entries). A subtle amber toast notifies you once every 2 minutes while entries are pending. When you reconnect Google Sheets, the queue is automatically flushed to the shared Activity Log tab in the portal logs sheet — no manual action needed. You can also view the queue size on the Service Limits & Usage page (Pending Log Queue card).",
  },
  {
    q: "How do I monitor browser storage usage?",
    a: "Go to ⚙️ → Service Limits & Usage. The live metrics cards show: total localStorage used (vs 5MB limit), Drive link cache (count and size of cached bill Drive URLs with a Clear button), and Pending Log Queue (entries waiting to sync). Snapshots are taken every 2 hours when the page is open — compare up to 12 checkpoints to track growth over time.",
  },
  {
    q: "Are GAS dashboard URLs (CurcuminPRO, Ziglar, 4YR, MSDx) shared across all users?",
    a: "Yes. GAS dashboard URL changes are written to the shared '_config' tab in the portal logs sheet, so all users on all devices see the same URLs immediately. The portal merges config-sheet values with your browser's saved URLs — it only applies non-empty values from the config sheet, so a portal load never wipes a URL you already set. Previously, loading the portal could overwrite valid saved URLs with empty strings from the config sheet.",
  },
  {
    q: "Why does my CC Expenses CSV upload show wrong data or no data?",
    a: "Some banks and QuickBooks export CSV files with a UTF-8 BOM (byte-order mark) at the very start of the file. The portal now automatically strips the BOM before parsing, so uploads from these sources should work correctly. If you still see parsing issues, check that the file is saved as UTF-8 (not UTF-16 or ANSI) and that the first row is the header row.",
  },
  {
    q: "How do I add or remove credit card accounts from the CC Expenses filter?",
    a: "Click the 'Manage Cards' button in the top-right of the CC Expenses page. A panel expands showing all currently active account patterns as removable chips. To remove a card, click the × on its chip. To add a new card, enter a pattern (e.g. 'x5074' or 'AMEX') and an optional label, then click Add. Patterns match case-insensitively against the Account column in your CSV — only rows whose Account field contains a matching pattern are included in the CC Expenses view. The list is saved in your browser (localStorage) and changes take effect immediately without needing to re-upload data.",
  },
  {
    q: "How does the 'Filter Week:' dropdown on the CC Expense Dashboard work?",
    a: "The Dashboard tab has a 'Filter Week:' dropdown in cell I3 (top row, after the date range). Selecting a week filters all KPIs (Total Expenses, Transactions) and the per-company amounts to show only that week's CC transactions. The dropdown lists every week between the oldest and newest transaction, including weeks with $0 activity. Select 'All Weeks' to return to the full YTD view. The filter works by matching the selected week label against column L (Week) in the Raw Data tab — column L is populated automatically when you sync the sheet from the portal.",
  },
  {
    q: "Where does the CC Expense page get its data when I first open it?",
    a: "The CC Expense page now auto-loads directly from the CC source Google Sheet (Raw Data tab) every time you open it — no manual pull needed. Whatever data was last uploaded to the sheet is what you see. When you upload a new CSV file and confirm, the portal loads it locally AND writes it to the source sheet, so the next time anyone opens the page they will see the latest data. If you are not signed in, the page falls back to any data saved in your browser's local storage.",
  },
  {
    q: "Why does a bill card show 'Fixed' (or the wrong Recurring / Debit type) when the sheet says Estimate?",
    a: "The Frequency, Debit Type and Amount Type chips on a bill card come from the vendor's row on the Metadata tab, and the Metadata tab has a separate list for each company (Ruby's, TI, MSDx). The same vendor name can have different settings in each list: Payroll is Estimate for Ruby's but Fixed Amount for TI and MSDx. The portal now reads the list that matches the bill's own tab (fixed Dec 2026; before that it used one shared list, so the last company's setting won and Ruby's Payroll showed Fixed). 'Fixed Amount' in the sheet counts as Fixed. If a vendor is not in its own company's list, the chip shows 'Not set' (or falls back to the first list that has the vendor). To change a vendor's type, edit its row in that company's section of the Metadata tab.",
  },
  {
    q: "How are the vendors sorted in the Payables cards (Past Due, This Week, Paid...)?",
    a: "Vendors are grouped under each company, one row per vendor, and the Due column shows the vendor's newest due date. Past Due sorts by that same date, newest on top, so the least overdue vendor is first and the Due column reads in order (it used to sort by the earliest date while showing the newest, which looked unsorted). This Week, Next Week and Rest of Month sort by that same date, oldest to newest (soonest first). Rest of Year and On Hold put the vendor with the soonest due bill first. The Paid tab puts the most recently paid vendor first. Inside a vendor, bills are listed newest first.",
  },
  {
    q: "Do the Payables totals count partial payments?",
    a: "Yes. Every total of money still owed uses the remaining balance (original amount less partial payments): the column headers, the company headers inside each column, the Summary KPI company cards and the Aging Report. Before Dec 2026 the company headers, the Summary KPI company cards and the Aging Report added the original amounts, so they could be higher than the column total above them. The Paid tab shows the full paid amounts.",
  },
  {
    q: "Why do TI sub-entity bills (4G, 4YR, E1, Corner) appear in a separate 'TI Bills' bucket on the AP page?",
    a: "They no longer should. A previous version routed any negative-amount TI bill to a separate 'TI Bills' bucket regardless of its sub-entity. This has been fixed — negative-amount bills (credits, refunds) now go to their correct sub-entity bucket (4G, 4YR, E1, Corner, or TI) just like any other bill.",
  },
  {
    q: "How do I use the Report Tracker, step by step?",
    a: "1) Open it from the sidebar: Workspace → Report Tracker. The (i) 'How it works' button at the top of the page shows a short guide. 2) Look at the four cards (FTA Weekly, CPRO Weekly, CPRO Monthly, Toast Recon). Each card is one run of one report for one period, with a status badge and a due-by time in Philippine Time. 3) After you run a script, press 'Refresh checks' (or wait: it re-checks about every 10 minutes). The AUTO rows turn green when the tab / invoice / Ad Spend / payouts are found, and are then remembered and not re-read. 4) Tick the manual boxes yourself as you finish each step (Slack messages, email to Mark, approval, sending to the client, Website & Storage and Brand Payout sheets, the CPRO dashboard check, informing Micah or Tonie). Each tick is saved to the Report Tracker sheet immediately; if saving fails the box un-ticks and a red message tells you. 5) When every step is done the badge becomes '✓ Done'. 6) When the next run's window opens (FTA Tue 5 PM, CPRO Weekly Mon 5 PM, CPRO Monthly the 3rd, Toast Recon the 4th, all PHT) you automatically get a fresh card with every step unticked; nothing needs resetting. 7) To look back, open the 'History' section at the bottom of the page: it lists past runs of each report since June 2026 (the weekly reports fold by month, the latest month open) with how many steps were recorded (Done / Partly done / No report due / No record; runs from before the tracker existed show 'No record'). A week with nothing to run, such as an FTA school break, is marked 'No report due' with the 'No report this week (school break)' button on the FTA card (Undo is one click). For the raw rows, click 'Open Source Sheet': the Checks tab has one row per report, period and step (done, who, when) and the Log tab records every tick and untick. 8) Weekends: there is no work on weekends. If the 3rd (CPRO Monthly) or the 4th (Toast Recon) falls on a Saturday or Sunday, or a deadline does, the card shows an amber 'Weekend' note and the run moves to the following Monday; the card shows as Upcoming, never Overdue, until then. The nightly Slack check follows the same rule. 9) Order of steps: steps are done in order, so if a later step is done (ticked, or confirmed automatically), the earlier ones are shown as done too, with a note 'a later step is done'. Untick one to override it. On CPRO Monthly, Ad Spend, Website & Storage and Brand Payout can be done in any order, so they do not imply each other (the dashboard check does imply all three). 10) The Tebra Claims Report card was removed from the Report Tracker (Dec 2026); it is no longer tracked, and the Month-End Close card no longer has an MSDx row. Shamrock Recon (Ruby's, manual) is a card that opens on the 2nd of each month for the PREVIOUS month (Shamrock cut-off is the 1st to the 30th) and is due the 4th (a weekend start or deadline moves to Monday). Step 1: with the VPN on, log in to the Shamrock billing portal (login in LastPass), go to Transaction History > View All Transactions, set the previous month's 1st to 30th, tick ONLY Invoice and Credit, click Search Date, then Export List. Step 2: append the data from both exported files to the Raw tab of the Shamrock Recon sheet. Step 3: inform Micah on Slack (ticked by hand). You can tick both boxes by hand. The Raw tab step also turns done by itself when the Raw tab holds Invoice or Credit rows dated in that month (column A = Transaction Date, column B = Type; Payment rows and other months do not count), and the export step then counts as done too; an untick of yours always wins. It shows Overdue after the 4th if either is open. The Month-End Close card has a Ruby's row for it. Toast Payroll Audit (Ruby's, manual) is a card for each bi-weekly pay period. Toast names a pay period by its Friday check date (every 14 days: Nov 6, Nov 20, Dec 4, Dec 18...), and the card is due 1 day after that date (Overdue after it if any step is open); it opens the Monday of that week. Steps: 1) download the Per Pay Period Employee Payroll Audit Report from Toast (Payroll > Reports > Standard; pick that one pay period and tick all four Include boxes; the file holds SSNs and birth dates, never share it), 2) add it to the top of the raw tab of the Toast Payroll Audit sheet (ticks by itself when raw column B has rows with that check date), 3) verify (check row all green TRUE, row count and Gross total match), 4) delete the temporary 'import' tab (ticks by itself once the pay period is in raw and no tab is named import), 5) inform Micah on Slack. Code reads only raw column B (check dates) and the tab names, nothing with personal data. Your tick or untick always wins. The Month-End Close card has a Ruby's row for it that needs EVERY bi-weekly pay period dated in the month done (e.g. the October close needs Oct 9 and Oct 23; the November close needs Nov 6 and Nov 20), the same way the weekly FTA and CPRO rows work; a period with nothing to run can be marked 'no report due'. 11) CPRO steps checked from the sheets: Weekly 'sheet checked' turns done when the week's tab total on the Amazon Sales Report matches CPRO Sales All Time; 'dashboard' when the week's row with figures is on the Hub Stats tab. Monthly 'Website & Storage' turns done when the month's Web and Storage tabs exist and are filled; 'Brand Payout' when the Payout Summary has the Website Sales and Storage Fee rows for that month; 'dashboard' when all of those are in place. Your tick always counts and an untick wins. 12) FTA email drafts: once Monica's invoice arrives, a draft to Mark appears in Gmail (finances@marktimm.com) and the pop-up says so; after Mark replies 'approved', the draft to the client appears and the pop-up says so. Drafts are never sent for you and have no attachment: attach the invoice and send. The steps tick themselves when the emails are sent and when Mark approves. 13) Reminder pop-up: for Norlan only, while the portal is open, a pop-up (shown top-right under the header, so it never covers Calc or Notes) lists every report with steps still pending (Overdue first) and your open tasks and reminders. Buttons: Open Report Tracker, Remind me in 1 hour, Dismiss for today (until 6 AM PHT). It only reads; it never changes anything. 14) Month-End Close card (blue): it covers the PREVIOUS month's numbers. The September close opens Oct 1 and is due Oct 7; the October close opens Nov 1 and is due Nov 7 (PHT; a weekend deadline moves to Monday). The card is a checklist in sections: Ruby's (Toast Recon script and Micah told, Shamrock Recon and Micah told, every bi-weekly Toast Payroll Audit, plus every weekly FTA report), CPRO (the monthly steps, plus every weekly CPRO report), General (bank statements) and Close (Final review and close). Most rows tick themselves by following the other cards; a row never needs ticking twice. How the weekly rows count: FTA = the Mondays inside the month (a week marked school break counts as done); CPRO Weekly = the reports whose Sun to Sat week ends inside the month (September: the runs of Sep 7, 14, 21, 28). Each of those rows shows 'x of y weekly reports done' and turns done only when all of them are. Bank statements: every statement with a cut-off date in the month must be marked downloaded on the Bank Statements page (E1, 4G and 4YR are not counted); if nothing is tracked for the month it says it can't tell instead of turning red. Final review and close is yours to tick; it counts every earlier row as done, so use it once you have checked the open ones (for example weeks from before the tracker existed). The pop-up lists only this card's own open rows (bank, final); the others show under their own cards. Every card also has a progress bar (x of y done), and the report dates, including the close, are added to the portal calendar by themselves. 15) Use 'Tasks & Reminders' at the bottom for anything else. Report due dates (including the close) are added to this browser's portal calendar automatically a few seconds after the page opens; the button shows how many are waiting.",
  },
  {
    q: "What do the Report Tracker statuses mean (Due, In Progress, Overdue, Not tracked, Can't tell)?",
    a: "Upcoming = the window has not opened. Due = the window is open or the script output is not there yet. In Progress = the script output landed but follow-up steps are open. Overdue = past the deadline and something is genuinely missing (an automatic step not found, or manual tracking started but not finished). ✓ Done = every step is ticked or confirmed. Not tracked = the script output landed but no manual box was ever recorded for that run (typical for runs from before the tracker existed). Can't tell = Google could not be read at that moment; it retries by itself (about a minute later, up to 3 tries, then every 10 minutes) and never turns a report red because of a failed read.",
  },
  {
    q: "What is 'AUTO-FOUND' on a Report Tracker step, and how do I undo it?",
    a: "When the nightly Slack check is switched on (see the 'Report Tracker — Slack check' instructions file), it looks in the chats you chose, only inside that report's time window, for proof that a Slack step was done. A clear match is written to the Checks tab and shows as a green AUTO-FOUND tick with the evidence: who, what (file name or 'image attached') and when, never message text. Something it saw but would not tick for you shows as an amber 'needs your review' or 'not clear' note. To undo any of it, click the box to untick: your change replaces the row and the job will never re-tick it.",
  },
  {
    q: "What is the Report Tracker and where does its data live?",
    a: "Report Tracker (sidebar → Workspace → Report Tracker) shows your recurring reports — FTA Weekly (Tue 5–7 PM PHT), CPRO Weekly (Mon 5–7 PM PHT, ready before 7 PM), CPRO Monthly (3rd, deadline the 6th) and Toast Recon (4th/5th) — with their due windows, a status badge (Upcoming / Due / In Progress / Overdue / Done — or 'Not tracked' for a past cycle whose script output landed but whose manual boxes were never recorded here) and a step list. Every manual checkbox and every task is saved to the shared Google Sheet 'FinanceOps Report Tracker (Portal Data)' (tabs: Checks, Tasks, Log) the moment you click — the sheet is the source of truth, nothing is kept only in the browser. If a save fails the change is undone and a red toast tells you. Use 'Open Source Sheet' (button on the page, or ⋯ → Open Source Sheet in the header) to open it.",
  },
  {
    q: "How does Report Tracker know a report is done?",
    a: "AUTO rows are read (never written) from your report sheets and Drive: FTA = a tab named for that Monday on the Feeding the Athletes sheet, plus a new 'USU 2026.00NN.pdf' in Drive → Invoices → USU; CPRO weekly/monthly = a tab like '09/20-09/26' or 'SEPTEMBER 1-30,2026' on the CPRO Amazon Sales report and the period's date range (for example '10/04/2026-10/10/2026') listed with a total on CPRO Sales All Time (the edit time does not matter, so an early run is fine); CPRO monthly Ad Spend = the month's 'Amazon' cell on the Ad Spend sheet is above $0.00; Toast Recon = the Toast Data tab's latest settled date reaches month-end. Slack steps (Monica, Tonie, Micah), email-to-Mark steps and the CPRO dashboard check can't be seen by the portal, so those are manual checkboxes. Once an AUTO step is confirmed it is saved to the Checks tab of the tracker sheet (as an 'auto:' row) and never re-read; a fully confirmed report costs no reads. Open steps are re-checked when you open the page (about 6 seconds after it loads), on Refresh checks, and every 10 minutes. If Google is busy the step shows a grey 'Couldn't check just now' note and retries by itself about a minute later (3 tries) — a failed read never turns a report red. All times are Philippine Time (UTC+8).",
  },
  {
    q: "What does 'Add due dates to calendar' do on Report Tracker?",
    a: "It adds each report's run window (and the CPRO monthly deadline on the 6th) to the portal's local calendar as task events, skipping any that already exist (matched by title + date). If it reports adding fewer than expected, press it again to add the rest. Per the portal rule, local calendar events live in this browser's localStorage only — they are not written to a sheet.",
  },
  {
    q: "What does the Integration Test check?",
    a: "The Portal Integration Test (⚙️ → Settings & Data Sync → 'Run Integration Test') runs 8 server-side checks in real time: (1) server data is loaded, (2) AP bills exist, (3) AP bills span multiple entities, (4) bills have required fields, (5) bank accounts loaded, (6) loans loaded, (7) AR items loaded, (8) last sync timestamp present. Each check shows a green ✅ or red ✗ with a detail note. No OAuth token required — the server checks its own cached data. Use this after a deploy or after making config changes to confirm everything loaded correctly.",
  },
];

/* ── How-To data ──────────────────────────────────────────────────────── */
export const HOWTOS = [
  {
    title: "Ask Calc, the portal assistant",
    steps: [
      "Who has Calc: Calc is shown only to people an admin has switched on, so most of the team will not see it yet. If you have it, you'll see the Calc button at the bottom-right of every page. Admins add or remove people (and flip them on or off) from the sidebar gear → 'Calc access…'; changes are saved in the shared settings sheet and take effect the next time that person loads the portal. If the list can't be read, only admins get Calc.",
      "Thinking questions: Calc can reason over your data, not just look things up — e.g. 'can we cover everything due this week?', 'which vendor did we pay the most this year?', 'what should I pay first?', 'are we spending more than last month?', 'when are bank statements generated?', 'which 2 bills from MSDx total 1347.22?' (it searches every combination of bills for the exact amount, even when the AI is busy), 'what bills were added today?' (it reads the portal's Activity Log for bills added through the portal, with who and when, and shows the newest rows in each bill sheet; bills typed straight into the sheet or added by the email automation have no timestamp, so Calc can only point to them by their position at the bottom of the sheet). It fetches what it needs (it may take a second round of lookups), does the arithmetic itself, tells you what it concluded and why, and says what it assumed. Every dollar figure and percentage in its answer is checked against your data (or simple arithmetic on it); if one can't be traced it fixes it or falls back to the plain lookup. General finance questions it answers from general knowledge, labelled as such.",
      "Calc's moods: it leans in and reads along while you type, tilts its head when you pause, scratches its chin on a hard question, types your answer with both hands, looks worried over bad news (a shortfall, overdue bills), happy over good news, stern if a message is rude or asks it to bend the numbers, confused by gibberish, and dozes off if you leave the chat open and walk away. Its eyes follow your cursor.",
      "Your own switch: people who have Calc can hide or show it for themselves on that browser with the 'Calc assistant' switch in the sidebar gear menu. Turning it off does not delete your saved chats.",
      "Click Calc, the calculator mascot at the bottom-right of any page, to open the chat. Press Esc or the X to close it.",
      "Ask in plain language, e.g. 'How much do we owe Alsco this week?', 'What's overdue for TI?', 'Any statements to download?', 'How much cash do we have?', 'What's on the calendar today?', 'Where do I log in to Gusto?', 'How many hours did Ana work last week?', 'What was 4YR payroll this week?' or 'How do I record a partial payment?'",
      "Calc leads with the total and the key takeaways, and only lists individual bills when you ask ('list them'). The quick buttons under the greeting answer instantly without waiting on the AI.",
      "The first time you open Calc each day it greets you with a daily briefing: overdue bills, what's due this week, statements to download, cash, today's calendar and open notes. Type 'briefing' any time to get it again.",
      "Calc reads the portal's sheet-synced data and names the source and the last-synced time under every answer. If a number looks stale, run Pull All first.",
      "Calc is read-only for now: it cannot add, edit or delete anything. Amounts use the same remaining-balance rule as the AP page, so partial payments are already subtracted.",
      "4YR payroll answers are read live from the 4YR payroll sheet with your own Google access (so you must be signed in and have access to that sheet), using the same rules as the 4YR Payroll page: hours and totals are summed per entry, deductions are negative, and weeks run as listed in the master list. Your chats are private: they are saved only in your own browser, tied to your account, never stored on a server and never visible to anyone else. They are wiped when you sign out. Use the clock icon to reopen or delete past chats, and the + icon to start a new one.",
      "If the AI is busy or unavailable, Calc retries once, then still answers common questions (cash vs bills, what we paid a vendor in a month, bills due on a date, monthly breakdowns, exact-total searches) with a plain lookup and says why (rate limit, overloaded, timed out). You must be signed in with Google to chat.",
    ],
  },
  {
    title: "Upload or View a Bill Copy",
    steps: [
      "Find the bill on the AP page and open it (click the bill card to expand).",
      "Click the 📎 (paperclip / upload) icon on the bill card.",
      "Select the bill copy image or PDF from your device.",
      "The file is uploaded to the Bills Root folder in Google Drive, organized by entity and vendor. The Drive URL is written automatically to column AM (Ruby's) or column AA (TI/MSDx) in the sheet.",
      "After upload the 'View Bill Copy' button appears on the bill card. Click it to open the file in Drive.",
      "To view an already-uploaded copy: click 'View Bill Copy' on any bill that has one. If the button is missing after a Pull All, check that column AM/AA in the sheet has the correct Drive URL for that row.",
      "To remove a bill copy link: clear the cell in column AM/AA in the sheet directly, then do a Pull All. The portal reads the sheet as the single source of truth — clearing the cell removes the link.",
    ],
  },
  {
    title: "Mark a Bill as Paid",
    steps: [
      "Go to the AP page and find the bill (use search or filter by entity).",
      "Click the green 'Mark Paid' button on the bill card.",
      "A date picker will appear — select the payment date and confirm.",
      "The bill immediately moves to the Paid section and the change is written to the Google Sheet.",
    ],
  },
  {
    title: "Add Many Bills at Once from a List (Scan Multiple)",
    steps: [
      "On the AP page click '+ Add Bill', then click 'Have a list of many bills? Scan multiple at once →' under the single-bill scan box.",
      "Drop or choose ONE image or PDF that contains the whole list — a vendor statement, an invoice register, or a screenshot of a spreadsheet of invoices. Long lists can take up to a minute to read.",
      "A review table opens with one row per bill found: vendor, invoice #, issue date, due date, amount, sheet, and a Paid? checkbox. Every cell is editable — fix anything the scan got wrong.",
      "Rows whose vendor + invoice # already exist in the portal (or appear twice in the scan) are flagged 'Possible duplicate' and UNCHECKED by default, so re-scanning the same list doesn't double-add. Re-check a row only if it really is a new bill.",
      "A row needs a vendor and an amount to be added. 'Paid?' is only pre-checked when the document itself visibly marks that row paid.",
      "Click 'Add N bills'. All selected bills are saved to the portal and written to the Google Sheet in one batch (one write per entity tab). The scanned file is not attached to the individual bills — attach bill copies afterward with the 📎 icon if needed.",
    ],
  },
  {
    title: "Rename a Vendor in CC Expenses",
    steps: [
      "Open CC Expenses (Weekly or YTD tab) and hover a vendor name — a small pencil icon appears next to it (always visible on mobile). Click it.",
      "Type the new name and press Enter to save, or Esc to cancel. Clicking away also saves.",
      "In the Weekly tab you can also click a vendor to open its transactions popup and rename it there: click the pencil next to the popup title (renames the whole vendor), or click the Name cell of a transaction row (renames that bank-feed name — every transaction with the same name, in every week, shows the new one).",
      "The rename applies to that vendor in EVERY week and in YTD, not just the week you're looking at. It is written to the '_Vendor Map' tab of the CC Expenses source sheet (raw transaction name → display name), so it's shared with everyone and survives re-uploading the Raw Data CSV. Raw Data itself is never edited.",
      "The vendor's remarks and its drag/inline adjustments move with the new name automatically (CC Adjustments tab and the Weekly Breakdown rows are updated). Run 'Sync to Sheet' afterward to refresh the YTD/Vendor tabs of the report sheet.",
      "Renaming a vendor to a name another vendor already uses MERGES them — you'll be asked to confirm, and all their transactions are then combined under the existing name.",
      "If the sheet write fails you'll see an error and nothing changes on screen — the portal only updates after the sheet accepted the new name. 'Not signed in' also blocks it, since there'd be no way to save it.",
    ],
  },
  {
    title: "Choose the company for a 4YR Deduction or Adjustment",
    steps: [
      "On the 4YR Payroll page, click Add Record and set Record Type to Deduction or Non-Payroll / Adjustment.",
      "The Company field becomes a picker — choose 4YR or TI (or type another). Leave it blank to default to 4YR.",
      "Regular Payroll entries are unchanged: Company is still set automatically from Job / Location (TI for Timm Barn / Skating Rink, otherwise 4YR).",
      "The chosen company is written to the Company column of the raw sheet.",
    ],
  },
  {
    title: "Sort the 4YR Payroll Detail Log",
    steps: [
      "Open the 4YR Payroll page and switch to the Detail Log tab.",
      "Click a column header — Date, Name, Job, Hrs, Amount, or Remarks — to sort by it. A ▲ means ascending, ▼ descending; the faint ↕ marks columns you can sort.",
      "Click the same header again to flip the direction, and a third time to clear the sort and go back to the sheet's own row order.",
      "Rows with an empty Remarks cell always stay at the bottom when sorting by Remarks. Equal values fall back to date order.",
      "On mobile there are no column headers — use the 'Sort:' dropdown next to the record count instead.",
      "Sorting only changes how the list is displayed; it never changes the sheet, and the Payroll / Deduction / Non-Payroll filters still apply on top of it.",
    ],
  },
  {
    title: "Add a New Bill",
    steps: [
      "On the AP page, click the '+ Add Bill' button in the top-right header.",
      "Fill in the vendor name, amount, due date, entity, and category.",
      "Click Save — the bill is added to localStorage and appended to the correct entity tab in the sheet.",
    ],
  },
  {
    title: "Sync / Pull Live Data from Sheets",
    steps: [
      "After sign-in, the portal automatically runs a full Pull All within 1 second — you get live data from Google Sheets immediately without any manual step.",
      "To manually pull at any time: click the ⟳ Refresh button in any page header to re-fetch that module's data.",
      "For a full sync across all modules (including bill copy Drive links), go to ⚙️ → Settings & Data Sync and hit 'Pull Live from Sheets'.",
      "A toast notification will confirm success or report any partial failures.",
      "Bill copy Drive links are read from column AM (Ruby's) or column AA (TI/MSDx) on every Pull All — no separate step needed.",
    ],
  },
  {
    title: "Update a Bank Balance",
    steps: [
      "Go to Bank Balances → switch to Table View (top-right toggle).",
      "Click the ✏️ Edit (pencil) icon on the row you want to update.",
      "A popup modal appears showing the current balance — enter the new balance and click 'Save Balance' (or press Enter).",
      "The change writes immediately to the Google Sheet and the portal updates in real-time.",
      "The Yesterday column shows the balance before the last update.",
      "The Updated date moves only when the balance actually changes. If you save the same amount again, the old Updated date (and the old Yesterday) are kept and you see 'Balance unchanged'.",
      "ONCE a day, between 4:00pm and 6:00pm Philippine time (before balances are usually edited by hand in the evening), the balances are read from the sheet and each balance (col C) is copied into the Yesterday column (col D). Nothing else is written: not the balance, not the Updated date. Two things can do the copy: a cloud scheduled task (Claude, runs every day at 4:00pm Philippine time using the Google Sheets connection, so it needs no portal, sheet or browser to be open) and the portal server as a backup (it needs a Google sign-in from the last hour, so on its own it can miss a day). Whichever runs first writes the date in H1 and the other skips. The date of the last copy is kept in the sheet (cells G1:H1 of the Bank Balances tab) so a server restart or deploy cannot run a second copy the same day. A snapshot of the sheet's bank rows is saved server-side for 7 days before each copy. (Before Dec 16, 2026 the copy ran several times a night, wiped the Yesterday column and could revert balances edited that day.)",
    ],
  },
  {
    title: "Reconnect Google Sheets After Token Expiry",
    steps: [
      "Look for the amber 'Google Auth' toast at the bottom of the screen.",
      "Click 'Reconnect Google Sheets' inside the toast.",
      "Complete the Google sign-in flow in the popup.",
      "No login screen appears on page load — the portal opens directly to your cached data.",
      "All live sheet read/write operations (Pull All, balance updates, AR writes) require a valid Google token; they will fail silently until you reconnect.",
    ],
  },
  {
    title: "Re-order and Group Tools, Portals, Sheets, Platforms and Drive Folders",
    steps: [
      "Open Workspace > Tools & Sheets (also Platforms and Drive Folders).",
      "Drag a row (Tools, Portals, Sheets) or a card (Platforms, Drive Folders) by its grip handle and drop it on another one to change the order. The built-in tools stay pinned at the top of the Tools column. Your order is saved with the links (config sheet), so it stays after a refresh. Items you add later go to the end. Dragging is off while a search is active.",
      "To file a sheet under a company: click '+ Add Tool/Sheet' (or the pencil icon on an existing sheet), pick Type = Sheet, then choose a Company / Group (General, Ruby's, TI, MSDx, 4YR or '+ New group…' for your own heading). Once more than one group exists, the Sheets column shows a heading per group.",
      "To move a sheet to another group quickly, drag it onto a sheet in that group, or drop it on the group's heading. To remove a group, move or re-assign all its sheets to another group.",
    ],
  },
  {
    title: "Add a Note, Link, or Folder to a Member Workspace",
    steps: [
      "Open the member's workspace from the sidebar or Hub.",
      "Click '+ Add Item' in the top-right header.",
      "Choose the item type: Note, URL / Link, or Folder.",
      "Fill in the title, content/URL, and category — then click Save.",
      "Items appear grouped by type (Folders → Links → Notes) on the All Items tab. Folders and URLs / Links are sorted A-Z by default; Notes are sorted newest first (by date added).",
      "To put cards in your own order, drag a card by its grip handle and drop it on another card of the same kind (folder on folder, link on link, note on note). The order is saved to the 'Member Workspace' sheet tab (column sortOrder), so it stays after a refresh and on any browser. Items you add later go after your custom order (new notes go on top). While a search is active, cards can't be dragged.",
      "To change a note, link or folder, click the pencil icon on its card, edit the title, text, URL (links) or category, then Save. Workspace items are saved to the 'Member Workspace' tab of the shared settings sheet, so they stay after a refresh and on any browser. If you see 'didn't save to the sheet', sign in with Google again and re-add the item. Workspace items only appear in that member's workspace; they are not listed on the Quick Notes page or counted in its open-notes badge. (Links added before Oct 28, 2026 were only kept in the browser and were lost on refresh.)",
    ],
  },
  {
    title: "Quick Notes: Which Company a Note Belongs To",
    steps: [
      "Each card on the Quick Notes page shows a purple company badge (e.g. TI, Ruby's, MSDx, 4G) at the top left, taken from the note's Company / Entity (column E of the Meeting Notes tab).",
      "No badge means the note has no company set. Click the pencil icon, choose a Company / Entity, and save.",
      "Use the 'All Entities' filter at the top to see one company's notes only.",
    ],
  },
  {
    title: "Import a Headley's Invoice",
    steps: [
      "Click ⚙️ (gear icon) → Headley's Invoices.",
      "Paste the raw Headley's report text into the input field.",
      "Select the Billing Unit (TI or 4YR) and verify the parsed rows.",
      "Click 'Write to Sheet' — rows are appended to the Headley's tab in the Main F&A Sheet.",
      "Safe to re-import: any line whose date, ref and amount are already in the Headley's tab is skipped (not added twice), and the last step tells you how many were skipped.",
      "Headley's page totals: each billing cycle is grouped by the sheet's Due date column and matches the pivot on the Headley's tab (4YR, TI, and the grand total). Lines with no Charging BU show as UNASSIGNED so the totals still agree; 'Ti' and 'TI' count as one BU.",
    ],
  },
  {
    title: "Add a Calendar Event",
    steps: [
      "Go to the Calendar page.",
      "Click '+ Add Event' in the header.",
      "Fill in: Title, Category (EVENT / TASK / MEETING / etc.), Date, Time (optional), Description (optional), Urgency, and Assignee (optional).",
      "To repeat: use the 'Repeat' dropdown (Does not repeat / Daily / Weekly / Monthly / Annually). When a repeat option is selected, an 'Occurrences' field appears — set how many total events to create (2–52).",
      "Assignee is stored in its own sheet column (col L=name, M=color) — it does NOT appear in the event title.",
      "A colored bar from the assignee's color appears on the event chip on the calendar.",
      "Save — each occurrence is appended as a separate row to the Events tab in the Calendar Sheet. The calendar reloads from the sheet after all rows are written so sheetRow is correct for marking done.",
    ],
  },
  {
    title: "Put a Bill On Hold",
    steps: [
      "Find the bill on the AP page.",
      "Open the bill's edit modal (click the ✏️ pencil icon).",
      "Toggle the 'On Hold' switch.",
      "Save — the bill moves to the On Hold bucket and the flag is written to the sheet (col S for Ruby's/MSDx, col W for TI).",
    ],
  },
  {
    title: "Extract Data from a PDF",
    steps: [
      "Open the PDF Data Extractor from the sidebar.",
      "Click 'Upload PDF' and select one or more financial documents, reports, invoices, or timesheets.",
      "Choose an extraction mode: Auto (recommended), Tables Only, Text Only, or Key-Value pairs.",
      "Wait for Gemini AI to scan the file — extracted sections appear in the results panel.",
      "Rename or delete any sections you don't need using the edit controls next to each section.",
      "Click Export and choose CSV, XLSX (Excel), or DOCX (Word) to download your data.",
    ],
  },
  {
    title: "Scan a Bill or Invoice with AI",
    steps: [
      "Go to the AP page (for bills) or AR / Invoices page (for invoices).",
      "Click '+ Add Bill' or '+ Add Invoice', then choose 'Scan with AI'.",
      "Upload a photo, scanned PDF, or digital PDF of the document.",
      "Gemini AI extracts all fields and pre-fills the form — review each field carefully.",
      "Make any corrections, then click Save to write the entry to the portal and sheet.",
    ],
  },
  {
    title: "Scan Emails for Invoices and Bills",
    steps: [
      "Open the Email Invoice Scanner from the sidebar.",
      "Click 'Connect Inbox' and authorize read-only Gmail access. (Requires Gmail API enabled in Google Cloud Console for the GCP project.)",
      "Click 'Scan Inbox' — searches all matching financial emails from the last 30 days with no cap.",
      "Review each email in the queue. Nothing is saved at this step.",
      "Emails WITH PDF/image attachments: click 'Scan & Create' → choose 'Create as Bill' or 'Create as Invoice'. Gemini AI extracts all fields automatically.",
      "Emails WITHOUT attachments: click 'Create AP Bill' or 'Create AR Invoice' directly — a form pre-filled from the email subject and sender opens.",
      "Review and confirm every field before clicking 'Confirm & Create' — only then is the record saved.",
    ],
  },
  {
    title: "Track a Bank Statement Download",
    steps: [
      "Open the Bank Statements Tracker from the sidebar.",
      "New auto-generated entries appear in the main 'Statement Tracker' section below. Legacy (pre-redesign) entries are in the collapsible 'Legacy Entries' section above — click to expand it.",
      "Use the Month, Bank, and Entity dropdowns to filter entries across both sections.",
      "Pending entries are shown first (A–Z by bank name). Downloaded entries appear below them, sorted by entity.",
      "Deleting a statement entry deletes it for everyone: the portal writes 'DELETED <date> <who>' in column K of that row in the Bank Statements Data tab (the row stays because the reference table shares it), every reader hides it, and the auto-generator will not re-create it. To bring an entry back, clear that K cell. If you see 'Couldn't delete this entry in the sheet', it was NOT deleted for others — reconnect Google and delete it again.",
      "A red DUE tag next to 'Pending' means the bank's Cut-Off Date has passed (today or earlier) and the statement is ready to download but not downloaded yet. Entries whose cut-off is still in the future show only 'Pending'. The number on the sidebar's Bank Statements badge is exactly the number of DUE tags; the 'Pending Download' card at the top is larger because it also counts future-dated and legacy pending entries.",
      "When you receive and file a statement, click 'Mark Downloaded' on its entry.",
      "To manually add an entry, click 'Add Entry'. There's no batch-generate button anymore — Statement Tracker entries are created automatically 2 days before each bank's Cut-Off Date (set on the reference table).",
    ],
  },
  {
    title: "Review the Portal Health Audit",
    steps: [
      "The audit modal appears automatically 2.5 seconds after data loads, if 48 hours have passed since the last audit.",
      "Findings are grouped by severity: 🔴 Critical (needs immediate attention), 🟡 Warning (review soon), 🔵 Improvement (optional optimization).",
      "Click the action button on any finding to navigate directly to the affected page.",
      "Click 'Dismiss for 2 days' to close the modal — the next audit will run 48 hours later.",
      "The audit checks: AP overdue >60 days, negative bank balances, past-due loans, AR overdue >90 days, recent sync errors, data freshness, and large AP backlogs.",
    ],
  },
  {
    title: "Run the Integration Test",
    steps: [
      "Go to ⚙️ → Settings & Data Sync.",
      "Scroll to the 'Portal Integration Test' section (violet, above Sheet Continuity).",
      "Click 'Run Integration Test' — the server checks its live data and returns results in a few seconds.",
      "Each check shows green ✅ (pass) or red ✗ (fail) with a detail note (e.g. '375 bills found').",
      "A summary pill in the section header shows 'All 8 checks passed' or how many failed.",
      "Run this after every deploy, after switching Google Sheets, or any time you suspect data didn't load.",
      "You can also double-click run-tests.bat (in the project root) from Windows Explorer to run the full Vitest suite against the Render URL from your machine.",
    ],
  },
  {
    title: "Monitor Storage Usage & Clear Drive Link Cache",
    steps: [
      "Go to ⚙️ → Service Limits & Usage.",
      "Click 'Check Now' to take an immediate snapshot of all usage metrics.",
      "Find the 'Drive Link Cache' card — it shows how many bill Drive URLs are cached and their total size.",
      "If the cache is large (hundreds of entries), click 'Clear' on the Drive Link Cache card — a confirmation prompt will appear.",
      "Drive links will be re-fetched automatically from Google Sheets on the next sync.",
      "The 'Pending Log Queue' card shows any activity log entries queued while offline — they auto-sync when you reconnect Google.",
    ],
  },
  {
    title: "Update a GAS Dashboard URL (shared across all users)",
    steps: [
      "Click the ⚙️ gear icon and find the GAS Dashboard URL settings.",
      "Enter the new Google Apps Script web app URL for the dashboard.",
      "Save — the URL is written to both your browser localStorage AND the shared '_config' tab in the portal logs Google Sheet.",
      "All other users will see the updated URL the next time they load the portal (it's read from the config sheet on startup after sign-in).",
    ],
  },
];

/* ── Breakage data ─────────────────────────────────────────────────────── */
export const BREAKAGE = [
  { symptom: "A deleted bill came back (and a different bill vanished from the sheet)", cause: "Deleting a bill removes its sheet row, which shifts every row below it up by one. The portal kept the old row numbers of the other bills, so the next delete in the same session hit the row underneath (MedBridge delete on 2026-12-16 removed the IFPS row; MedBridge stayed). Fixed 2026-12-16.", fix: "Now the portal re-reads the tab and deletes only the row whose vendor, due date and invoice # match, and shows a red 'nothing was deleted' message if it cannot find exactly one match. Row numbers of the bills below a deleted one also move up. If a bill ever comes back, refresh and delete it again." },
  { symptom: "Mark paid / edit / delete does not stick, or the same invoice shows more than once", cause: "Saving a change wrote to the row number the portal remembered. If rows had moved, or the invoice sat on several rows, the change landed on the wrong row and the bill you clicked stayed unpaid. Also, the check before deleting read sheet dates one day early in Philippine time, so deletes found no row and did nothing. Fixed 2026-12-23.", fix: "Every save now re-reads the tab and finds the row by vendor, invoice #, due date, amount and paid status. If it cannot tell which row, nothing is changed and a red message says why. On Google's read limit it waits and retries. Leftover duplicate rows must be removed once, in the sheet or with Delete." },
  { symptom: "Bill copy link opens another bill's file", cause: "Some link repair tools saved by remembered row number. Fixed 2026-12-23.", fix: "Every link save now finds the bill's row by vendor, invoice #, due date and amount first; if no single row matches, the link is not written. Re-attach the file from the bill itself." },
  { symptom: "Last year's paid bills, or the newest rows, are missing", cause: "The portal showed paid bills for the current year only and stopped reading the bill tabs at about row 1504. Changed 2026-12-31.", fix: "Paid bills from 2026 onwards now load; pick the year in the Payables year filter. Bill tabs are read up to about row 5000." },
  { symptom: "AP bills load empty",    cause: "Tab renamed from Ruby's / TI / MSDx Bills",  fix: "Restore exact tab name OR update AP_COL_MAPS.dataRange in googleSheetsService.ts" },
  { symptom: "AP amounts show wrong",  cause: "Column added/removed in AP tab",              fix: "Update the relevant entry in AP_COL_MAPS (0-indexed)" },
  { symptom: "Notes don't sync",       cause: "Meeting Notes tab renamed",                   fix: "Restore tab name OR update tabName default in appendNoteToSheet / writeSingleNote" },
  { symptom: "Calendar empty",         cause: "Events tab renamed or moved",                 fix: "Restore OR update CAL_TAB_CANDIDATES in liveSheetsFetcher.ts" },
  { symptom: "Banks/Loans/AR wrong",   cause: "Column headers changed in sheet",             fix: "Update regex patterns in parseBankSheetRows / parseLoanSheetRows / parseARSheetRows" },
  { symptom: "MetaData tool breaks",   cause: "Columns shifted in Metadata tab",             fix: "Update META_READ / META_WRITE in src/components/modals/GearDropdown.tsx" },
  { symptom: "Editing a bill I had just added created a duplicate row in the sheet (old data in one, new data in another)", cause: "A bill added in the portal remembered its sheet row as an absolute row number, but edits and bill-copy uploads count rows from the start of the table, so the edit landed a few rows away", fix: "Fixed: a new bill now remembers its row the same way the sheet reader does, so editing right after adding updates the same row. If you already have a duplicate, delete the stale row in the sheet (or with the portal's Duplicate Bills tool) and Pull All." },
  { symptom: "Orange bar: 'Google sign-in expired — changes are NOT being saved'", cause: "Google stopped accepting the portal's sign-in (they last about an hour). The portal checks every 3 minutes and whenever a save is refused", fix: "Click Reconnect Now (or header → Change User → Sign in with Google). Anything you changed while the bar was showing was not saved to the sheet — redo it after reconnecting." },
  { symptom: "A deleted Team Assignee (Calendar) keeps coming back", cause: "The shared '_config' tab can hold the same key on several rows; the portal used to save to one row but read another", fix: "Fixed: the portal now reads the newest copy and saves to every copy. Delete the person once more and it sticks for everyone after the next page load." },
  { symptom: "Headley's import fails", cause: "Header row moved or text changed",            fix: 'Parser looks for a row with "charging bu", "debit", "credit" — restore those' },
  { symptom: "Portal takes 30–60 s",   cause: "Render free tier woke from sleep",            fix: "Normal — upgrade to Render Starter ($7/mo) to eliminate" },
  { symptom: "Sheet mappings reset to defaults after everyone signs in", cause: "'_config' tab deleted from portal logs sheet", fix: "Re-create the '_config' tab in the logs sheet (ID: 19ColN3UOnuGbk1CkHtZswxPZf7oj7Zs2pKaqmGlN4m8) — the portal will auto-recreate it and re-populate on the next mapping save" },
  { symptom: "Activity log entries missing from logs sheet", cause: "No Google token when actions were taken (offline / before sign-in)", fix: "Entries are queued in localStorage. Sign in to Google — the queue flushes automatically. Check the Pending Log Queue card on Service Limits & Usage." },
  { symptom: "Other browser tab shows stale data", cause: "BroadcastChannel not supported (very old browser)", fix: "Manually click Sync / Refresh on the stale tab. BroadcastChannel is supported in all modern browsers (Chrome 54+, Firefox 38+, Safari 15.4+)." },
  { symptom: "'View Bill Copy' button missing after Pull All", cause: "Column AM (Ruby's) or AA (TI/MSDx) is blank or has a non-Drive URL in the sheet", fix: "Check the cell in the sheet. The URL must start with https://drive.google.com or https://docs.google.com. Uploading via the 📎 icon on the bill card writes the correct URL automatically." },
  { symptom: "Deleted bill copy link keeps reappearing", cause: "Old versions used a hardcoded KNOWN_DRIVE_FILES list and stale localStorage that re-applied deleted links — both have been removed", fix: "Hard-refresh the portal (Ctrl+Shift+R), sign in, then do a Pull All. If the link still appears, check that the cell in column AM/AA is truly empty (not just visually cleared) in the sheet." },
  { symptom: "Payables Calendar shows 'TI' badge for all TI bills instead of 4G / 4YR / E1 / Corner", cause: "Calendar was reading bill.subcompany instead of bill.company — subcompany is always undefined; company is the correct TI sub-entity field", fix: "Fixed in commit 2a114bb — the calendar now reads bill.company and maps it to the correct display label via entityDisplayLabel()." },
  { symptom: "GAS Dashboard URLs disappear after page reload or another user logs in", cause: "Config sheet sync was overwriting valid localStorage URLs with empty strings — any key missing from the config sheet was set to empty", fix: "Fixed in commit 77389e4 — sync now merges and only applies non-empty values from the config sheet, preserving previously saved URLs." },
  { symptom: "CC Expenses CSV upload parses incorrectly or shows no rows", cause: "CSV file starts with a UTF-8 BOM (byte-order mark \\uFEFF) — common in QuickBooks and some bank exports — which breaks the header detection", fix: "Fixed in commit 1d8d157 — the portal now strips the BOM before parsing. If still broken, ensure the file is UTF-8 encoded and the first row is the header." },
  { symptom: "CC Expense Dashboard 'Filter Week:' dropdown shows $0 for all selected weeks", cause: "Column L (Week) in the Raw Data tab is empty — this happens when the sheet was last synced with an older version of the portal that did not include the Week column in its output", fix: "Open the Raw Data tab, type 'Week' in L1, and enter this formula in L2: =ARRAYFORMULA(IFERROR(IF(B2:B=\"\",\"\",TEXT(B2:B-WEEKDAY(B2:B,1)+1,\"mmm d\")&\" \"&CHAR(8211)&\" \"&TEXT(B2:B-WEEKDAY(B2:B,1)+7,\"mmm d, yyyy\")),\"\")). This backfills week labels for all existing rows. Re-syncing from the portal after re-uploading your CSV will permanently fix it with live data." },
  { symptom: "CC Expenses shows transactions from unexpected accounts, or misses expected ones", cause: "CC account filter list was previously hardcoded in source code — required a code change to add/remove cards; new accounts not in the default list were invisible", fix: "Fixed — CC account patterns are now fully user-managed via 'Manage Cards' in the CC Expenses header. Add or remove any account pattern (last-4 digits, issuer name, etc.) without code changes. List is saved to localStorage per browser." },
  { symptom: "Negative-amount TI bills (credits/refunds) appear in a separate 'TI Bills' bucket", cause: "getSubEntityKey() in APPage.tsx had a shortcut: if (b.amount < 0) return 'ti-bills' — this bypassed all sub-entity routing", fix: "Fixed in commit 9a88294 — that line was removed. Negative TI bills now route to their correct sub-entity bucket (4G, 4YR, E1, Corner, or TI) like any other bill." },
  { symptom: "Bill copy uploaded but 'View Bill Copy' never appears", cause: "Upload succeeded but the portal cache from before the upload is still showing", fix: "Click Pull All (⚙️ → Settings & Data Sync → Pull Live from Sheets). The Drive URL written to the sheet during upload will be read and the button will appear." },
  { symptom: "CC Expenses columns (Account, Description, etc.) show blank after XLSX upload", cause: "QuickBooks exports use short headers ('Date', 'Num', 'Amount') instead of long ones ('Transaction Date'), and the header row may not be in the first 5 rows — both caused column detection to fail", fix: "Fixed in commit 2f339a0 — header search now scans up to 15 rows and recognises both QB-style short headers and standard long headers. Also fixed an empty-string guard bug in the column finder that was mapping all columns to the first empty cell." },
  { symptom: "Portal looks broken on mobile — text appears in vertical orientation, one character per line", cause: "Several badge/chip/pill elements were missing whitespace-nowrap, causing text to wrap character-by-character when the flex container compressed them. Workflows page also had a fixed 220px sidebar on 375px screens leaving ~80px for content. Calendar Week/Month toggle and 4YR Payroll weekLabel were also being squeezed.", fix: "Fixed across commits 6070eb9–710a59a — all chip/badge elements have whitespace-nowrap; Workflows sidebar converts to horizontal nav on mobile; Calendar toggles and Add Event button are nowrap; 4YR Payroll weekLabel and Made-by tag hidden on mobile (they were squeezed to 0px between fixed-width logo and right buttons); Bank Balances chart XAxis rotated to -45° with 60px bottom margin." },
  { symptom: "Paid Bills tab shows bills that are marked 'Paid' in the sheet as 'Unpaid' in the portal (especially TI bills)", cause: "parseAPSheetRows used hardcoded column indices 11 and 12 for status detection fallback regardless of entity. TI's actual status column is col 13 (N), but the code read col 12 (M = Payment Via) instead — so TI paid bills were never detected as paid. The header-scan statusCol is almost always -1 because the data range starts after the header row.", fix: "Fixed in latest commit — status detection now uses getAPColMap(entity).status for the correct per-entity status column. onHold detection also uses the correct per-entity onHold column. All three entities (Ruby's col M=12, MSDx col M=12, TI col N=13) now resolve correctly." },
  { symptom: "Duplicate Bills modal 'Confirm' / 'Cancel' buttons show text vertically (C/o/n/f/i/r/m one letter per line)", cause: "The delete-confirm inline button pair in the Duplicates modal ACTIONS column was missing whitespace-nowrap and shrink-0 — the col-span-2 grid cell compressed them", fix: "Fixed — added whitespace-nowrap to Confirm and Cancel buttons and shrink-0 to their container div in APPage.tsx." },
  { symptom: "Bank Statements 'Mark Downloaded' button shows text vertically on mobile (M/a/r/k one letter per line)", cause: "The toggle button in BankStatementsPage had no whitespace-nowrap and was being compressed by surrounding flex items on 375px viewport", fix: "Fixed — added whitespace-nowrap to the Mark Downloaded / Mark Pending toggle button in BankStatementsPage.tsx." },
  { symptom: "4YR Payroll header shows 'Payroll Dashboard' title but clips the right-side buttons on mobile", cause: "The header contained logo (shrink-0) + divider + 'Payroll Dashboard' title + right buttons (flex-shrink-0) — total width exceeded 375px, squeezing the middle elements", fix: "Fixed — 'Payroll Dashboard' title and its divider are hidden on mobile (hidden sm:inline / hidden sm:block). Logo maxWidth reduced from 130px to 100px so the right action buttons fit on 375px." },
  { symptom: "A workflow I added to the source doc (F&A Workflow) does not appear on the Workflows page", cause: "The page only showed tabs whose names were in a fixed list of 10 in the code; any other tab was skipped, so a new workflow never appeared however often you refreshed", fix: "Fixed 2026-11-17 — any tab you add UNDER the 'WORKFLOWS' group in the doc now shows up by itself (new ones sit after the original ten). Tabs outside that group (for example a top-level tab) still need to be added to the list in server.ts. The server caches the doc for 5 minutes; the Refresh button on the Workflows page forces a re-read." },
  { symptom: "Scanning a bill (Add Bill → Scan bill to auto-fill) takes very long or never finishes", cause: "Large phone photos (several MB) were uploaded at full size, and on the server the AI read tried its models one after another with no time limit, so one slow or overloaded model could hold the scan for minutes", fix: "Fixed 2026-11-16 — photos are shrunk in the browser before the scan (the full-quality original is still what is saved to Drive), the page shows the seconds elapsed and stops after 75 seconds with a message, and the server now tries the fastest models first with thinking switched off and a time limit on every attempt. If a scan still fails, press the X on the red message and try again, or type the bill in by hand." },
  { symptom: "A bill copy saved from the portal can't be opened by teammates, or sits in the wrong Drive folder, or one bill shows another bill's copy", cause: "Bill copies uploaded Aug 25-31 2026 were filed by an older layout (My Drive / entity / year / month) and not shared; and the upload used to write the link to the row number the browser sent without checking it, so with drifted rows (or two same-vendor same-amount bills such as Cozzini Bros) a link could land on the neighbouring bill", fix: "Fixed 2026-11-12 — the 18 old files were moved into FinanceOps Portal / 2026 / entity / month (anyone with the link can open them), the Cozzini and IPG links were corrected in the sheet, and the upload now verifies the sheet row (vendor + due date + invoice #, amount as tiebreak) before writing the link, writes nothing if it is ambiguous, reuses a same-named file instead of creating a duplicate on retry, and no longer fails when the sharing step is blocked. New copies always go to FinanceOps Portal / year / entity / [sub-company] / month by the bill's due date." },
  { symptom: "A bill flag showed 'Flagged' but was gone after refresh (or other people never saw it); worst on older / paid bills", cause: "Until 2026-11-17 new flags were written to the Bill Flags tab with the Sheets 'append' call; because the tab has a blank row it guessed the table wrongly and started the row in column N, so the portal could not read it back", fix: "Fixed 2026-11-17 — flags and comments now write to an explicit row (A onwards), and the 7 misplaced flags were moved back into place. Flagging the same bill more than once creates extra flags — open the flag on the bill and add comments instead." },
  { symptom: "Screenshots/images in the Workflows page vanished", cause: "Google Docs image links only load as a standalone page; inside the portal the browser drops Google cookies so every image failed and was silently hidden", fix: "Fixed 2026-11-03 — images now load through the portal server (/api/workflow-image) using your sign-in. If a screenshot still does not show, sign out and back in, then use Refresh on the Workflows page." },
  { symptom: "Workflows page navigation is a horizontal-scroll strip on mobile that requires swiping between items", cause: "The workflow selector nav was a horizontal flex row with overflow-x-auto — unusable on small screens", fix: "Fixed — on mobile (<md) the workflow nav is replaced by a native <select> dropdown that lets you pick a workflow without scrolling. The full vertical list nav is still shown on desktop (md+)." },
  { symptom: "Workflow diagrams on mobile show all stages in one horizontal row that overflows off-screen", cause: "WorkflowDiagram was a single horizontal flex row with min-w-max — no mobile-friendly stacking", fix: "Fixed — WorkflowDiagram now shows a vertical stack (flex-col) on mobile with SVG down-arrow connectors between stages, and the original horizontal flow (hidden md:block) on desktop. Tapping any stage still opens the stage detail modal." },
  { symptom: "AP bill partial payment — how does it work?", cause: "Sometimes only part of a bill is paid at a time (partial payment)", fix: "Click 'Mark Paid' on any unpaid bill. A choice appears: 'Full Payment' (existing flow — marks the bill fully paid) or 'Partial Payment'. Choosing Partial asks for the amount paid and a date. The portal records the partial amount and shows the remaining balance on the bill. The sheet is updated: Status 1 column (Ruby's/MSDx col L) or Payment Via column (TI) appends 'YYYY.MM.DD - $X' for each partial payment. The bill stays in Unpaid status with a blue 'Partial' badge until fully paid. When marked fully paid: the sheet Amount column is reverted to the ORIGINAL amount (pre-partial), and the Status column is set to 'Paid'. The partial history in Status 1 / Payment Via is intentionally preserved as a reference record — it is NOT cleared." },
  { symptom: "Calendar events are in the sheet but not visible in the portal calendar", cause: "loadCalendarSheet was fetching only A1:Z500 — events appended by the portal land at row 900+ and were outside the range", fix: "Fixed — range updated from A1:Z500 to A1:Z5000 in googleCalendarService.ts. Events in rows beyond 500 now load and render correctly." },
  { symptom: "Calendar event chips show assignee name as part of the title (e.g. '[EVENT] Task (John)')", cause: "handleCreateTask was appending the assignee to the fullTitle string before writing to the sheet", fix: "Fixed — title now stores only '[CATEGORY] EventTitle'. Assignee is written to its own column (col L=assigneeName, M=assigneeColor) and displayed separately on the chip." },
  { symptom: "Calendar event chips have no colored bar for assignee", cause: "appendCalendarRow was not writing the assigneeColor to col M; getEventColorBars() had nothing to read", fix: "Fixed — appendCalendarRow now writes assigneeColor to col M (index 12). getEventColorBars() reads ev.assigneeColor and renders a colored left-bar on each chip." },
  { symptom: "Marking a calendar event as 'done' does not sync to the sheet", cause: "After the repeat-event refactor, loadCalendarSheet was called before appendCalendarRow finished — the sheetRow for new events was still -1, so updateCalendarDone fell back to portal-only path", fix: "Fixed — appendCalendarRow promises are collected and Promise.allSettled() waits for all of them before calling loadCalendarSheet. sheetRow is now populated correctly for done sync." },
  { symptom: "Calendar month view event chips are truncated to 1–2 characters on mobile — can't read event names", cause: "Month-view day cells are ~53px wide on 375px with 7 columns. Event chips use 'truncate' which clips after a few characters — leaving only the icon or first letter visible", fix: "Fixed — tapping any day cell in month view now opens a mobile day-agenda panel below the calendar showing all events for that day in full (name, time, assignee, urgency). Tapping an event in the panel opens the full event detail modal." },
  { symptom: "Bank Statements 'Statement Date' column shows raw pipe-separated dates like '2026-08-01|2026-08-31'", cause: "QuickBooks-style bank statement exports store date ranges as ISO pipe-separated values — the portal was rendering them as raw strings without formatting", fix: "Fixed in commit 6070eb9 — formatStmtDate() now converts pipe-separated ISO dates to readable ranges like 'Aug 1, 2026 – Aug 31, 2026'." },
  { symptom: "Report Tracker: a checkbox un-checks itself with a red 'NOT saved to the shared sheet' toast", cause: "The write to the 'FinanceOps Report Tracker (Portal Data)' sheet failed (expired Google token, or the signed-in Google account isn't an Editor on that sheet). The page undoes the change so the sheet always matches what you see", fix: "Click 'Reconnect Google Sheets' if the amber banner shows, or ask the sheet owner (finances@marktimm.com) to share the tracker sheet with your Google account as Editor, then check the box again." },
  { symptom: "Report Tracker: an AUTO row shows 'No access to this file' or stays grey", cause: "Your Google account can't read that report sheet or the Drive invoices folder (or the token expired)", fix: "Reconnect Google, then press 'Refresh checks'. If it persists, make sure your account has at least Viewer access to the source sheet/folder named in the row." },
];

/* ── Sheet reference data ──────────────────────────────────────────────── */
const SHEETS = [
  {
    name: "Main F&A Sheet",
    id: "15uYsYttv4xSYVszpiQh0mtRy7pvoMOxHLMO5KMEmpSs",
    emoji: "📋",
    gradient: "from-[#1a3a6b] to-[#0d1f40]",
    glow: "rgba(26,115,232,0.18)",
    accent: "#4da3ff",
    border: "border-[#1a73e8]/25",
    badgeBg: "bg-[#1a73e8]/10",
    badgeText: "text-[#4da3ff]",
    purpose: "AP Bills · AR · Banks · Loans · Notes · Statements",
    tabs: [
      { name: "Ruby's Bills",         gid: "1244424272", note: "AP bills — Ruby's Pizzeria & Grill (Drive link: col AM)" },
      { name: "TI Bills",             gid: "1881273371", note: "AP bills — Timm Investments (Drive link: col AA)" },
      { name: "MSDx Bills",           gid: "626198915",  note: "AP bills — Mobile Swallowing Dx (Drive link: col AA)" },
      { name: "AR Dashboard Data",    gid: "1095820813", note: "Accounts Receivable" },
      { name: "Bank Balances",        gid: "573058575",  note: "Bank account balances" },
      { name: "Loans",                gid: "860453470",  note: "Loans & credit card dues (Edit and Delete on the Loans page also update or clear that row on the sheet; the row is found by name, and if it is missing or duplicated nothing changes and you get a message; Add Loan has a Loan / Credit Card switch: loans append under the Loans table, cards under the Credit Cards table; due date saved as e.g. 17th of the month; cards save the entity in the Company column plus an optional Cut-Off Date that goes to the sheet only; loans and cards take their entity from the sheet's Company column)" },
      { name: "Bank Statements Data", gid: "350904169",  note: "Statement download tracker" },
      { name: "Meeting Notes",        gid: "320158278",  note: "Quick Notes from the portal" },
      { name: "Metadata",             gid: "dynamic",    note: "Vendor metadata (due dates, recurring)" },
      { name: "Headley's",            gid: "dynamic",    note: "Headley's invoice raw data" },
      { name: "Activity Log",         gid: "dynamic",    note: "Portal audit log" },
    ],
  },
  {
    name: "4YR Payroll Sheet",
    id: "1SITtQDT3iFo5yIOBgjbERbqJjYJ8rk6drXwkLm3sAGE",
    emoji: "💼",
    gradient: "from-[#064e3b] to-[#022c22]",
    glow: "rgba(16,185,129,0.16)",
    accent: "#34d399",
    border: "border-emerald-500/25",
    badgeBg: "bg-emerald-500/10",
    badgeText: "text-emerald-400",
    purpose: "4You Pros payroll raw data & weekly summaries",
    tabs: [
      { name: "Raw payroll tab", gid: "1484569924", note: "Weekly payroll entries — fourYrPayrollService.ts" },
    ],
  },
  {
    name: "Calendar Sheet",
    id: "1ChoHr7dsfai0Unl-Gk-HyPmgrpWOYu07gllY9PA8epo",
    emoji: "📅",
    gradient: "from-[#0d3d38] to-[#062420]",
    glow: "rgba(13,148,136,0.18)",
    accent: "#2dd4bf",
    border: "border-teal-500/25",
    badgeBg: "bg-teal-500/10",
    badgeText: "text-teal-400",
    purpose: "Finance & schedule events · Calendar notes",
    tabs: [
      { name: "Events", gid: "0",          note: "Primary calendar events (read & write)" },
      { name: "Notes",  gid: "1248704539", note: "Calendar notes (read-only)" },
    ],
  },
  {
    name: "Report Tracker (Portal Data)",
    id: "1Olhac_V3mrzDVL7GFs4E3DN5uwscVR91g26zMFILml0",
    emoji: "📋",
    gradient: "from-[#0f3d3a] to-[#071f1d]",
    glow: "rgba(13,148,136,0.18)",
    accent: "#2dd4bf",
    border: "border-teal-500/25",
    badgeBg: "bg-teal-500/10",
    badgeText: "text-teal-300",
    purpose: "Report Tracker page — manual check state and tasks (sheet is the source of truth)",
    tabs: [
      { name: "Checks", gid: "dynamic", note: "period_key · step_key · done · updated_at · updated_by — one row per manual checkbox" },
      { name: "Tasks",  gid: "dynamic", note: "id · title · due · done · notes · deleted · updated_at · updated_by — soft delete via 'deleted'" },
      { name: "Log",    gid: "dynamic", note: "Append-only audit of every checkbox change" },
    ],
  },
  {
    name: "⛔ Portal Logs Sheet",
    id: "19ColN3UOnuGbk1CkHtZswxPZf7oj7Zs2pKaqmGlN4m8",
    emoji: "📋",
    gradient: "from-[#1a1a1a] to-[#0a0a0a]",
    glow: "rgba(148,163,184,0.12)",
    accent: "#94a3b8",
    border: "border-slate-600/25",
    badgeBg: "bg-slate-500/10",
    badgeText: "text-slate-400",
    purpose: "Centralized login history & activity log — all users, all sessions",
    tabs: [
      { name: "Login History", gid: "dynamic", note: "Every sign-in: timestamp, email, device, IP, location" },
      { name: "Activity Log",  gid: "dynamic", note: "Every portal action: create, edit, delete, scan" },
    ],
  },
];

const SERVICE_FILES = [
  { file: "googleSheetsService.ts",   path: "src/services/", role: "All Sheets API calls, all parsers, all column maps", color: "#4da3ff" },
  { file: "liveSheetsFetcher.ts",     path: "src/services/", role: "Full dataset fetch used by Pull All — reads driveViewUrl from col AM (Ruby's) and col AA (TI/MSDx)", color: "#4da3ff" },
  { file: "googleCalendarService.ts", path: "src/services/", role: "Calendar sheet reads/writes + Google Calendar API",  color: "#34d399" },
  { file: "fourYrPayrollService.ts",  path: "src/services/", role: "4YR Payroll-specific reads/writes",                  color: "#34d399" },
  { file: "googleAuth.ts",            path: "src/services/", role: "Firebase Auth, Google OAuth, token refresh",         color: "#fb923c" },
  { file: "logsSheetService.ts",      path: "src/services/", role: "Activity log sheet appends",                         color: "#94a3b8" },
  { file: "FinanceContext.tsx",        path: "src/context/",  role: "All state, all mutations, sync orchestration",       color: "#a78bfa" },
  { file: "apiCounter.ts",            path: "src/utils/",    role: "Lightweight daily read/write call counter",          color: "#94a3b8" },
];

/* ── Collapsible section ─────────────────────────────────────────────────── */
const Section: React.FC<{
  title: string; icon: React.ReactNode; iconBg: string;
  isLight: boolean; children: React.ReactNode; defaultOpen?: boolean;
}> = ({ title, icon, iconBg, isLight, children, defaultOpen = false }) => {
  const [open, setOpen] = useState(defaultOpen);
  const border   = isLight ? "border-slate-200" : "border-[#1a2235]";
  const hdrBg    = isLight ? "bg-white hover:bg-slate-50" : "bg-[#0d111a] hover:bg-[#111827]";
  const bodyBg   = isLight ? "bg-slate-50"   : "bg-[#070b12]";
  const titleCol = isLight ? "text-slate-800" : "text-white";
  const chevBg   = isLight ? "bg-slate-100 group-hover:bg-slate-200" : "bg-[#1a2235] group-hover:bg-[#243050]";
  const chevCol  = isLight ? "text-slate-400" : "text-[#5a6a80]";
  return (
    <div className={`rounded-2xl border overflow-hidden mb-4 shadow-[0_2px_12px_rgba(0,0,0,.1)] ${border}`}>
      <button onClick={() => setOpen(o => !o)}
        className={`w-full flex items-center justify-between px-5 py-4 transition-colors text-left group ${hdrBg}`}
      >
        <span className="flex items-center gap-3">
          <span className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${iconBg}`}>{icon}</span>
          <span className={`text-[13px] font-bold ${titleCol}`}>{title}</span>
        </span>
        <span className={`w-6 h-6 rounded-md flex items-center justify-center transition-colors ${chevBg}`}>
          {open ? <ChevronDown className={`w-3.5 h-3.5 ${chevCol}`} /> : <ChevronRight className={`w-3.5 h-3.5 ${chevCol}`} />}
        </span>
      </button>
      {open && <div className={`px-5 py-5 border-t ${border} ${bodyBg}`}>{children}</div>}
    </div>
  );
};

/* ── How-To accordion item ───────────────────────────────────────────────── */
const HowToItem: React.FC<{ title: string; steps: string[]; isLight: boolean; index: number }> = ({ title, steps, isLight, index }) => {
  const [open, setOpen] = useState(false);
  const border  = isLight ? "border-slate-200" : "border-[#1a2235]";
  const cardBg  = isLight ? "bg-white"         : "bg-[#0d111a]";
  const bodyBg  = isLight ? "bg-slate-50"      : "bg-[#070b12]";
  const qCol    = isLight ? "text-slate-800"   : "text-white";
  const aCol    = isLight ? "text-slate-600"   : "text-[#7a90b0]";
  const chevCol = isLight ? "text-slate-400"   : "text-[#5a6a80]";
  const numBg   = isLight ? "bg-[#1a73e8]/10 text-[#1a73e8]" : "bg-[#1a73e8]/15 text-[#4da3ff]";
  return (
    <div className={`rounded-xl border overflow-hidden shadow-[0_1px_6px_rgba(0,0,0,.08)] ${border}`}>
      <button onClick={() => setOpen(o => !o)}
        className={`w-full flex items-center justify-between px-4 py-3.5 text-left transition-colors group
          ${cardBg} ${isLight ? "hover:bg-slate-50" : "hover:bg-[#111827]"}`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <span className={`w-6 h-6 rounded-full text-[10px] font-extrabold flex items-center justify-center shrink-0 ${numBg}`}>
            {index + 1}
          </span>
          <span className={`text-[12px] font-semibold ${qCol} leading-snug`}>{title}</span>
        </div>
        <span className="ml-3 shrink-0">
          {open
            ? <ChevronDown  className={`w-3.5 h-3.5 ${chevCol}`} />
            : <ChevronRight className={`w-3.5 h-3.5 ${chevCol}`} />}
        </span>
      </button>
      {open && (
        <div className={`px-4 pb-4 pt-3 border-t ${border} ${bodyBg}`}>
          <ol className="space-y-2">
            {steps.map((step, i) => (
              <li key={i} className="flex items-start gap-2.5">
                <span className={`mt-0.5 w-4 h-4 rounded-full text-[9px] font-extrabold flex items-center justify-center shrink-0 ${numBg}`}>
                  {i + 1}
                </span>
                <p className={`text-[11px] leading-relaxed ${aCol}`}>{step}</p>
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
};

/* ── FAQ accordion item ───────────────────────────────────────────────────── */
const FAQItem: React.FC<{ q: string; a: string; isLight: boolean }> = ({ q, a, isLight }) => {
  const [open, setOpen] = useState(false);
  const border  = isLight ? "border-slate-200" : "border-[#1a2235]";
  const cardBg  = isLight ? "bg-white"         : "bg-[#0d111a]";
  const bodyBg  = isLight ? "bg-slate-50"      : "bg-[#070b12]";
  const qCol    = isLight ? "text-slate-800"   : "text-white";
  const aCol    = isLight ? "text-slate-600"   : "text-[#7a90b0]";
  const chevCol = isLight ? "text-slate-400"   : "text-[#5a6a80]";
  return (
    <div className={`rounded-xl border overflow-hidden shadow-[0_1px_6px_rgba(0,0,0,.08)] ${border}`}>
      <button onClick={() => setOpen(o => !o)}
        className={`w-full flex items-center justify-between px-4 py-3.5 text-left transition-colors group
          ${cardBg} ${isLight ? "hover:bg-slate-50" : "hover:bg-[#111827]"}`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <MessageCircleQuestion className={`w-4 h-4 shrink-0 ${isLight ? "text-[#1a73e8]" : "text-[#4da3ff]"} opacity-70`} />
          <span className={`text-[12px] font-semibold ${qCol} leading-snug`}>{q}</span>
        </div>
        <span className="ml-3 shrink-0">
          {open
            ? <ChevronDown  className={`w-3.5 h-3.5 ${chevCol}`} />
            : <ChevronRight className={`w-3.5 h-3.5 ${chevCol}`} />}
        </span>
      </button>
      {open && (
        <div className={`px-4 pb-4 pt-3 border-t ${border} ${bodyBg}`}>
          <p className={`text-[11px] leading-relaxed ${aCol}`}>{a}</p>
        </div>
      )}
    </div>
  );
};

/* ── Main page ────────────────────────────────────────────────────────────── */
export const HelpPage: React.FC = () => {
  const { theme } = useFinance();
  const isLight = theme === "light";
  const [activeTab, setActiveTab] = useState<"help" | "reference">("help");

  /* tokens */
  const pageBg    = isLight ? "bg-slate-100"    : "bg-[#070b12]";
  const cardBg    = isLight ? "bg-white"         : "bg-[#0d111a]";
  const border    = isLight ? "border-slate-200" : "border-[#1a2235]";
  const rowEven   = isLight ? "bg-white"         : "bg-[#070b12]";
  const rowOdd    = isLight ? "bg-slate-50"      : "bg-[#09101a]";
  const rowHover  = isLight ? "hover:bg-blue-50/30" : "hover:bg-[#0d111a]";
  const th        = isLight ? "text-slate-400"   : "text-[#3a4a5e]";
  const td        = isLight ? "text-slate-600"   : "text-[#5a6a80]";
  const strong    = isLight ? "text-slate-900"   : "text-white";
  const muted     = isLight ? "text-slate-400"   : "text-[#3a4a5e]";
  const codeBg    = isLight ? "bg-slate-100 text-slate-700"   : "bg-[#111827] text-violet-400";
  const codeBgBlu = isLight ? "bg-slate-100 text-blue-600"    : "bg-[#111827] text-[#4da3ff]";
  const tableWrap = `rounded-xl border overflow-hidden ${border} shadow-[0_2px_8px_rgba(0,0,0,.07)]`;

  const tabs = [
    { id: "help" as const,      label: "Help",      icon: <HelpCircle className="w-3.5 h-3.5" /> },
    { id: "reference" as const, label: "Reference", icon: <BookOpen   className="w-3.5 h-3.5" /> },
  ];

  return (
    <div className={`flex-1 flex flex-col h-full overflow-hidden ${pageBg}`}>

      {/* ── Page header ── */}
      <div className={`relative overflow-hidden px-6 pt-5 border-b ${border}`}
        style={{ background: isLight
          ? "linear-gradient(135deg,#e8f0fe 0%,#f8faff 60%)"
          : "linear-gradient(135deg,#0a1628 0%,#070b12 60%)" }}
      >
        <div className="absolute -top-10 -right-10 w-56 h-56 rounded-full opacity-10 pointer-events-none"
          style={{ background: "radial-gradient(circle,#1a73e8 0%,transparent 70%)" }} />

        <div className="relative flex items-center gap-4 mb-4">
          <div className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0
            bg-gradient-to-br from-[#1a3a6b] to-[#0d1f40]
            border border-[#1a73e8]/30
            shadow-[0_0_0_1px_rgba(26,115,232,.15),0_4px_20px_rgba(26,115,232,.2)]">
            <BookOpen className="w-5 h-5 text-[#4da3ff]" />
          </div>
          <div>
            <h1 className={`text-[15px] font-extrabold leading-tight ${strong}`}>Help &amp; Reference</h1>
            <p className={`text-[11px] mt-0.5 ${muted}`}>FAQ, breakage fixes, sheet structure &amp; column maps</p>
          </div>
        </div>

        {/* Tab strip */}
        <div className="flex gap-0.5">
          {tabs.map((t) => {
            const isActive = activeTab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setActiveTab(t.id)}
                className={`flex items-center gap-2 px-5 py-2.5 text-[12px] font-bold rounded-t-xl border-b-2 transition-all ${
                  isActive
                    ? isLight
                      ? "bg-slate-100 border-[#1a73e8] text-[#1a73e8]"
                      : "bg-[#070b12] border-[#1a73e8] text-[#4da3ff]"
                    : isLight
                      ? "bg-transparent border-transparent text-slate-400 hover:text-slate-600"
                      : "bg-transparent border-transparent text-[#3a4a5e] hover:text-[#7a90b0]"
                }`}
              >
                {t.icon}
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* ── Tab content ── */}
      <div className="flex-1 overflow-y-auto">
        <div className="p-5 max-w-6xl w-full mx-auto">

          {/* ════ HELP TAB ════ */}
          {activeTab === "help" && (
            <>
              {/* Sheet access tiles */}
              <p className={`text-[10px] font-bold uppercase tracking-[.12em] mb-3 ${muted}`}>Direct Sheet Access</p>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-6">
                {SHEETS.map((s) => (
                  <a key={s.name}
                    href={`https://docs.google.com/spreadsheets/d/${s.id}/edit`}
                    target="_blank" rel="noopener noreferrer"
                    className={`group relative flex flex-col gap-3 p-4 rounded-2xl border no-underline transition-all
                      bg-gradient-to-br ${s.gradient} ${s.border}
                      hover:scale-[1.02]`}
                    style={{ boxShadow: `0 0 0 1px rgba(0,0,0,.3),0 2px 16px rgba(0,0,0,.3),0 0 40px ${s.glow}` }}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-2xl">{s.emoji}</span>
                      <ExternalLink className={`w-3.5 h-3.5 ${s.badgeText} opacity-50 group-hover:opacity-100 transition-opacity`} />
                    </div>
                    <div>
                      <p className="text-[12px] font-bold text-white mb-0.5">{s.name}</p>
                      <p className={`text-[10px] leading-relaxed ${s.badgeText} opacity-70`}>{s.purpose}</p>
                    </div>
                    <div className={`flex items-center gap-1 text-[10px] font-bold ${s.badgeText}`}>
                      <span>Open Sheet</span>
                      <ArrowRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
                    </div>
                  </a>
                ))}
              </div>

              {/* FAQ + How-To's side by side */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 mb-2">
                {/* Left column: FAQ */}
                <div>
                  <p className={`text-[10px] font-bold uppercase tracking-[.12em] mb-3 ${muted}`}>Frequently Asked Questions</p>
                  <div className="space-y-2">
                    {FAQ.map((item) => (
                      <FAQItem key={item.q} q={item.q} a={item.a} isLight={isLight} />
                    ))}
                  </div>
                </div>
                {/* Right column: How-To's */}
                <div>
                  <p className={`text-[10px] font-bold uppercase tracking-[.12em] mb-3 ${muted}`}>How-To Guides</p>
                  <div className="space-y-2">
                    {HOWTOS.map((item, i) => (
                      <HowToItem key={item.title} title={item.title} steps={item.steps} isLight={isLight} index={i} />
                    ))}
                  </div>
                </div>
              </div>
            </>
          )}

          {/* ════ REFERENCE TAB ════ */}
          {activeTab === "reference" && (
            <>
              {/* Breakage scenarios — moved here from Help tab, folded by default */}
              <Section title="Common Breakage Scenarios & Fixes" iconBg="bg-red-500/15" isLight={isLight}
                icon={<Wrench className="w-4 h-4 text-red-400" />}
              >
                <div className="space-y-2.5">
                  {BREAKAGE.map((b) => (
                    <div key={b.symptom}
                      className={`rounded-xl border overflow-hidden ${border} ${cardBg} shadow-[0_2px_8px_rgba(0,0,0,.06)]`}
                    >
                      <div className={`flex items-center gap-2.5 px-4 py-2.5 border-b ${border}`}>
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0" />
                        <span className={`text-[12px] font-bold ${strong}`}>{b.symptom}</span>
                      </div>
                      <div className={`px-4 py-2.5 grid grid-cols-1 sm:grid-cols-2 gap-3
                        ${isLight ? "bg-slate-50" : "bg-[#070b12]"}`}>
                        <div>
                          <p className={`text-[9px] font-bold uppercase tracking-widest mb-0.5 ${muted}`}>Cause</p>
                          <p className={`text-[11px] leading-relaxed ${td}`}>{b.cause}</p>
                        </div>
                        <div>
                          <p className="text-[9px] font-bold uppercase tracking-widest text-emerald-600 mb-0.5">Fix</p>
                          <p className="text-[11px] text-emerald-600 leading-relaxed">{b.fix}</p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </Section>

              {/* Spreadsheet structure */}
              <Section title="Spreadsheet Structure" iconBg="bg-[#1a73e8]/15" isLight={isLight}
                icon={<Table2 className="w-4 h-4 text-[#4da3ff]" />}
              >
                <div className="space-y-6">
                  {SHEETS.map((s) => (
                    <div key={s.name}>
                      <div className="flex items-center gap-2.5 mb-2.5 flex-wrap">
                        <span className="text-base">{s.emoji}</span>
                        <span className={`text-[12px] font-bold ${strong}`}>{s.name}</span>
                        <code className={`text-[9px] px-2 py-0.5 rounded-full font-mono border ${s.badgeBg} ${s.badgeText} ${s.border}`}>
                          {s.id.slice(0, 22)}…
                        </code>
                      </div>
                      <div className={tableWrap}>
                        <table className="w-full text-[11px]">
                          <thead>
                            <tr className={`${cardBg} border-b ${border}`}>
                              <th className={`text-left px-3.5 py-2.5 font-bold ${th} w-[40%]`}>Tab name</th>
                              <th className={`text-left px-3.5 py-2.5 font-bold ${th} w-[22%] hidden sm:table-cell`}>gid</th>
                              <th className={`text-left px-3.5 py-2.5 font-bold ${th}`}>Purpose</th>
                            </tr>
                          </thead>
                          <tbody>
                            {s.tabs.map((t, i) => (
                              <tr key={t.name} className={`border-t ${border} transition-colors ${rowHover} ${i % 2 === 0 ? rowEven : rowOdd}`}>
                                <td className="px-3.5 py-2.5">
                                  <a href={t.gid === "dynamic"
                                      ? `https://docs.google.com/spreadsheets/d/${s.id}/edit`
                                      : `https://docs.google.com/spreadsheets/d/${s.id}/edit#gid=${t.gid}`}
                                    target="_blank" rel="noopener noreferrer"
                                    className={`font-mono font-bold hover:underline ${s.badgeText}`}
                                  >{t.name}</a>
                                </td>
                                <td className={`px-3.5 py-2.5 font-mono hidden sm:table-cell ${muted}`}>{t.gid}</td>
                                <td className={`px-3.5 py-2.5 ${td}`}>{t.note}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ))}
                </div>
              </Section>

              {/* AP column maps */}
              <Section title="AP Column Maps (hardcoded, 0-indexed)" iconBg="bg-violet-500/15" isLight={isLight}
                icon={<Layers className="w-4 h-4 text-violet-400" />}
              >
                <p className={`text-[11px] leading-relaxed mb-4 ${td}`}>
                  The AP parser uses <strong className={strong}>hardcoded column positions</strong> — not header detection.
                  If you add or shift columns in the sheet, update{" "}
                  <code className={`px-1.5 py-0.5 rounded font-mono text-[10px] ${codeBg}`}>AP_COL_MAPS</code>
                  {" "}in{" "}
                  <code className={`px-1.5 py-0.5 rounded font-mono text-[10px] ${codeBgBlu}`}>googleSheetsService.ts</code>.
                </p>
                <div className={tableWrap}>
                  <table className="w-full text-[11px]">
                    <thead>
                      <tr className={`${cardBg} border-b ${border}`}>
                        {["Entity","Range","Key columns (0-indexed)"].map(h => (
                          <th key={h} className={`text-left px-3.5 py-2.5 font-bold ${th}`}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {[
                        { entity:"Ruby's Bills", range:"A5:S5004", cols:"D=Vendor  I=DueDate  J=Amount  L=PaidDate  M=Status  S=OnHold" },
                        { entity:"TI Bills",     range:"A7:W5006", cols:"F=Vendor  I=DueDate  J=Amount  K=PaidDate  N=Status  W=OnHold" },
                        { entity:"MSDx Bills",   range:"A6:S5005", cols:"Same layout as Ruby's Bills" },
                      ].map((r, i) => (
                        <tr key={r.entity} className={`border-t ${border} transition-colors ${rowHover} ${i % 2 === 0 ? rowEven : rowOdd}`}>
                          <td className={`px-3.5 py-2.5 font-bold ${strong}`}>{r.entity}</td>
                          <td className={`px-3.5 py-2.5 font-mono ${muted}`}>{r.range}</td>
                          <td className={`px-3.5 py-2.5 font-mono text-[10px] ${td}`}>{r.cols}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className={`text-[10px] mt-3 leading-relaxed ${muted}`}>
                  Banks, Loans, AR, and Statements use <strong className={td}>header-based detection</strong> via regex — column order does not matter for those.
                </p>
              </Section>

              {/* Data flow */}
              <Section title="Data Flow" iconBg="bg-emerald-500/15" isLight={isLight}
                icon={<BarChart3 className="w-4 h-4 text-emerald-400" />}
              >
                <div className={`rounded-xl border overflow-hidden ${border}`}>
                  <pre className={`p-4 font-mono text-[11px] leading-[1.9] whitespace-pre overflow-x-auto
                    ${isLight ? "bg-slate-50 text-slate-500" : "bg-[#070b12] text-[#5a6a80]"}`}>
{`User action in portal
       │
       ▼
`}<span className={`${strong} font-bold`}>FinanceContext.tsx</span>{`
  • Updates React state immediately
  • Writes to localStorage (offline access)
  • Calls googleSheetsService.ts
       │
       ▼
`}<span className="text-[#4da3ff] font-bold">googleSheetsService.ts</span>{`
  • fetchSheetValues()   → GET  /v4/spreadsheets/{id}/values/{range}
  • updateSheetValues()  → PUT  /v4/spreadsheets/{id}/values/{range}
  • appendSheetValues()  → POST /v4/spreadsheets/{id}/values/{range}:append
  • All three bump the daily API counter `}<span className={muted}>(apiCounter.ts)</span>{`
       │
       ▼
`}<span className="text-emerald-400 font-bold">Google Sheets API v4</span>{`  (free tier: 60 req / min per user)`}
                  </pre>
                </div>
              </Section>

              {/* Service files */}
              <Section title="Key Service Files" iconBg="bg-amber-500/15" isLight={isLight}
                icon={<GitBranch className="w-4 h-4 text-amber-400" />}
              >
                <div className="grid grid-cols-1 gap-2">
                  {SERVICE_FILES.map((f) => (
                    <div key={f.file}
                      className={`flex items-center gap-3 px-4 py-3 rounded-xl border ${border} ${cardBg}
                        shadow-[0_1px_4px_rgba(0,0,0,.06)]`}
                    >
                      <div className="w-1 h-8 rounded-full shrink-0 opacity-70" style={{ background: f.color }} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline gap-1.5 flex-wrap">
                          <span className={`text-[10px] font-mono ${muted}`}>{f.path}</span>
                          <code className="text-[11px] font-mono font-bold" style={{ color: f.color }}>{f.file}</code>
                        </div>
                        <p className={`text-[10px] mt-0.5 ${td}`}>{f.role}</p>
                      </div>
                      <FileText className={`w-3.5 h-3.5 shrink-0 ${muted}`} />
                    </div>
                  ))}
                </div>
              </Section>

              {/* Meeting Notes column layout */}
              <Section title="Meeting Notes — Column Layout" iconBg="bg-[#1a73e8]/15" isLight={isLight}
                icon={<Database className="w-4 h-4 text-[#4da3ff]" />}
              >
                <p className={`text-[11px] leading-relaxed mb-4 ${td}`}>
                  One note per row in the{" "}
                  <a href="https://docs.google.com/spreadsheets/d/15uYsYttv4xSYVszpiQh0mtRy7pvoMOxHLMO5KMEmpSs/edit#gid=320158278"
                    target="_blank" rel="noopener noreferrer" className="text-[#4da3ff] hover:underline font-bold">
                    Meeting Notes
                  </a>{" "}tab.{" "}
                  <strong className="text-amber-500">Renaming this tab breaks note sync.</strong>
                </p>
                <div className={tableWrap}>
                  <table className="w-full text-[11px]">
                    <thead>
                      <tr className={`${cardBg} border-b ${border}`}>
                        <th className={`text-left px-3.5 py-2.5 font-bold ${th} w-12`}>Col</th>
                        <th className={`text-left px-3.5 py-2.5 font-bold ${th}`}>Field</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[
                        ["A","Note ID"],["B","Content / text"],["C","Status (done or blank)"],
                        ["D","Completed timestamp"],["E","Created timestamp"],["F","Author (user email)"],
                        ["G","Color label"],["H","Priority flag"],
                      ].map(([col, field], i) => (
                        <tr key={col} className={`border-t ${border} transition-colors ${rowHover} ${i % 2 === 0 ? rowEven : rowOdd}`}>
                          <td className="px-3.5 py-2.5 font-mono font-bold text-[#4da3ff]">{col}</td>
                          <td className={`px-3.5 py-2.5 ${td}`}>{field}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Section>

              {/* Env vars */}
              <Section title="Environment Variables (Render)" iconBg="bg-slate-500/15" isLight={isLight}
                icon={<Server className="w-4 h-4 text-slate-400" />}
              >
                <div className="space-y-2">
                  {[
                    { key: "GEMINI_API_KEY",    note: "Required — primary vision model for all AI scanning (bill, invoice, timesheet, email, PDF). Tries a fallback chain of free-tier Gemini models before giving up." },
                    { key: "OPENAI_API_KEY",    note: "Optional, paid last resort — only called if EVERY Gemini model in the fallback chain fails (e.g. a free-tier-wide Google outage). Gemini stays primary either way; this just prevents a total outage when it's set." },
                    { key: "GOOGLE_CLIENT_ID",     note: "Required for the Gmail token-refresh feature (silently refreshing a connected Gmail inbox's access token server-side). Without it, that refresh is skipped with a console warning — doesn't affect the main Google Sheets/Drive sign-in." },
                    { key: "GOOGLE_CLIENT_SECRET", note: "Paired with GOOGLE_CLIENT_ID for the same Gmail token-refresh feature." },
                    { key: "VITE_AUTOMATION_RUNNER_URL", note: "Build-time (Vite) var — base URL the Automations Runner tab calls. Defaults to http://localhost:8001 if unset, which only works for local dev." },
                    { key: "Firebase config",   note: "Hardcoded in src/services/googleAuth.ts — acceptable for public Firebase config (not a secret)." },
                    { key: "GCP OAuth Client",  note: "Client ID: 982066512597-d2gruoitkbcvuha47rdbqk0muaf0bm61.apps.googleusercontent.com — GCP project: gen-lang-client-0190927685. Authorized JS origin must include the Render URL." },
                  ].map((v) => (
                    <div key={v.key} className={`flex items-start gap-3 px-4 py-3 rounded-xl border ${border} ${cardBg}`}>
                      <code className="text-[11px] font-mono font-bold text-amber-500 shrink-0 mt-0.5">{v.key}</code>
                      <p className={`text-[11px] leading-relaxed ${td}`}>{v.note}</p>
                    </div>
                  ))}
                </div>
                <p className={`text-[10px] mt-4 ${muted}`}>
                  Last updated 2026-10-02 — keep in sync whenever sheet structure or GCP credentials change.
                  PORT, NODE_ENV, and VERCEL are also read from process.env but are platform-managed
                  (Render sets PORT/NODE_ENV automatically; VERCEL is a dead leftover check from before
                  this app moved to Render) — not something you need to set.
                </p>
              </Section>

              {/* ── Tech Stack ── */}
              <Section title="Tech Stack" iconBg="bg-violet-500/15" isLight={isLight}
                icon={<Layers className="w-4 h-4 text-violet-400" />}
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {[
                    { label: "Frontend", color: "#a78bfa", items: [
                      "React 19 + TypeScript",
                      "Vite 6 (build + dev server)",
                      "Tailwind CSS v4 (@tailwindcss/vite plugin)",
                      "Lucide React (icons)",
                      "Recharts (charts in Hub, Payroll)",
                      "Motion / framer-motion v12",
                      "pdfjs-dist, tesseract.js (PDF & OCR tools)",
                      "html2canvas, html-to-image (screenshots)",
                      "xlsx (spreadsheet export)",
                    ]},
                    { label: "Backend", color: "#4da3ff", items: [
                      "Express 4 (server.ts — API + SPA host)",
                      "tsx (dev runtime), esbuild (production bundle)",
                      "googleapis (Sheets API v4, Drive API)",
                      "firebase (Auth login gate)",
                      "@google/genai (Gemini AI)",
                      "dotenv, vitest",
                      "Single process: Express serves API + built React SPA",
                      "In-memory data store — no database, Sheets is source of truth",
                    ]},
                  ].map(({ label, color, items }) => (
                    <div key={label} className={`rounded-xl border p-4 space-y-2 ${border} ${cardBg}`}>
                      <p className="text-[10px] font-bold uppercase tracking-wider" style={{ color }}>{label}</p>
                      <ul className="space-y-1">
                        {items.map(item => (
                          <li key={item} className={`text-[11px] flex items-start gap-2 ${td}`}>
                            <span className="mt-1.5 w-1 h-1 rounded-full shrink-0" style={{ background: color }} />
                            {item}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </Section>

              {/* ── Page Routes ── */}
              <Section title="Page Routes" iconBg="bg-emerald-500/15" isLight={isLight}
                icon={<GitBranch className="w-4 h-4 text-emerald-400" />}
              >
                <p className={`text-[11px] mb-3 ${td}`}>No React Router — navigation is a <code className={`px-1 py-0.5 rounded text-[10px] font-mono ${codeBg}`}>currentPage</code> string in FinanceContext. <code className={`px-1 py-0.5 rounded text-[10px] font-mono ${codeBg}`}>setCurrentPage(route)</code> is called from sidebar buttons; <code className={`px-1 py-0.5 rounded text-[10px] font-mono ${codeBgBlu}`}>App.tsx</code> routes via a switch.</p>
                <div className={tableWrap}>
                  <table className="w-full text-[11px]">
                    <thead>
                      <tr className={`${cardBg} border-b ${border}`}>
                        <th className={`text-left px-3.5 py-2.5 font-bold ${th} w-[30%]`}>Route key</th>
                        <th className={`text-left px-3.5 py-2.5 font-bold ${th}`}>Page / Component</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[
                        { r: '"hub"',                  d: 'HubPage — KPI cards, AP summary chart, bank totals, recent activity' },
                        { r: '"ap"',                   d: 'APPage — full bill table, entity filter, bucket grouping, inline edit' },
                        { r: '"ap-calendar"',          d: 'PayablesCalendarPage — weekly 7-day grid of bills by due date, entity colors, week navigation' },
                        { r: '"rubys" / "ti"',         d: 'APPage with filterEntityOverride — entity-scoped AP view' },
                        { r: '"banks"',                d: 'BankBalancesPage — account cards per entity, trend indicators' },
                        { r: '"loans"',                d: 'LoansPage — loan cards with outstanding / monthly / maturity' },
                        { r: '"ar"',                   d: 'ARPage — AR invoice checklist (invoice / approval / sent / payment)' },
                        { r: '"statements"',           d: 'BankStatementsPage — monthly statement download checklist' },
                        { r: '"payroll"',              d: 'PayrollPage — weekly pivot from payroll sheet, entity breakdown' },
                        { r: '"calendar"',             d: 'CalendarPage — monthly view, AP due dates, events from Calendar Sheet (calendarLocalEvents)' },
                        { r: '"msdx" / "curcumin" / "fouryr" / "ziglar"', d: 'GasDashboardView — full-page iframe of GAS web app URL from gasUrls' },
                        { r: '"datasync"',             d: 'DataSyncPage — Settings & Data Sync (gear icon)' },
                        { r: '"cc-expenses"',          d: 'CCExpensePage — credit card transactions, adjustments, reconciliation' },
                        { r: '"fouryr-payroll"',       d: 'FourYrPayrollPage — 4YR raw payroll data view' },
                        { r: '"workspace-tools"',      d: 'WorkspacePage — Tools & Sheets tab (Receipt Renamer, PDF Extractor, etc.)' },
                        { r: '"workspace-platforms"', d: 'WorkspacePage — Platforms tab (external SaaS links)' },
                        { r: '"workspace-drive"',     d: 'WorkspacePage — Drive Folders tab (Google Drive shortcuts)' },
                        { r: '"workspace-automations"', d: 'WorkspacePage — Automations tab (Python script runner, live logs, cookie sync)' },
                        { r: '"workspace-report-tracker"', d: 'ReportTrackerPage — recurring report schedule (PHT), auto-checks from sheets/Drive, manual checkboxes + tasks saved to the Report Tracker sheet' },
                        { r: '"member-workspace"',     d: 'MemberWorkspacePage — per-member (Norlan, Micah, Monica) workspace' },
                        { r: '"notes"',                d: 'NotesPage — full notes page (floating widget also shown on all pages)' },
                        { r: '"logs"',                 d: 'LogsPage — action audit log' },
                        { r: '"service-limits"',       d: 'ServiceLimitsPage — Google API quota / usage tracker' },
                        { r: '"help"',                 d: 'HelpPage — this page (FAQ, how-tos, reference docs)' },
                        { r: '"receipt-renamer" / "bank-statement" / "pdf-table-extractor" / "email-scanner"', d: 'Tool pages — AI OCR/parsing utilities, from Workspace → Tools' },
                      ].map(({ r, d }, i) => (
                        <tr key={r} className={`border-t ${border} transition-colors ${rowHover} ${i % 2 === 0 ? rowEven : rowOdd}`}>
                          <td className={`px-3.5 py-2 font-mono font-bold text-[10px] ${isLight ? "text-violet-600" : "text-violet-400"}`}>{r}</td>
                          <td className={`px-3.5 py-2 ${td}`}>{d}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Section>

              {/* ── Data Models ── */}
              <Section title="Data Models (types.ts)" iconBg="bg-amber-500/15" isLight={isLight}
                icon={<Database className="w-4 h-4 text-amber-400" />}
              >
                <p className={`text-[11px] mb-3 ${td}`}>All TypeScript interfaces live in <code className={`px-1 py-0.5 rounded text-[10px] font-mono ${codeBgBlu}`}>src/types.ts</code>. Key fields below — see the file for the full shape.</p>
                <div className="space-y-3">
                  {[
                    { name: "APBill", color: "#a78bfa", fields: [
                      "id, vendor, entity, amount, dueDate, paidDate, method, status",
                      'status: "unpaid" | "paid" | "hold"',
                      "bucket: APBucket (computed client-side from dueDate — NOT in sheet)",
                      "sheet, row (for per-cell write-back to Google Sheets)",
                      "driveViewUrl, driveFileName (attached bill file in Drive)",
                    ]},
                    { name: "BankAccount", color: "#4da3ff", fields: [
                      "id, entity, bank, type, acct, balance, asOf, status, trend, yesterday, row",
                    ]},
                    { name: "Loan", color: "#34d399", fields: [
                      "id, entity, lender, purpose, principal, outstanding, monthly, nextPay, maturity, status, row",
                    ]},
                    { name: "ARItem", color: "#f59e0b", fields: [
                      "id, entity, customer, occurrence, description, month",
                      "invoice, approval, sent, payment (boolean checklist columns)",
                      "dueDate, amount, remarks, row",
                    ]},
                    { name: "SheetMappingConfig", color: "#94a3b8", fields: [
                      "id, module, name, spreadsheetIdOrUrl, tabName",
                      "range field exists in model but is NOT used by liveSheetsFetcher — fetcher uses tab name only (full sheet)",
                    ]},
                    { name: "CalendarLocalEvent", color: "#34d399", fields: [
                      "id, createdDate, weekLabel, date, time, entity, vendor",
                      "description, done, completedAt, row",
                      "Source: Calendar Google Sheet (Events tab) — read via liveSheetsFetcher",
                      "Sheet columns: A=id, B=source, C=title, D=description, E=start_ms, F=end_ms",
                      "G=allDay, H=calName, I=urgency, J=category, K=assigneeId, L=assigneeName",
                      "M=assigneeColor, N=assigneeIds, O=seriesId, P=done (TRUE/FALSE)",
                      "Timestamps in Manila time (UTC+8); midnight = all-day display",
                    ]},
                    { name: "PortalCalendarEvent", color: "#a78bfa", fields: [
                      "id, title, date (YYYY-MM-DD), time, type, description",
                      "entity, isGoogleEvent, done, urgency, assignee",
                      "Source: server.ts localCalendarEvents (portal-only tasks, not from Sheet)",
                      "Currently empty — all calendar events live in the Calendar Sheet",
                    ]},
                    { name: "ExternalLinkItem", color: "#c084fc", fields: [
                      'id, name, url, category ("entities" | "quicklinks"), iconType',
                      "Drives sidebar Quick Links and entity link sections",
                    ]},
                  ].map(({ name, color, fields }) => (
                    <div key={name} className={`rounded-xl border overflow-hidden ${border}`}>
                      <div className={`flex items-center gap-2 px-4 py-2.5 border-b ${border} ${cardBg}`}>
                        <span className="w-2 h-2 rounded-full shrink-0" style={{ background: color }} />
                        <code className="text-[12px] font-mono font-bold" style={{ color }}>{name}</code>
                      </div>
                      <ul className={`px-4 py-3 space-y-1.5 ${isLight ? "bg-slate-50" : "bg-[#070b12]"}`}>
                        {fields.map(f => (
                          <li key={f} className={`text-[11px] font-mono ${td}`}>{f}</li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
                <div className={`mt-3 rounded-xl border px-4 py-3 text-[11px] ${border} ${isLight ? "bg-amber-50 text-amber-700" : "bg-amber-900/10 text-amber-400"}`}>
                  <strong>Important:</strong> The <code className="font-mono">bucket</code> field on APBill is computed client-side from <code className="font-mono">dueDate</code> — it is NOT stored in the sheet. Always recompute it during parsing.
                </div>
              </Section>

              {/* ── Design System ── */}
              <Section title="Design System" iconBg="bg-[#1a73e8]/15" isLight={isLight}
                icon={<BarChart3 className="w-4 h-4 text-[#4da3ff]" />}
              >
                <p className={`text-[11px] mb-3 ${td}`}>No external component library. All components are hand-built with Tailwind CSS v4. A CSS token system is defined inline at the top of each page component's <code className={`px-1 py-0.5 rounded text-[10px] font-mono ${codeBg}`}>return()</code> — always after <code className={`px-1 py-0.5 rounded text-[10px] font-mono ${codeBg}`}>const isLight = theme === "light"</code>.</p>

                <div className={`rounded-xl border overflow-hidden ${border} mb-4`}>
                  <div className={`px-4 py-2.5 border-b text-[10px] font-bold uppercase tracking-wider ${border} ${cardBg} ${muted}`}>CSS Token Pattern — copy to every new page</div>
                  <pre className={`p-4 text-[11px] font-mono leading-[1.85] overflow-x-auto ${isLight ? "bg-slate-50 text-slate-600" : "bg-[#070b12] text-[#5a6a80]"}`}>{`const card     = isLight ? "bg-white border-slate-200"       : "bg-[#0d111a] border-[#1a2235]";
const inner    = isLight ? "bg-slate-50 border-slate-200"     : "bg-[#070b12] border-[#1a2235]";
const divider  = isLight ? "border-slate-100"                 : "border-[#1a2235]";
const heading  = isLight ? "text-slate-900"                   : "text-white";
const sub      = isLight ? "text-slate-500"                   : "text-[#888]";
const muted    = isLight ? "text-slate-400"                   : "text-[#555]";
const label    = isLight ? "text-slate-500"                   : "text-[#666]";
const inp      = \`w-full rounded-lg border px-3 py-2 text-xs focus:outline-none \${
  isLight ? "bg-white border-slate-200 text-slate-900 focus:border-[#1a73e8]"
          : "bg-[#070b12] border-[#1a2235] text-white focus:border-[#1a73e8]"}\`;
const btnGhost = \`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 \${
  isLight ? "bg-slate-100 hover:bg-slate-200 text-slate-600 border border-slate-200"
          : "bg-[#0d111a] hover:bg-[#1a2235] text-[#aaa] hover:text-white border border-[#1a2235]"}\`;`}</pre>
                </div>

                <div className={`rounded-xl border overflow-hidden ${border} mb-4`}>
                  <div className={`px-4 py-2.5 border-b text-[10px] font-bold uppercase tracking-wider ${border} ${cardBg} ${muted}`}>Standard card pattern</div>
                  <pre className={`p-4 text-[11px] font-mono leading-[1.85] overflow-x-auto ${isLight ? "bg-slate-50 text-slate-600" : "bg-[#070b12] text-[#5a6a80]"}`}>{`<div className={\`border rounded-2xl p-6 space-y-4 \${card}\`}>
  <div className="flex items-start gap-3">
    <IconName className="w-4 h-4 text-[#1a73e8] mt-0.5 shrink-0" />
    <div>
      <h3 className={\`text-sm font-bold \${heading}\`}>Section Title</h3>
      <p className={\`text-xs mt-0.5 \${sub}\`}>Subtitle / description</p>
    </div>
  </div>
  {/* content */}
</div>`}</pre>
                </div>

                <div className={`rounded-xl border overflow-hidden ${border}`}>
                  <div className={`px-4 py-2.5 border-b text-[10px] font-bold uppercase tracking-wider ${border} ${cardBg} ${muted}`}>Core color palette (dark theme)</div>
                  <div className={`p-4 grid grid-cols-2 sm:grid-cols-3 gap-2 ${isLight ? "bg-slate-50" : "bg-[#070b12]"}`}>
                    {[
                      { label: "Page bg",     val: "#070b12" },
                      { label: "Card bg",     val: "#0d111a" },
                      { label: "Border",      val: "#1a2235" },
                      { label: "Accent blue", val: "#1a73e8" },
                      { label: "Emerald",     val: "#10b981" },
                      { label: "Amber",       val: "#f59e0b" },
                      { label: "Violet",      val: "#8b5cf6" },
                      { label: "Teal (MSDx)", val: "#14b8a6" },
                      { label: "Danger red",  val: "#ef4444" },
                    ].map(({ label: lbl, val }) => (
                      <div key={lbl} className={`flex items-center gap-2.5 px-3 py-2 rounded-lg border ${border}`}>
                        <span className="w-4 h-4 rounded shrink-0 border border-white/10" style={{ background: val }} />
                        <div>
                          <p className={`text-[10px] font-semibold ${isLight ? "text-slate-700" : "text-slate-300"}`}>{lbl}</p>
                          <p className={`text-[9px] font-mono ${muted}`}>{val}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </Section>

              {/* ── Rebuild Notes ── */}
              <Section title="Rebuild Notes" iconBg="bg-red-500/15" isLight={isLight}
                icon={<Wrench className="w-4 h-4 text-red-400" />}
              >
                <div className="space-y-3">
                  <div className={`rounded-xl border px-4 py-3.5 space-y-2 ${border} ${cardBg}`}>
                    <p className={`text-[10px] font-bold uppercase tracking-wider text-emerald-500`}>What's complete and working</p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-1">
                      {[
                        "All pages in the routing table",
                        "Google OAuth 2-way sync (pull + push per module)",
                        "Firebase login gate",
                        "Auto-push (edits instantly write to Sheets)",
                        "Sheet Continuity (usage check, clone, 3-layer switch)",
                        "Bill Copy Recovery (Drive scan → re-link)",
                        "Integration test endpoint + Vitest suite",
                        "Integration Test button in Settings page",
                        "GAS Dashboard iframe views (all 4 entities)",
                        "CC Expenses page (separate CC Expense sheet)",
                        "Portal audit (48-hour health check modal)",
                        "Light/dark theme toggle",
                        "Ctrl+K global search",
                        "Member workspaces (Norlan, Micah, Monica)",
                        "Floating notes widget",
                        "Shared config sheet (cross-user gasUrls, sheetMappings)",
                        "Invoice submission schedule (52 events 2026–2028) in Calendar Sheet",
                        "AR + AP calendar chips grouped per day; paid items auto-hidden",
                        "Payables Calendar entity badges — TI sub-entities (4G, 4YR, E1, Corner) shown correctly",
                        "GAS Dashboard URLs persist across page loads and multi-user sessions (merge-only config sync)",
                        "CC Expenses CSV BOM stripping — QuickBooks/bank exports parse correctly",
                        "CC Expenses auto-load from source sheet — page reads the CC source sheet (Raw Data tab) on open; confirming a CSV upload also writes it to the source sheet so data persists across reloads and users",
                        "CC Expenses 'Manage Cards' — fully user-managed account filter list (no hardcoded patterns), add/remove/edit via header panel, saved to localStorage",
                        "CC Expenses Dashboard week filter — 'Filter Week:' dropdown in H3 filters all KPIs and per-company amounts by week; column L (Week) in Raw Data auto-populated on sync from transaction dates",
                        "Negative-amount TI bills route to their correct sub-entity bucket (no more rogue 'TI Bills' bucket)",
                      ].map(item => (
                        <div key={item} className={`flex items-start gap-1.5 text-[11px] py-0.5 ${td}`}>
                          <span className="text-emerald-500 mt-0.5 shrink-0">✓</span>
                          {item}
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className={`rounded-xl border px-4 py-3.5 space-y-2 ${border} ${isLight ? "bg-amber-50" : "bg-amber-900/10"}`}>
                    <p className={`text-[10px] font-bold uppercase tracking-wider text-amber-500`}>Critical quirks — do not break these</p>
                    <ul className="space-y-2">
                      {[
                        { k: "AP multi-tab merge", v: 'Bills from three tabs (Ruby\'s Bills, TI Bills, MSDX Bills) are merged into one apBills array. Entity is detected from the tab name stored in bill.sheet — not from a column.' },
                        { k: "Per-cell writes use bill.row", v: 'bill.row is a 1-indexed row within the fetched range. Preserve this field — it\'s what makes "mark paid" write to the correct sheet row.' },
                        { k: "getEffectiveDriveToken()", v: 'Caches the last valid OAuth token server-side (~55 min). Required for scheduled sync and the integration test to work without a live browser session.' },
                        { k: "bucket is computed, not stored", v: 'The bucket field (past-due, this-week, paid…) is computed client-side from dueDate. It does NOT exist in the sheet. Always recompute it during parse.' },
                        { k: "Range field is vestigial", v: 'SheetMappingConfig.range exists in the data model but liveSheetsFetcher.ts uses only the tab name (returns full sheet). Do not add row/column limits.' },
                        { k: "GAS URLs are cross-user", v: 'gasUrls changes are written to the shared _config tab in the logs sheet so all users on all devices see the same URLs immediately.' },
                        { k: "Calendar Sheet is the single source", v: 'All calendar events (including the 52 invoice submission events) live in the Calendar Google Sheet Events tab. localCalendarEvents in server.ts is intentionally empty — do not seed events there. The sheet is read via liveSheetsFetcher → calendarLocalEvents. done/assignee columns (P, L) are in the sheet.' },
                        { k: "AR/AP calendar chips are grouped + payment-gated", v: 'AP bills excluded from calendar when status === "paid". AR items excluded when payment === true. Both grouped into one summary chip per day (like "🧾 AR (2)" or "📋 AP Bills (3)") — not individual chips per item. Clicking a chip opens a read-only detail modal listing all items for that day.' },
                        { k: "Mobile calendar: per-day card agenda list", v: 'On mobile (< sm breakpoint), the 7-column month grid is hidden (sm:hidden). Instead, a scrollable per-day card agenda list is shown: only days with at least one event appear; each card shows the day number + weekday, a count badge, and full readable rows for each event (AP bill = vendor + amount, AR = customer + amount, Calendar event = icon + full name + time + assignee + urgency badge). Tapping any event row opens the existing detail modal. Desktop retains the 7-column month grid.' },
                      ].map(({ k, v }) => (
                        <li key={k} className="space-y-0.5">
                          <span className={`text-[11px] font-bold ${isLight ? "text-amber-700" : "text-amber-400"}`}>{k}</span>
                          <p className={`text-[11px] ${isLight ? "text-amber-800" : "text-amber-300/70"}`}>{v}</p>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </Section>
            </>
          )}

        </div>
      </div>
    </div>
  );
};
