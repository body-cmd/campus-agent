import assert from "node:assert/strict";
import test from "node:test";
import { calendarFile } from "../static/timetable.js";
import {
  MAX_IMPORT_BYTES, MAX_IMPORT_ROWS, parseTimetableImport, previewImportRows, scheduleOverlaps,
} from "../static/timetable-import.js";

const encoder = new TextEncoder();
const csvHeader = "name,weekday,start,end,location\n";
const calendarHeader = "BEGIN:VCALENDAR\r\nVERSION:2.0\r\n";
const calendarFooter = "END:VCALENDAR\r\n";
const course = (name, weekday, start, end, location = "") => ({ name, weekday, start, end, location });
const file = (ext, text) => parseTimetableImport(`schedule.${ext}`, encoder.encode(text));
const calendar = (...events) => calendarHeader + events.join("") + calendarFooter;
function event(...properties) {
  return ["BEGIN:VEVENT", ...properties, "END:VEVENT", ""].join("\r\n");
}
function weeklyEvent(...properties) {
  return event("SUMMARY:Mathematics", "DTSTART:20250106T090000", "DTEND:20250106T100000", ...properties);
}

test("CSV reads Unicode aliases, reordered headers, escaped quotes, and multiline values", () => {
  const text = [
    "\ufeffweekday,Start,end,Name,location",
    ' mar.,9:00,10:15,"Séminaire, ""sciences""","Bâtiment A\r\n2e étage"',
    "7,12:30,13:45,日曜講義",
    "",
  ].join("\r\n");
  assert.deepEqual(file("CSV", text), {
    format: "csv",
    rows: [
      { number: 2, course: course('Séminaire, "sciences"', 2, "09:00", "10:15", "Bâtiment A\n2e étage") },
      { number: 4, course: course("日曜講義", 7, "12:30", "13:45") },
    ],
  });
  assert.deepEqual(file("csv", "name,weekday,start,end\n한국어,수,09:00,10:00").rows[0].course,
    course("한국어", 3, "09:00", "10:00"));
});

test("CSV reports malformed rows without discarding valid rows after them", () => {
  const result = file("csv", csvHeader + [
    '"Bad quote"tail,5,09:00,10:00,',
    "Bad columns,5,09:00",
    "Bad day,0,09:00,10:00,",
    "Missing hour,WE,:30,10:00,",
    "Overnight,wed,23:59,00:30,",
    ",jueves,09:00,10:00,",
    "Not timestamped,Thu,09:00,10:60,",
    "Music,木,09:00,10:00,",
    '"Unfinished,mon,09:00,10:00,',
  ].join("\n"));
  assert.deepEqual(result.rows, [
    { number: 2, name: "Bad quote", error: "csvQuotes" },
    { number: 3, name: "Bad columns", error: "csvColumns" },
    { number: 4, name: "Bad day", error: "csvWeekday" },
    { number: 5, name: "Missing hour", error: "csvTime" },
    { number: 6, name: "Overnight", error: "csvTime" },
    { number: 7, name: "", error: "nameRequired" },
    { number: 8, name: "Not timestamped", error: "csvTime" },
    { number: 9, course: course("Music", 4, "09:00", "10:00") },
    { number: 10, name: "Unfinished,mon,09:00,10:00,", error: "csvQuotes" },
  ]);
  assert.deepEqual(file("csv", "name,weekday,start,location\n"), { error: "csvHeader" });
  assert.deepEqual(file("csv", "name,weekday,start,end,NAME\n"), { error: "csvHeader" });
  assert.deepEqual(file("csv", csvHeader), { error: "emptyImport" });
});

test("import enforces format, strict UTF-8, byte limits, and expanded row limits", () => {
  assert.deepEqual(file("tsv", csvHeader), { error: "fileType" });
  assert.deepEqual(parseTimetableImport("broken.csv", Uint8Array.of(0xff)), { error: "fileEncoding" });
  assert.deepEqual(parseTimetableImport("large.ics", new Uint8Array(MAX_IMPORT_BYTES + 1)), { error: "fileTooLarge" });
  const csv = csvHeader + "Art,MO,09:00,10:00,\n".repeat(MAX_IMPORT_ROWS);
  assert.deepEqual(file("csv", csv).rows.at(-1), { number: MAX_IMPORT_ROWS + 1, course: course("Art", 1, "09:00", "10:00") });
  assert.deepEqual(file("csv", csv + "Math,2,09:00,10:00,\n"), { error: "tooManyRows" });
  const allDays = weeklyEvent("RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR,SA,SU");
  assert.deepEqual(file("ics", calendar(allDays.repeat(Math.floor(MAX_IMPORT_ROWS / 7) + 1))), { error: "tooManyRows" });
});

