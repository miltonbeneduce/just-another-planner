// The Google Apps Script the user pastes into script.google.com. It runs under
// their own Google account and returns calendar events as JSON to anyone who
// knows both the web-app URL and the secret key below.

export function gcalScript(token: string): string {
  return `// Just Another Planner – Google Kalender (läsbehörighet)
// Klistra in allt här i script.google.com och publicera som webbapp.
const KEY = '${token}';

function doGet(e) {
  const p = (e && e.parameter) || {};
  if (p.token !== KEY) return json_({ ok: false, error: 'unauthorized' });
  const tz = Session.getScriptTimeZone();
  const from = p.from ? day_(p.from, false) : new Date();
  const to = p.to ? day_(p.to, true) : new Date(from.getTime() + 35 * 864e5);
  const events = [];
  CalendarApp.getAllCalendars().forEach(function (cal) {
    if (cal.isHidden() || !cal.isSelected()) return; // bara kalendrar som är ibockade i Google Kalender
    const color = cal.getColor();
    const name = cal.getName();
    cal.getEvents(from, to).forEach(function (ev) {
      const allDay = ev.isAllDayEvent();
      const start = allDay ? Utilities.formatDate(ev.getAllDayStartDate(), tz, 'yyyy-MM-dd') : ev.getStartTime().toISOString();
      const end = allDay ? Utilities.formatDate(ev.getAllDayEndDate(), tz, 'yyyy-MM-dd') : ev.getEndTime().toISOString();
      events.push({
        id: ev.getId() + '|' + start,
        title: ev.getTitle() || '(utan titel)',
        allDay: allDay,
        start: start,
        end: end,
        calendar: name,
        color: color,
        location: ev.getLocation() || ''
      });
    });
  });
  return json_({ ok: true, tz: tz, events: events });
}

function day_(s, endOfDay) {
  const p = s.split('-').map(Number);
  return endOfDay ? new Date(p[0], p[1] - 1, p[2], 23, 59, 59) : new Date(p[0], p[1] - 1, p[2]);
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
`;
}
