/*
 * Daily Todo v5 multi-user backend.
 *
 * This is NOT authentication. The app asks for a name and uses a generated
 * local user ID. The same user ID is stored in the browser and in Sheets.
 *
 * For a trusted family/personal app this is intentionally lightweight.
 *
 * Create a Google Sheet, paste its ID below, run setup(), then deploy as
 * a Web App: Execute as Me, Who has access: Anyone.
 */

const SHEET_ID = "1_VfWuudD3PiitB5Oi4WZhCTjdkrf7gUTLxluoXgj0JE";
const USERS_SHEET = "Users";
const TASKS_SHEET = "Tasks";
const DAYS_SHEET = "Completions";

function normalizeUserName_(name) {
  return String(name || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

function setup() {
  const ss = SpreadsheetApp.openById(SHEET_ID);

  ensureSheet_(ss, USERS_SHEET, [
    "UserID","Name","CreatedAt","LastSeen"
  ]);

  ensureSheet_(ss, TASKS_SHEET, [
    "UserID","TaskID","Title","Active","ScheduleType",
    "ScheduledDate","ScheduledTime","CreatedAt",
    "Category","Weekdays","SortOrder","ArchivedAt",
    "DueTime","DeletedAt","UpdatedAt"
  ]);

  ensureSheet_(ss, DAYS_SHEET, [
    "UserID","Date","TaskID","Completed","CompletedAt","Status"
  ]);
}

/*
 * Creates the sheet if missing, and widens an existing one when new columns
 * are added to the schema. Existing rows keep their values and simply gain
 * blank cells in the new columns.
 */
function ensureSheet_(ss, name, headers) {
  const sheet = ss.getSheetByName(name) || ss.insertSheet(name);

  if (sheet.getMaxColumns() < headers.length) {
    sheet.insertColumnsAfter(sheet.getMaxColumns(), headers.length - sheet.getMaxColumns());
  }

  if (sheet.getLastRow() === 0) {
    sheet.appendRow(headers);
    return;
  }

  if (sheet.getLastColumn() < headers.length) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  }
}

function doGet(e) {
  const action = e.parameter.action || "health";

  if (action === "read") {
    const rawUserId = e.parameter.userId || "";
    const userId = normalizeUserName_(rawUserId);

    if (!userId) {
      return jsonp_(
        errorResponse_("MISSING_USER_ID", "Missing userId"),
        e.parameter.callback
      );
    }

    return jsonp_(readUser_(userId), e.parameter.callback);
  }

  return json_({
    ok: true,
    service: "Daily Todo API",
    multiUser: true,
    identity: "name",
    serverTime: new Date().toISOString()
  });
}

function doPost(e) {
  let body;

  try {
    body = JSON.parse((e.postData && e.postData.contents) || "{}");
  } catch (err) {
    return json_(errorResponse_("BAD_JSON", "Request body is not valid JSON"));
  }

  if (body.action !== "save") {
    return json_(errorResponse_("UNKNOWN_ACTION", "Unknown action: " + body.action));
  }

  if (!body.user || !String(body.user.name || "").trim()) {
    return json_(errorResponse_("MISSING_USER", "Missing user.name"));
  }

  body.user.name = String(body.user.name).trim().replace(/\s+/g, " ");
  body.user.id = normalizeUserName_(body.user.name);

  try {
    const result = saveUser_(body);

    return json_({
      ok: true,
      userId: body.user.id,
      tasksCount: result.tasksCount,
      daysCount: result.daysCount,
      updatedAt: result.updatedAt,
      serverTime: new Date().toISOString()
    });
  } catch (err) {
    return json_(errorResponse_("SAVE_FAILED", String(err)));
  }
}

function errorResponse_(code, message) {
  return { ok: false, error: { code: code, message: message } };
}

function saveUser_(body) {
  setup();

  const ss = SpreadsheetApp.openById(SHEET_ID);
  const usersSheet = ss.getSheetByName(USERS_SHEET);
  const tasksSheet = ss.getSheetByName(TASKS_SHEET);
  const daysSheet = ss.getSheetByName(DAYS_SHEET);

  const userId = normalizeUserName_(body.user.name);
  const updatedAt = new Date();

  upsertUser_(usersSheet, body.user, updatedAt);

  const taskRows = (body.tasks || []).map(t => [
    userId,
    String(t.id),
    String(t.title || ""),
    t.active !== false,
    t.scheduleType || "daily",
    t.scheduledDate || "",
    t.scheduledTime || "",
    t.createdAt || "",
    t.category || "",
    Array.isArray(t.weekdays) ? t.weekdays.join(",") : "",
    typeof t.order === "number" ? t.order : "",
    t.archivedAt || "",
    t.dueTime || "",
    t.deletedAt || "",
    t.updatedAt || t.createdAt || ""
  ]);

  /*
   * A day entry is stored as a boolean, an optional timestamp and an explicit
   * status. Keeping the timestamp in its own text column means Sheets can't
   * reinterpret the boolean column, and old rows without a status still read
   * back correctly because a blank status with Completed=TRUE means "done".
   */
  const dayRows = [];
  Object.keys(body.days || {}).forEach(date => {
    Object.keys(body.days[date] || {}).forEach(taskId => {
      const value = body.days[date][taskId];
      if (!value) return;

      const parsed = parseDayValue_(value);

      dayRows.push([
        userId,
        date,
        String(taskId),
        parsed.status === "done",
        parsed.at,
        parsed.status
      ]);
    });
  });

  /*
   * Merged, never replaced. A device that has been offline for a week pushes
   * a payload that simply doesn't mention anything created elsewhere since;
   * overwriting the user's rows with it deleted all of that. Merging by key
   * means an old payload can at worst lose an argument about a row it does
   * know, and can never remove one it has never heard of.
   */
  mergeRowsForUser_(
    tasksSheet,
    userId,
    function (r) { return String(r[1]); },
    function (r) { return rowStamp_(r[14]) || rowStamp_(r[7]); },
    taskRows
  );

  mergeRowsForUser_(
    daysSheet,
    userId,
    function (r) { return normalizeDate_(r[1]) + "|" + String(r[2]); },
    function (r) { return rowStamp_(r[4]); },
    dayRows
  );

  return {
    tasksCount: taskRows.length,
    daysCount: dayRows.length,
    updatedAt: updatedAt.toISOString()
  };
}

function upsertUser_(sheet, user, updatedAt) {
  const userId = normalizeUserName_(user.name);
  const values = sheet.getDataRange().getValues();

  for (let i = 1; i < values.length; i++) {
    if (normalizeUserName_(values[i][0]) === userId) {
      sheet.getRange(i + 1, 1, 1, 4).setValues([[
        userId,
        String(user.name).trim().replace(/\s+/g, " "),
        user.createdAt || values[i][2] || updatedAt.toISOString(),
        updatedAt
      ]]);

      return;
    }
  }

  sheet.appendRow([
    userId,
    String(user.name).trim().replace(/\s+/g, " "),
    user.createdAt || updatedAt.toISOString(),
    updatedAt
  ]);
}

function readUser_(userId) {
  setup();

  userId = normalizeUserName_(userId);

  const ss = SpreadsheetApp.openById(SHEET_ID);

  const users = ss
    .getSheetByName(USERS_SHEET)
    .getDataRange()
    .getValues();

  const tasks = ss
    .getSheetByName(TASKS_SHEET)
    .getDataRange()
    .getValues();

  const days = ss
    .getSheetByName(DAYS_SHEET)
    .getDataRange()
    .getValues();

  const user = users
    .slice(1)
    .find(r => normalizeUserName_(r[0]) === userId);

  if (!user) {
    return {
      ok: true,
      found: false,
      user: null,
      tasks: [],
      days: {},
      serverTime: new Date().toISOString()
    };
  }

  const taskList = tasks
    .slice(1)
    .filter(r => normalizeUserName_(r[0]) === userId)
    .map(r => ({
      id: String(r[1]),
      title: String(r[2] || ""),
      active: r[3] !== false && String(r[3]).toUpperCase() !== "FALSE",
      scheduleType: String(r[4] || "daily"),
      scheduledDate: r[5] ? normalizeDate_(r[5]) : null,
      scheduledTime: r[6] ? normalizeTime_(r[6]) : null,
      createdAt: r[7] ? String(r[7]) : null,
      category: r[8] ? String(r[8]) : null,
      weekdays: r[9] === "" || r[9] === undefined || r[9] === null
        ? null
        : String(r[9]).split(",").filter(String).map(Number),
      order: r[10] === "" || r[10] === undefined || r[10] === null ? undefined : Number(r[10]),
      archivedAt: r[11] ? String(r[11]) : undefined,
      dueTime: r[12] ? normalizeTime_(r[12]) : null,
      deletedAt: r[13] ? normalizeTimestamp_(r[13]) : undefined,
      updatedAt: r[14] ? normalizeTimestamp_(r[14]) : undefined
    }));

  const completionMap = {};

  days
    .slice(1)
    .filter(r => normalizeUserName_(r[0]) === userId)
    .forEach(r => {
      const date = normalizeDate_(r[1]);

      const done = r[3] === true || String(r[3]).toUpperCase() === "TRUE";

      // Rows written before the Status column existed have a blank status,
      // so fall back to the boolean for them.
      const status = String(r[5] || (done ? "done" : "")).toLowerCase();
      if (!status) return;

      if (!completionMap[date]) {
        completionMap[date] = {};
      }

      // Prefer the recorded timestamp so time-of-day analytics survive a
      // round trip; fall back to a plain true for rows saved before it.
      const at = r[4] ? normalizeTimestamp_(r[4]) : "";

      if (status === "done") {
        completionMap[date][String(r[2])] = at || true;
        return;
      }

      // An "open" row is a stamped clear, not an absence — it has to travel
      // so another device's stale tick doesn't win the merge.
      completionMap[date][String(r[2])] =
        status + "@" + (at || new Date().toISOString());
    });

  const lastSeen = user[3]
    ? (user[3] instanceof Date ? user[3].toISOString() : String(user[3]))
    : null;

  return {
    ok: true,
    found: true,
    user: {
      id: userId,
      name: String(user[1]),
      createdAt: user[2] ? String(user[2]) : null
    },
    tasks: taskList,
    days: completionMap,
    updatedAt: lastSeen,
    serverTime: new Date().toISOString()
  };
}

/*
 * "failed@<iso>" / "open@<iso>" / "<iso>" / true  →  { status, at }
 */
function parseDayValue_(value) {
  if (typeof value !== "string") return { status: "done", at: "" };

  if (value.indexOf("failed@") === 0) {
    return { status: "failed", at: value.slice(7) };
  }

  if (value.indexOf("open@") === 0) {
    return { status: "open", at: value.slice(5) };
  }

  return { status: "done", at: value };
}

function rowStamp_(value) {
  if (!value && value !== 0) return 0;
  if (value instanceof Date) return value.getTime();

  const at = new Date(String(value)).getTime();
  return isNaN(at) ? 0 : at;
}

/*
 * Merges newRows into the rows this user already has, keyed by keyOf() and
 * resolved by stampOf() — the later write wins, ties go to the incoming row.
 * Rows belonging to other users, and rows of this user that newRows says
 * nothing about, are carried through untouched.
 *
 * Deletions travel as tombstone rows (DeletedAt set), so nothing is ever
 * removed from the sheet by a sync. The sheet is the durable record.
 */
function mergeRowsForUser_(sheet, userId, keyOf, stampOf, newRows) {
  userId = normalizeUserName_(userId);

  const lastRow = sheet.getLastRow();
  const lastCol = sheet.getLastColumn();
  const headerRow = sheet.getRange(1, 1, 1, lastCol).getValues();

  const existing = lastRow > 1
    ? sheet.getRange(2, 1, lastRow - 1, lastCol).getValues()
    : [];

  const otherUsers = [];
  const mine = {};
  const order = [];

  existing.forEach(function (r) {
    if (normalizeUserName_(r[0]) !== userId) {
      otherUsers.push(r);
      return;
    }

    const key = keyOf(r);

    // A duplicate key can only be leftover damage from an earlier write; keep
    // whichever copy is newer rather than letting both survive.
    if (!(key in mine)) order.push(key);
    else if (stampOf(r) < stampOf(mine[key])) return;

    mine[key] = r;
  });

  newRows.forEach(function (row) {
    const key = keyOf(row);

    if (!(key in mine)) {
      order.push(key);
      mine[key] = row;
      return;
    }

    if (stampOf(row) >= stampOf(mine[key])) mine[key] = row;
  });

  // Every row handed to setValues must be exactly lastCol wide, which won't
  // hold if the sheet has extra columns beyond the schema.
  const pad = function (row) {
    const copy = row.slice(0, lastCol);
    while (copy.length < lastCol) copy.push("");
    return copy;
  };

  const merged = order.map(function (key) { return mine[key]; });
  const allRows = otherUsers.map(pad).concat(merged.map(pad));

  sheet.clearContents();
  sheet.getRange(1, 1, 1, lastCol).setValues(headerRow);

  if (allRows.length) {
    sheet.getRange(2, 1, allRows.length, lastCol).setValues(allRows);
  }
}

function json_(data) {
  return ContentService.createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}

function jsonp_(data, callback) {
  if (!callback) return json_(data);

  if (!/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(callback)) {
    return json_(errorResponse_("BAD_CALLBACK", "Invalid callback"));
  }

  return ContentService.createTextOutput(
    `${callback}(${JSON.stringify(data)});`
  ).setMimeType(ContentService.MimeType.JAVASCRIPT);
}

function normalizeDate_(value) {
  if (value instanceof Date) {
    return Utilities.formatDate(
      value,
      Session.getScriptTimeZone(),
      "yyyy-MM-dd"
    );
  }
  return String(value).slice(0,10);
}

function normalizeTimestamp_(value) {
  if (value instanceof Date) return value.toISOString();
  return String(value);
}

function normalizeTime_(value) {
  if (value instanceof Date) {
    return Utilities.formatDate(
      value,
      Session.getScriptTimeZone(),
      "HH:mm"
    );
  }
  return String(value).slice(0,5);
}