test("calendar weekly rules preserve written wall times and expand BYDAY", () => {
  const zoned = event(
    'SUMMARY;ALTREP="cid:schedule@example.test":Chemistry',
    'DTSTART;TZID="Campus:Testing":20250106T090000',
    'DTEND;TZID="Campus:Testing":20250106T100000',
    "RRULE:FREQ=WEEKLY;INTERVAL=1;BYDAY=MO,WE,FR;WKST=SU;UNTIL=20250401T000000Z",
    "BEGIN:VALARM", "SUMMARY:Reminder", "END:VALARM",
  );
  const utc = event("SUMMARY:Choir", "DTSTART:20250105T190000Z", "DTEND:20250105T200000Z");
  const weekly = weeklyEvent("RRULE:FREQ=WEEKLY;COUNT=3");
  assert.deepEqual(file("ics", calendar(zoned, utc, weekly)), {
    format: "ics",
    rows: [
      { number: 1, course: course("Chemistry", 1, "09:00", "10:00") },
      { number: 1, course: course("Chemistry", 3, "09:00", "10:00") },
      { number: 1, course: course("Chemistry", 5, "09:00", "10:00") },
      { number: 2, course: course("Choir", 7, "19:00", "20:00") },
      { number: 3, course: course("Mathematics", 1, "09:00", "10:00") },
    ],
  });
});

test("calendar rejects recurrence it cannot represent without dropping otherwise valid events", () => {
  const unsupported = [
    ["RRULE:FREQ=DAILY"],
    ["RRULE:FREQ=WEEKLY;INTERVAL=3"],
    ["RRULE:FREQ=WEEKLY;BYDAY=1MO"],
    ["RRULE:FREQ=WEEKLY;BYDAY=TU"],
    ["RRULE:FREQ=WEEKLY;BYDAY=MO,MO"],
    ["RRULE:FREQ=WEEKLY;BYHOUR=10"],
    ["RRULE:FREQ=WEEKLY;COUNT=3;UNTIL=20250401T000000Z"],
    ["RRULE:FREQ=WEEKLY;FREQ=WEEKLY"],
    ["RRULE:FREQ=WEEKLY", "RRULE:FREQ=WEEKLY"],
    ["RRULE:FREQ=WEEKLY", "EXDATE:BADDATE"],
    ["RDATE:20250113T090000"],
    ["UID:lecture@example.test", "RRULE:FREQ=WEEKLY;BYDAY=MO"],
    ["UID:lecture@example.test", "RECURRENCE-ID:20250113T090000"],
  ];
  const result = file("ics", calendar(...unsupported.map(properties => weeklyEvent(...properties)), weeklyEvent()));
  assert.deepEqual(result.rows, [
    ...unsupported.map((_, index) => ({ number: index + 1, name: "Mathematics", error: "recurrence" })),
    { number: unsupported.length + 1, course: course("Mathematics", 1, "09:00", "10:00") },
  ]);
});

test("calendar supports biweekly INTERVAL=2, DURATION, and EXDATE", () => {
  const result = file("ics", calendar(
    event("SUMMARY:Odd Lab", "DTSTART:20250106T090000", "DURATION:PT1H30M", "RRULE:FREQ=WEEKLY;INTERVAL=2"),
    event("SUMMARY:Even Lab", "DTSTART:20250113T090000", "DURATION:PT90M", "RRULE:FREQ=WEEKLY;INTERVAL=2"),
    weeklyEvent("RRULE:FREQ=WEEKLY", "EXDATE;VALUE=DATE:20250127,20250113", "EXDATE:20250203T090000"),
    event("SUMMARY:Short Quiz", "DTSTART:20250107T140000", "DURATION:PT45M"),
    event("SUMMARY:Bad Duration", "DTSTART:20250107T140000", "DURATION:P1D"),
    event("SUMMARY:Sec Duration", "DTSTART:20250107T140000", "DURATION:PT1H0M15S"),
    event("SUMMARY:Both End", "DTSTART:20250107T140000", "DTEND:20250107T150000", "DURATION:PT1H"),
  ));
  assert.deepEqual(result.rows, [
    { number: 1, course: { ...course("Odd Lab", 1, "09:00", "10:30"), interval: 2, parity: "even" } },
    { number: 2, course: { ...course("Even Lab", 1, "09:00", "10:30"), interval: 2, parity: "odd" } },
    { number: 3, course: { ...course("Mathematics", 1, "09:00", "10:00"), exdates: ["2025-01-13", "2025-01-27", "2025-02-03"] } },
    { number: 4, course: course("Short Quiz", 2, "14:00", "14:45") },
    { number: 5, name: "Bad Duration", error: "crossMidnight" },
    { number: 6, name: "Sec Duration", error: "calendarSeconds" },
    { number: 7, name: "Both End", error: "calendarTime" },
  ]);
  assert.equal(scheduleOverlaps(result.rows[0].course, result.rows[1].course), false);
  assert.equal(scheduleOverlaps(result.rows[0].course, result.rows[2].course), true);
});

