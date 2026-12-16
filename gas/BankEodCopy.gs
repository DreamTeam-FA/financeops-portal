/**
 * BankEodCopy.gs — Bank Balances "Yesterday" copy that runs inside Google, with no server, portal or sign-in needed.
 *
 * What it does, once a day between 4:00 pm and 5:00 pm Philippine time:
 *   for every account row on the "Bank Balances" tab:  Yesterday (col D) = Balance (col C)
 * It writes NOTHING else: not the balance, not the Updated date (col E).
 *
 * Double-run guard: it writes the PHT date of its last run into H1 (label in G1). The portal server's own copy
 * (server.ts, runEODBankCopy) reads and writes the same cell, so whichever runs first wins and the other skips.
 *
 * SET UP (once, takes 2 minutes)
 *   1. Open the "Main F&A" spreadsheet > Extensions > Apps Script.
 *   2. Add a new script file, paste this whole file, Save.
 *   3. Choose the function  installBankEodTrigger  and press Run. Approve the permissions when Google asks
 *      (it only needs to edit this spreadsheet).
 *   4. Done. To test right now: run  copyBalanceToYesterday  (it skips if today's copy already happened).
 *   To remove the schedule later: run  removeBankEodTrigger.
 */

var BANK_TAB = 'Bank Balances';
var BANK_TZ = 'Asia/Manila';
var BANK_LAST_ROW = 50;                       // same range as the portal (A1:E50)
var LOG_SHEET_ID = '19ColN3UOnuGbk1CkHtZswxPZf7oj7Zs2pKaqmGlN4m8'; // portal "Activity Log" (optional, best effort)

function copyBalanceToYesterday() {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(BANK_TAB);
  if (!sh) throw new Error('Tab "' + BANK_TAB + '" not found');
  var today = Utilities.formatDate(new Date(), BANK_TZ, 'yyyy-MM-dd');
  if (String(sh.getRange('H1').getDisplayValue()).trim() === today) return 'already ran today';

  var last = Math.min(sh.getLastRow(), BANK_LAST_ROW);
  if (last < 2) return 'no rows';
  var cd = sh.getRange(2, 3, last - 1, 2).getValues();         // C:D (Balance, Yesterday)
  var out = cd.map(function (r) { return [typeof r[0] === 'number' ? r[0] : r[1]]; }); // only rows with a numeric balance change D
  sh.getRange(2, 4, last - 1, 1).setValues(out);                // column D only
  sh.getRange('G1:H1').setValues([['EOD copy last run (PHT date)', today]]);

  var n = cd.filter(function (r) { return typeof r[0] === 'number'; }).length;
  try {
    SpreadsheetApp.openById(LOG_SHEET_ID).getSheetByName('Activity Log').appendRow([
      Utilities.formatDate(new Date(), BANK_TZ, 'M/d/yyyy, h:mm:ss a'),
      'apps-script (EOD)', 'Bank EOD Copy',
      n + ' account(s) copied balance→yesterday (col C→D), 0 failed. PHT date: ' + today + '.'
    ]);
  } catch (e) { /* logging is optional */ }
  return n + ' accounts copied';
}

function installBankEodTrigger() {
  removeBankEodTrigger();
  ScriptApp.newTrigger('copyBalanceToYesterday').timeBased().everyDays(1).atHour(16).inTimezone(BANK_TZ).create(); // runs 4-5 pm PHT
}

function removeBankEodTrigger() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'copyBalanceToYesterday') ScriptApp.deleteTrigger(t);
  });
}