test("calendar supplies row reasons for all-day, cross-day, and invalid timed events", () => {
  const result = file("ics", calendar(
    event("SUMMARY:Festival", "DTSTART;VALUE=DATE:20250106", "DTEND;VALUE=DATE:20250107"),
    event("SUMMARY:Night class", "DTSTART:20250106T230000", "DTEND:20250107T010000"),
    event("SUMMARY:Bad day", "DTSTART:20250229T090000", "DTEND:20250229T100000"),
    event("SUMMARY:Zero Duration", "DTSTART:20250106T090000", "DURATION:PT0M"),
    event("SUMMARY:Seconds", "DTSTART:20250106T090011", "DTEND:20250106T100000"),
    weeklyEvent("STATUS:CANCELLED"),
  ));
  assert.deepEqual(result.rows, [
    { number: 1, name: "Festival", error: "allDay" },
    { number: 2, name: "Night class", error: "crossMidnight" },
    { number: 3, name: "Bad day", error: "calendarTime" },
    { number: 4, name: "Zero Duration", error: "calendarTime" },
    { number: 5, name: "Seconds", error: "calendarSeconds" },
    { number: 6, name: "Mathematics", error: "cancelledEvent" },
  ]);
  assert.deepEqual(file("ics", calendarHeader + weeklyEvent()), { error: "calendarStructure" });
  assert.deepEqual(file("ics", calendar()), { error: "emptyImport" });
});

test("calendar unfolds legacy line breaks inside UTF-8 characters before decoding", () => {
  const bytes = Buffer.from(calendar(weeklyEvent("LOCATION:教室")));
  const fold = bytes.indexOf("教") + 1;
  const splitCharacter = Buffer.concat([bytes.subarray(0, fold), Buffer.from("\r\n\t"), bytes.subarray(fold)]);
  assert.deepEqual(parseTimetableImport("schedule.ics", splitCharacter).rows[0].course,
    course("Mathematics", 1, "09:00", "10:00", "教室"));
});

test("preview distinguishes duplicates, stored and incoming overlaps, and adjacent courses", () => {
  const existing = course("Writing", 1, "08:00", "09:00");
  const result = file("csv", csvHeader + [
    "Writing,mo,08:00,09:00,",
    "Overlap,mon,08:45,09:30,",
    "Adjacent,mon,09:00,10:00,Room 42",
    "Adjacent,1,09:00,10:00,Room 42",
    "Incoming A,tu,10:15,11:00,",
    "Incoming B,tue,10:45,11:30,",
    "Different day,wed,10:45,11:30,",
    "Bad day,0,10:45,11:30,",
  ].join("\n"));
  const rows = previewImportRows(result.rows, [existing]);
  assert.deepEqual(rows.map(row => row.state), [
    "duplicate", "conflict", "addable", "duplicate", "conflict", "conflict", "addable", "invalid",
  ]);
  assert.deepEqual(rows[1].clash, existing);
  assert.deepEqual(rows[4].incomingClash, { number: 7, name: "Incoming B" });
  assert.deepEqual(rows[5].incomingClash, { number: 6, name: "Incoming A" });
  assert.equal(scheduleOverlaps(existing, rows[2].course), false);
  assert.equal(scheduleOverlaps(rows[4].course, rows[5].course), true);
  assert.equal(scheduleOverlaps(rows[5].course, rows[6].course), false);
  const savedAfterPreview = course("New class", 1, "09:15", "09:45");
  assert.deepEqual(previewImportRows(result.rows, [existing, savedAfterPreview])[2].clash, savedAfterPreview);
});

test("weekly calendar exports use the first matching Sunday and continue across years", () => {
  const entries = [
    { id: "sun", ...course("Music", 7, "10:15", "11:00") },
    { id: "mon", ...course("Writing", 1, "08:00", "09:00") },
  ];
  const content = calendarFile(entries, "2024-12-29", 4);
  assert.match(content, /DTSTART:20241229T101500\r\nDTEND:20241229T110000\r\nRRULE:FREQ=WEEKLY;COUNT=4;BYDAY=SU\r\n/);
  assert.match(content, /DTSTART:20241230T080000\r\nDTEND:20241230T090000\r\nRRULE:FREQ=WEEKLY;COUNT=4;BYDAY=MO\r\n/);
  assert.deepEqual(file("ics", content).rows.map(row => row.course), entries.map(({ id, ...entry }) => entry));
});

test("leap-day export round-trips long Unicode text, escaped punctuation, and newlines", () => {
  const expected = course(`Seminar, discussion; \\${"高等数學📖".repeat(16)}\nSecond line`, 4, "09:30", "10:45", "Hall, A; Floor 2\nSouth\\East");
  const content = calendarFile([{ id: "seminar", ...expected }], "2024-02-29", 3);
  assert.match(content, /DTSTART:20240229T093000\r\nDTEND:20240229T104500\r\nRRULE:FREQ=WEEKLY;COUNT=3;BYDAY=TH\r\n/);
  assert.match(content, /LOCATION:Hall\\, A\\; Floor 2\\nSouth\\\\East\r\n/);
  assert.match(content, /\r\n /);
  assert.ok(content.split("\r\n").every(line => Buffer.byteLength(line, "utf8") <= 75));
  assert.deepEqual(file("ics", content).rows, [{ number: 1, course: expected }]);
});
