/**
 * AhmadZz Jobs - Google Apps Script backend
 * The Google Sheet is the database. This script:
 *  1) serves the data to the website (doGet / doPost) behind a secret key,
 *  2) scans Gmail every 10 minutes for replies from companies you applied to,
 *  3) classifies each reply and updates the application status,
 *  4) prepares a reply DRAFT in Gmail (it never sends on its own),
 *  5) notifies your phone on Telegram (and optionally ntfy).
 *
 * Script Properties (Project Settings > Script Properties):
 *   APP_KEY            created by setup(). The website asks for it once.
 *   SIGNATURE_NAME     name used to sign reply drafts.
 *   SIGNATURE_PHONE    phone used in reply drafts.
 *   SIGNATURE_LINKEDIN LinkedIn URL used in reply drafts.
 *   TG_TOKEN           optional. Telegram bot token (from @BotFather).
 *   TG_CHAT_ID         optional. Your chat id with the bot.
 *   NTFY_TOPIC         optional. A private ntfy.sh topic name.
 *   ANTHROPIC_API_KEY  optional. Lets Claude write smarter reply drafts.
 *   ANTHROPIC_MODEL    optional. Defaults to claude-sonnet-5-5.
 */

var SHEET_APPS = 'Applications';
var SHEET_EMAILS = 'Emails';
var SHEET_ACTIVITY = 'Activity';

var APP_HEADERS = ['ID', 'Company', 'Role', 'Status', 'Date', 'Location', 'Country', 'Track', 'CV', 'Source',
  'Fit', 'Why', 'JobURL', 'CompanySite', 'Notes', 'LastUpdate'];
var EMAIL_HEADERS = ['ID', 'Date', 'From', 'Subject', 'Snippet', 'Company', 'AppID', 'Category', 'NeedsReply',
  'ThreadId', 'MessageId', 'DraftId', 'DraftText', 'ReplyStatus', 'Link', 'Role', 'Body', 'Match'];
var ACT_HEADERS = ['Date', 'Event'];

/* ---------------- setup ---------------- */

function setup() {
  var ss = SpreadsheetApp.getActive();
  ensureSheet_(ss, SHEET_APPS, APP_HEADERS);
  ensureSheet_(ss, SHEET_EMAILS, EMAIL_HEADERS);
  ensureSheet_(ss, SHEET_ACTIVITY, ACT_HEADERS);
  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty('APP_KEY')) {
    props.setProperty('APP_KEY', Utilities.getUuid().replace(/-/g, ''));
  }
  Logger.log('APP_KEY: ' + props.getProperty('APP_KEY'));
}

function installTrigger() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'checkInbox') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('checkInbox').timeBased().everyMinutes(10).create();
  log_('فحص الإيميل كل 10 دقايق اشتغل');
}

function ensureSheet_(ss, name, headers) {
  var sh = ss.getSheetByName(name) || ss.insertSheet(name);
  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

/* ---------------- web API ---------------- */

function doGet(e) {
  if (!authorized_(e.parameter.key)) return json_({ ok: false, error: 'unauthorized' });
  var action = e.parameter.action || 'data';
  if (action === 'data') return json_({ ok: true, data: readAll_() });
  if (action === 'ping') return json_({ ok: true, now: new Date().toISOString() });
  if (action === 'add') return json_(addApps_(JSON.parse(e.parameter.rows || '[]')));
  if (action === 'list') {
    var a = readAll_().applications || [];
    return json_({ ok: true, list: a.map(function (x) { return x.ID + '|' + x.Company + '|' + x.Role + '|' + x.Status; }) });
  }
  return json_({ ok: false, error: 'unknown action' });
}

/* Adds application rows sent by the agent. Skips duplicates (same company + role). */
function addApps_(rows) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = appsSheet_();
    var data = sh.getDataRange().getValues();
    var head = data[0];
    var maxId = 0, seen = {};
    for (var i = 1; i < data.length; i++) {
      maxId = Math.max(maxId, Number(data[i][0]) || 0);
      seen[(String(data[i][1]) + '|' + String(data[i][2])).toLowerCase()] = 1;
    }
    var today = Utilities.formatDate(new Date(), 'Asia/Riyadh', 'yyyy-MM-dd');
    var added = [];
    rows.forEach(function (r) {
      var k = (String(r.Company) + '|' + String(r.Role)).toLowerCase();
      if (seen[k]) return;
      seen[k] = 1;
      r.ID = ++maxId;
      r.Status = r.Status || 'Applied';
      r.Date = r.Date || today;
      r.LastUpdate = today;
      sh.appendRow(head.map(function (h) { return r[h] !== undefined ? r[h] : ''; }));
      added.push(r.ID + '|' + r.Company);
    });
    return { ok: true, added: added };
  } finally {
    lock.releaseLock();
  }
}

function doPost(e) {
  var body = {};
  try { body = JSON.parse(e.postData.contents || '{}'); } catch (err) { return json_({ ok: false, error: 'bad json' }); }
  if (!authorized_(body.key)) return json_({ ok: false, error: 'unauthorized' });
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    switch (body.action) {
      case 'setStatus': return json_(setStatus_(body.id, body.status));
      case 'sendReply': return json_(sendReply_(body.emailId, body.text));
      case 'skipReply': return json_(setEmailField_(body.emailId, 'ReplyStatus', 'Not needed'));
      case 'saveNote': return json_(setAppField_(body.id, 'Notes', body.note));
      case 'checkNow': return json_({ ok: true, added: checkInbox() });
      case 'connectTelegram': return json_(connectTelegram_(body.token));
      case 'testNotify': notify_('AhmadZz Jobs: notifications are working.'); return json_({ ok: true });
      default: return json_({ ok: false, error: 'unknown action' });
    }
  } finally {
    lock.releaseLock();
  }
}

function authorized_(key) {
  var k = PropertiesService.getScriptProperties().getProperty('APP_KEY');
  return k && key && String(key) === k;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function readAll_() {
  var ss = SpreadsheetApp.getActive();
  return {
    applications: rows_(appsSheet_()),
    emails: rows_(ss.getSheetByName(SHEET_EMAILS)),
    activity: rows_(ss.getSheetByName(SHEET_ACTIVITY)).slice(-60),
    telegram: Boolean(PropertiesService.getScriptProperties().getProperty('TG_CHAT_ID')),
    updatedAt: new Date().toISOString()
  };
}

function rows_(sh) {
  if (!sh || sh.getLastRow() < 2) return [];
  var values = sh.getDataRange().getValues();
  var head = values.shift();
  return values.filter(function (r) { return r.join('') !== ''; }).map(function (r) {
    var o = {};
    head.forEach(function (h, i) {
      var v = r[i];
      o[h] = v instanceof Date ? Utilities.formatDate(v, 'Asia/Riyadh', "yyyy-MM-dd'T'HH:mm:ss") : v;
    });
    return o;
  });
}

function findRow_(sh, idCol, id) {
  var values = sh.getDataRange().getValues();
  var head = values[0];
  var c = head.indexOf(idCol);
  for (var i = 1; i < values.length; i++) if (String(values[i][c]) === String(id)) return { row: i + 1, head: head };
  return null;
}

function setAppField_(id, field, value) {
  var sh = appsSheet_();
  var f = findRow_(sh, 'ID', id);
  if (!f) return { ok: false, error: 'not found' };
  sh.getRange(f.row, f.head.indexOf(field) + 1).setValue(value);
  sh.getRange(f.row, f.head.indexOf('LastUpdate') + 1).setValue(new Date());
  return { ok: true };
}

function setStatus_(id, status) {
  var r = setAppField_(id, 'Status', status);
  if (r.ok) log_('تغيير حالة #' + id + ' إلى ' + status);
  return r;
}

function setEmailField_(id, field, value) {
  var sh = SpreadsheetApp.getActive().getSheetByName(SHEET_EMAILS);
  var f = findRow_(sh, 'ID', id);
  if (!f) return { ok: false, error: 'not found' };
  sh.getRange(f.row, f.head.indexOf(field) + 1).setValue(value);
  return { ok: true };
}

/* Sends a reply ONLY when you press "Send" in the website (your approval). */
function sendReply_(emailId, text) {
  var sh = SpreadsheetApp.getActive().getSheetByName(SHEET_EMAILS);
  var f = findRow_(sh, 'ID', emailId);
  if (!f) return { ok: false, error: 'not found' };
  var row = sh.getRange(f.row, 1, 1, f.head.length).getValues()[0];
  var get = function (h) { return row[f.head.indexOf(h)]; };
  var body = text || get('DraftText');
  var draftId = get('DraftId');
  try {
    if (draftId) {
      var d = GmailApp.getDraft(draftId);
      d.update(d.getMessage().getTo(), d.getMessage().getSubject(), body);
      d.send();
    } else {
      GmailApp.getMessageById(get('MessageId')).reply(body);
    }
  } catch (err) {
    return { ok: false, error: String(err) };
  }
  sh.getRange(f.row, f.head.indexOf('ReplyStatus') + 1).setValue('Sent');
  sh.getRange(f.row, f.head.indexOf('DraftText') + 1).setValue(body);
  log_('اتبعت رد على ' + senderName_(get('From')) + ' - ' + get('Subject'));
  return { ok: true };
}

/* ---------------- Gmail scan ---------------- */

// Bulk mail that is never a reply to an application: job alerts, newsletters, account/security mail.
var NOISE_SENDER = /newsletters?-?noreply|beehiiv|substack|mailchimp|medium\.com|job ?alerts?|jobalerts|jobs-listings|glassdoor|naukrigulf|newsletter|news@|digest|marketing|notifications?@|security|accounts?@|no-?reply@(bayt|gulftalent)/i;
var NOISE_SUBJECT = /saved job|job.s expiring|apply to your saved|jobs? (you may be|for you)|is hiring|new jobs? (in|for)|jobs? for you|new jobs|more jobs|is hiring|are hiring|hiring for|job alert|apply now|you may be a fit|similar to|recommended|top \d+|matches|password|verify|verification|sign[- ]?in|security|welcome to|newsletter|webinar|weekly|digest|people of the year|connect|invitation to connect|accepted your invitation|viewed your profile|appeared in \d+ searches|endorsed you|congratulate|work anniversary|birthday|reacted to|commented on|mentioned you|النشرة|تطابقات|اختيارات اليوم|وظائف جديدة|كلمة المرور/i;

// Strong signals (checked in this order).
var RX_OFFER = /offer letter|job offer|pleased to offer|happy to offer|extend (you )?an offer|عرض وظيفي|عرض عمل/i;
var RX_REJECT = /unfortunately|not (be )?(moving|proceeding|progressing) forward|decided (not )?to (move|proceed|pursue) (forward )?with other|decided not to (move|proceed)|other candidates|not been successful|were not selected|have not been selected|position has been filled|regret to inform|للأسف|نعتذر عن|لم يتم (اختيارك|قبولك)/i;
var RX_INVITE = /invite you (to|for) (an?|the|a short|a brief)? ?(interview|call|meeting|chat)|interview invitation|invitation (to|for) (an? )?interview|schedule (an?|your|the) (interview|call)|book (a|your) (slot|time|interview)|calendly\.com|share your availability|let us know your availability|when (are|would) you (be )?available|shortlisted|move (you )?forward to the next (stage|step)|دعوة (لـ|ل)?مقابلة|تحديد موعد (ال)?مقابلة|ترشيحك/i;
var RX_ASSESS = /online assessment|technical (test|assessment)|take[- ]home|hackerrank|codility|testgorilla|coding (test|challenge)|complete (the|this|an) (assessment|test|task)|اختبار/i;
var RX_CONFIRM = /thank(s| you) for (applying|your application|your interest)|application (was|has been) (sent|received|submitted)|your application was sent|we (have )?received your application|received your (application|cv|resume)|application (received|confirmation)|we will review|review your application|شكرا(ً)? (لك )?على (تقديمك|اهتمامك)|تم استلام طلبك/i;
var RX_QUESTION = /please (send|share|provide|confirm|fill|complete)|could you (please )?(send|share|provide|confirm|tell)|can you (please )?(send|share|provide|confirm)|(expected|current) salary|notice period|are you (still )?interested|برجاء|يرجى (إرسال|تزويد|تأكيد)|نرجو (إرسال|تزويد)/i;
var NOREPLY = /no-?reply|noreply|do-not-reply|donotreply|notifications?@|mailer/i;

function scanQuery_(days) { return 'in:inbox newer_than:' + days + 'd -from:me -category:promotions'; }

function checkInbox() { ensureDaily_(); return scan_(2, false); }

/* Installs the end-of-day Telegram report once (22:00 Riyadh). */
function ensureDaily_() {
  var has = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'dailyReport'; });
  if (!has) ScriptApp.newTrigger('dailyReport').timeBased().atHour(22).nearMinute(0).everyDays(1).inTimezone('Asia/Riyadh').create();
}

/* Fit is stored as 1-10 or High/Medium/Low; returns 0-10. */
function fitScore_(f) {
  if (typeof f === 'number' || /^\d+(\.\d+)?$/.test(String(f))) return Math.max(0, Math.min(10, Number(f)));
  return { high: 8, medium: 6, low: 4 }[String(f).toLowerCase()] || 5;
}

/* Chance estimate from the data we really have: fit with the job + what the company already did. */
function chance_(a) {
  if (a.Status === 'Rejected') return 0;
  if (a.Status === 'Offer') return 100;
  var base = fitScore_(a.Fit) * 7;                       // 0-70 from fit
  var bonus = { Interview: 30, Replied: 20, Viewed: 10 }[a.Status] || 0;
  return Math.min(95, Math.round(base + bonus));
}

function dailyReport() {
  var today = Utilities.formatDate(new Date(), 'Asia/Riyadh', 'yyyy-MM-dd');
  var apps = rows_(appsSheet_());
  var emails = rows_(SpreadsheetApp.getActive().getSheetByName(SHEET_EMAILS));
  var todays = apps.filter(function (a) { return String(a.Date).slice(0, 10) === today; });
  var cvs = todays.filter(function (a) { return /tailored/i.test(a.CV); }).length;
  var cls = todays.filter(function (a) { return /cover letter/i.test(a.Notes); }).length;
  var mails = emails.filter(function (e) { return String(e.Date).slice(0, 10) === today; });
  var count = function (c) { return mails.filter(function (e) { return e.Category === c; }).length; };
  var total = apps.length, rejected = apps.filter(function (a) { return a.Status === 'Rejected'; }).length;
  var open = apps.filter(function (a) { return a.Status !== 'Rejected'; })
    .map(function (a) { return { a: a, c: chance_(a) }; }).sort(function (x, y) { return y.c - x.c; });
  var line = function (o, i) { return (i + 1) + '. ' + o.a.Company + ' - ' + o.a.Role + ' (' + o.c + '%)' + (o.a.Status !== 'Applied' ? ' [' + o.a.Status + ']' : ''); };
  var msg = '📊 تقرير اليوم ' + today + '\n\n' +
    '📝 قدمنا النهارده على: ' + todays.length + ' وظيفة\n' +
    '📄 سير ذاتية مخصصة: ' + cvs + '\n✉️ خطابات تقديم مخصصة: ' + cls + '\n\n' +
    '📬 ردود النهارده: ' + mails.length + '\n   🎉 مقابلات: ' + count('Interview') + '\n   ❌ رفض: ' + count('Rejection') +
    '\n   👀 شافوا الطلب: ' + count('Viewed') + '\n   ❓ أسئلة: ' + count('Question') + '\n\n' +
    '📈 الإجمالي: ' + total + ' تقديم، منهم ' + rejected + ' رفض و' + (total - rejected) + ' لسه مفتوحين\n\n' +
    '🏅 أعلى الوظايف فرصة (تقدير من درجة التوافق وتصرف الشركة):\n' + open.slice(0, 10).map(line).join('\n');
  if (todays.length) msg += '\n\n🆕 وظايف النهارده بالترتيب:\n' + todays.map(function (a) { return { a: a, c: chance_(a) }; })
    .sort(function (x, y) { return y.c - x.c; }).map(line).join('\n');
  notify_(msg);
  log_('اتبعت تقرير اليوم على تيليجرام');
  return msg;
}

/* Scans Gmail. silent=true: no notifications and no activity spam (used by repair). */
function scan_(days, silent) {
  var ss = SpreadsheetApp.getActive();
  var me = String(Session.getEffectiveUser().getEmail() || '').toLowerCase();
  // Rows typed as =SPLIT() formulas are frozen to plain values so status updates never break them.
  var appsRange = appsSheet_().getDataRange();
  appsRange.copyTo(appsRange, { contentsOnly: true });
  var aSh_ = appsSheet_(), aRows_ = Math.max(aSh_.getLastRow() - 1, 1);
  aSh_.getRange(2, 5, aRows_, 1).setNumberFormat('yyyy-mm-dd');
  aSh_.getRange(2, 16, aRows_, 1).setNumberFormat('yyyy-mm-dd');
  var apps = rows_(appsSheet_());
  var emailSh = ss.getSheetByName(SHEET_EMAILS);
  var known = {};
  rows_(emailSh).forEach(function (e) { known[e.MessageId] = true; });

  var threads = GmailApp.search(scanQuery_(days), 0, 150);
  var added = 0;
  threads.forEach(function (t) {
    t.getMessages().forEach(function (m) {
      if (known[m.getId()]) return;
      if (m.getDate().getTime() < Date.now() - days * 86400000) return;
      var from = m.getFrom();
      if (me && from.toLowerCase().indexOf(me) >= 0) return;
      var subject = m.getSubject() || '';
      var plain = m.getPlainBody() || '', htmlText = '';
      try { htmlText = htmlToText_(m.getBody() || ''); } catch (err) { htmlText = ''; }
      var text = tidy_(plain + '\n' + htmlText).slice(0, 8000);
      var readable = clean_(htmlText.length > 80 ? htmlText : plain).slice(0, 1800);
      var r = analyze_(apps, from, subject, text);
      if (!r) return;

      var draftText = '', draftId = '';
      if (r.needsReply && r.app) {
        draftText = writeDraft_(r.cat, r.app, from, subject, text);
        try { draftId = m.createDraftReply(draftText).getId(); } catch (err) { draftId = ''; }
      }
      var id = Utilities.getUuid().slice(0, 8);
      appendObj_(emailSh, {
        ID: id, Date: m.getDate(), From: from, Subject: subject, Snippet: readable.slice(0, 300),
        Company: r.app ? r.app.Company : (r.company || companyFrom_(subject, from)), AppID: r.app ? r.app.ID : '',
        Category: r.cat, NeedsReply: draftId ? 'Yes' : 'No', ThreadId: t.getId(), MessageId: m.getId(),
        DraftId: draftId, DraftText: draftText, ReplyStatus: draftId ? 'Pending' : 'Not needed',
        Link: 'https://mail.google.com/mail/u/0/#all/' + t.getId(), Role: r.app ? r.app.Role : '',
        Body: readable, Match: r.match
      });
      known[m.getId()] = true;
      added++;

      if (r.app) {
        var newStatus = { Interview: 'Interview', Rejection: 'Rejected', Offer: 'Offer', Assessment: 'Replied', Question: 'Replied', Confirmation: 'Applied' }[r.cat];
        var rank = { '': 0, Draft: 0, Applied: 1, Replied: 2, Interview: 3, Rejected: 3, Offer: 4 };
        if (newStatus && (rank[newStatus] || 0) >= (rank[r.app.Status] || 0) && r.app.Status !== newStatus) {
          setAppField_(r.app.ID, 'Status', newStatus);
          setAppField_(r.app.ID, 'LastUpdate', new Date());
          r.app.Status = newStatus;
        }
      }
      if (!silent && r.cat !== 'Confirmation') notify_(emailMessage_(r, from, subject, readable, t.getId()));
      if (!silent) log_(catAr_(r.cat) + ': ' + (r.app ? r.app.Company + ' - ' + r.app.Role : senderName_(from)) + ' | ' + subject);
    });
  });
  return added;
}

/* Returns null for mail that is not about your applications. */
function analyze_(apps, from, subject, text) {
  var body = text.slice(0, 6000);
  var m = matchApp_(apps, subject, from.replace(/<.*>/, ''), body);
  var app = m.app;
  var noise = NOISE_SENDER.test(from) || NOISE_SUBJECT.test(subject);
  var cat = classify_(subject, body);
  if (noise && !(app && cat !== 'Info' && m.level === 0)) return null;
  var ats = /linkedin\.com|workable|greenhouse|lever\.co|smartrecruiters|bayt|gulftalent|wuzzuf|myworkday|successfactors|taleo|zohorecruit|recruitee|bamboohr|jobvite|icims|teamtailor|talentblueprint/i.test(from);
  var jobCtx = JOB_CTX.test(subject) || ats;
  // Mail matched only through its body, or not matched at all, must at least look like hiring mail.
  if (!jobCtx && (!app || m.level === 2)) return null;
  // Info mail is kept only when the subject or sender itself names the company.
  if (cat === 'Info' && !(app && m.level <= 1)) return null;
  if (!app && !m.ambiguous && cat === 'Question' && NOREPLY.test(from)) return null;
  var person = !NOREPLY.test(from) && !/linkedin\.com|workable|greenhouse|lever\.co|smartrecruiters|bayt|gulftalent|wuzzuf|myworkday|successfactors|taleo/i.test(from.replace(/.*</, ''));
  var needsReply = (cat === 'Interview' || cat === 'Question' || cat === 'Offer' || (cat === 'Assessment' && person)) && !NOREPLY.test(from);
  return { app: app, cat: cat, needsReply: needsReply, match: m.note, company: m.company };
}

function classify_(subject, body) {
  var all = subject + '\n' + body;
  // LinkedIn puts the real decision only in its template id (the visible text is in images/HTML).
  if (/jobs_application_rejected/.test(body)) return 'Rejection';
  if (/jobs_application_viewed|application_viewed/.test(body)) return 'Viewed';
  if (RX_OFFER.test(all)) return 'Offer';
  if (RX_CONFIRM.test(subject)) {
    if (RX_REJECT_STRONG.test(body)) return 'Rejection';
    return RX_INVITE.test(body) && !RX_CONFIRM.test(body) ? 'Interview' : 'Confirmation';
  }
  if (RX_REJECT.test(all)) return 'Rejection';
  if (RX_INVITE.test(all)) return 'Interview';
  if (RX_ASSESS.test(all)) return 'Assessment';
  if (RX_CONFIRM.test(all)) return 'Confirmation';
  if (RX_QUESTION.test(all)) return 'Question';
  return 'Info';
}

var JOB_CTX = /application|applying|applied|candida|interview|position|role|job|vacanc|hiring|recruit|\bcv\b|resume|offer|assessment|وظيف|طلب|مقابل|ترشيح|توظيف/i;

var RX_REJECT_STRONG = /not (be )?(moving|proceeding|progressing) (forward|further)|decided (not )?to (move|proceed|pursue|progress) (forward )?with (other|another)|decided not to (move|proceed|progress)|not to (move|proceed) (forward|further) with your|other candidates (whose|who)|more closely (match|matches|align)|not been successful|were not selected|have not been selected|will not be (moving|progressing|taking)|unable to (offer|progress|move forward)|position has been filled|regret to inform|لم يتم (اختيارك|قبولك)|نأسف لإبلاغك/i;
function norm_(s) {
  return String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

/* Removes invisible padding characters that mail templates use (they push real text out of reach). */
function tidy_(s) {
  return String(s).replace(/[\u034f\u200b-\u200f\u2060\ufeff\u00ad\u2007]/g, '').replace(/\u00a0/g, ' ')
    .replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
}

function htmlToText_(h) {
  return tidy_(String(h).replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, ' ').replace(/<br\s*\/?>|<\/(p|div|tr|li|h\d)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&(rsquo|lsquo|#39|#x27);/g, "'")
    .replace(/&(quot|ldquo|rdquo);/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#\d+;/g, ' '));
}

/* Appends a row by header name; adds any missing header columns first. */
function appendObj_(sh, obj) {
  var lastCol = Math.max(sh.getLastColumn(), 1);
  var head = sh.getRange(1, 1, 1, lastCol).getValues()[0];
  Object.keys(obj).forEach(function (k) {
    if (head.indexOf(k) < 0) { head.push(k); sh.getRange(1, head.length).setValue(k).setFontWeight('bold'); }
  });
  sh.appendRow(head.map(function (h) { return obj[h] !== undefined ? obj[h] : ''; }));
}

function verdictAr_(cat) {
  return { Rejection: '❌ رفض: الشركة مش هتكمل في الوظيفة دي', Interview: '🎉 دعوة لمقابلة: محتاج ترد وتحدد ميعاد',
    Offer: '🏆 عرض وظيفي', Assessment: '📝 مطلوب منك اختبار أو مهمة', Question: '❓ الشركة سألتك سؤال ومستنية ردك',
    Viewed: '👀 الشركة فتحت طلبك وشافته', Confirmation: '✅ الشركة استلمت طلبك', Info: 'ℹ️ تحديث' }[cat] || cat;
}

function emailMessage_(r, from, subject, readable, threadId) {
  var head = verdictAr_(r.cat);
  var who = r.app ? ('🏢 ' + r.app.Company + '\n💼 ' + r.app.Role) : ('🏢 ' + (r.company || senderName_(from)) + (r.company ? '\n⚠️ ' + 'مش متأكد أنهي وظيفة بالظبط عند الشركة دي' : ''));
  var body = readable.replace(/\s+/g, ' ').slice(0, 550);
  return head + '\n' + who + '\n📨 ' + subject + '\n\n' + body + (readable.length > 550 ? '…' : '') +
    (r.needsReply ? '\n\n✍️ في رد جاهز في الموقع، راجعه ودوس إرسال.' : '') + '\n\n🔗 https://mail.google.com/mail/u/0/#all/' + threadId;
}

function clean_(s) { return String(s).replace(/https?:\/\/\S+/g, '').replace(/\s+/g, ' ').trim(); }

function companyFrom_(subject, from) {
  var m = subject.match(/(?:sent to|applying to|application to|at|from)\s+([^|,\-–]+)$/i);
  return m ? m[1].trim() : senderName_(from).replace(/\s+via linkedin/i, '').replace(/\s*(hr|careers|talent acquisition|recruitment|jobs)$/i, '').trim();
}

var STOP_WORDS = /^(company|group|solutions?|technolog(y|ies)|tech|middle|east|consult(ing|ech)?|services|holding|limited|ltd|inc|llc|co|the|and|for|of|saudi|arabia|ksa|egypt|riyadh|jeddah|dammam|cairo|systems?|global|international|digital|motors?|ls|eg|team|teams|recruitment|recruiting|recruiter|talent|careers?|jobs?|hiring|people|human|resources|acquisition|hr|contractor|official|pharma|foods?|energy|data)$/;

function appWords_(company) {
  var name = norm_(company).replace(/confidentiel/g, 'confidential').replace(/[^a-z0-9\u0600-\u06ff ]/g, ' ');
  var all = name.split(/\s+/).filter(function (w) { return w.length > 1; });
  return all.filter(function (w) { return w.length > 2 && !STOP_WORDS.test(w); });
}

function scoreApp_(a, hay) {
  var score = 0;
  var words = appWords_(a.Company);
  if (!words.length) {
    // A name made only of common words (e.g. "Systems Arabia") must appear as a whole phrase.
    var phrase = norm_(a.Company).replace(/[^a-z0-9\u0600-\u06ff ]/g, ' ').replace(/\s+/g, ' ').trim();
    return phrase && hay.replace(/\s+/g, ' ').indexOf(phrase) >= 0 ? phrase.length : 0;
  }
  words.forEach(function (w) {
    if (new RegExp('(^|[^a-z0-9])' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '([^a-z0-9]|$)').test(hay)) score += w.length;
  });
  return score;
}

function roleScore_(a, hay) {
  var words = norm_(a.Role).replace(/[^a-z0-9\u0600-\u06ff ]/g, ' ').split(/\s+/)
    .filter(function (w) { return w.length > 2 && !/^(and|the|for|with|junior|senior|specialist|officer|consultant|remote|hybrid|onsite|riyadh|cairo|contractor|full|time)$/.test(w); });
  var sc = 0;
  words.forEach(function (w) { if (hay.indexOf(w) >= 0) sc += w.length; });
  return words.length ? sc / words.join('').length : 0;
}

/* The subject decides first (it names the company), then the sender, then the body.
 * When several applications share the company, the role named in the mail decides.
 * Returns {app, level, ambiguous, note, company}. app is null when the mail cannot be tied to ONE application. */
function matchApp_(apps, subject, from, body) {
  var parts = [norm_(subject).replace(/confidentiel/g, 'confidential'), norm_(from), norm_(body).slice(0, 2500)];
  var whole = parts.join('\n');
  for (var i = 0; i < parts.length; i++) {
    var bestScore = 0, cands = [];
    apps.forEach(function (a) {
      if (!a.Company) return;
      var sc = scoreApp_(a, parts[i]);
      if (sc > bestScore) { bestScore = sc; cands = [a]; } else if (sc && sc === bestScore) cands.push(a);
    });
    if (bestScore < (i === 2 ? 5 : 4)) continue;
    // A body match must not contradict the company the subject names (e.g. "sent to Wipro" vs an Oracle row).
    var named = (subject.match(/(?:sent to|applying to|application (?:to|at|for) .*? at| at)\s+([^|,\-–!]+?)\s*$/i) || [])[1];
    if (i === 2 && named && scoreApp_(cands[0], norm_(named)) === 0) continue;
    if (cands.length === 1) {
      var generic = !appWords_(cands[0].Company).length || /confidential/i.test(cands[0].Company);
      if (generic && roleScore_(cands[0], whole) < 0.5) return { app: null, level: i, ambiguous: true, note: 'confidential company, role not confirmed', company: cands[0].Company };
      return { app: cands[0], level: i, ambiguous: false, note: ['subject', 'sender', 'body'][i] };
    }
    var ranked = cands.map(function (a) { return { a: a, s: roleScore_(a, whole) }; }).sort(function (x, y) { return y.s - x.s; });
    if (ranked[0].s >= 0.5 && ranked[0].s > ranked[1].s) return { app: ranked[0].a, level: i, ambiguous: false, note: ['subject', 'sender', 'body'][i] + ' + role' };
    return { app: null, level: i, ambiguous: true, note: cands.length + ' applications at this company, role not named', company: cands[0].Company };
  }
  return { app: null, level: 9, ambiguous: false, note: 'no match' };
}

/* ---------------- one-time repair ----------------
 * Run once after updating the code:
 *  - moves the 18 applications into the "Applications" tab,
 *  - deletes the reply drafts this script created by mistake (job alerts / newsletters),
 *  - rebuilds the Emails tab from the last 30 days with the new rules (no notifications).
 */
function repair() {
  var ss = SpreadsheetApp.getActive();
  var appsSh = ss.getSheetByName(SHEET_APPS);
  if (!appsSh || appsSh.getLastRow() < 2) {
    var src = null;
    ss.getSheets().forEach(function (sh) {
      if (sh.getName() === SHEET_APPS || src) return;
      var head = sh.getLastRow() > 1 ? sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0] : [];
      if (head.indexOf('Company') >= 0 && head.indexOf('Role') >= 0) src = sh;
    });
    if (src) {
      if (appsSh) ss.deleteSheet(appsSh);
      src.setName(SHEET_APPS);
      src.setFrozenRows(1);
      src.getRange(1, 1, 1, src.getLastColumn()).setFontWeight('bold');
      ss.setActiveSheet(src);
      ss.moveActiveSheet(1);
    }
  }
  // Statuses are rebuilt from the emails below (only automatic statuses; Draft stays until a confirmation arrives).
  var aSh = appsSheet_(), aVals = aSh.getDataRange().getValues(), sc = aVals[0].indexOf('Status');
  for (var i = 1; i < aVals.length; i++) if (/^(Replied|Interview|Rejected|)$/.test(String(aVals[i][sc]).trim())) aSh.getRange(i + 1, sc + 1).setValue('Applied');
  var emailSh = ss.getSheetByName(SHEET_EMAILS);
  var removed = 0;
  rows_(emailSh).forEach(function (e) {
    if (e.DraftId && e.ReplyStatus === 'Pending') {
      try { GmailApp.getDraft(e.DraftId).deleteDraft(); removed++; } catch (err) { /* already gone or sent */ }
    }
  });
  if (emailSh.getLastRow() > 1) emailSh.getRange(2, 1, emailSh.getLastRow() - 1, emailSh.getLastColumn()).clearContent();
  if (emailSh.getMaxRows() > 2) emailSh.deleteRows(2, emailSh.getMaxRows() - 2);
  var actSh = ss.getSheetByName(SHEET_ACTIVITY);
  if (actSh.getLastRow() > 1) actSh.getRange(2, 1, actSh.getLastRow() - 1, actSh.getLastColumn()).clearContent();
  var n = scan_(30, true);
  log_('تم إصلاح البيانات: ' + rows_(appsSheet_()).length + ' تقديم، و' + n + ' إيميل متعلق بالتقديمات');
  Logger.log('apps=' + rows_(appsSheet_()).length + ' emails=' + n + ' draftsRemoved=' + removed);
}

function appsSheet_() {
  var ss = SpreadsheetApp.getActive();
  var sh = ss.getSheetByName(SHEET_APPS);
  if (sh && sh.getLastRow() > 1) return sh;
  var found = null;
  ss.getSheets().forEach(function (x) {
    if (found || x.getLastRow() < 2) return;
    var head = x.getRange(1, 1, 1, x.getLastColumn()).getValues()[0];
    if (head.indexOf('Company') >= 0 && head.indexOf('Role') >= 0 && x.getName() !== SHEET_EMAILS) found = x;
  });
  return found || sh;
}

function catAr_(cat) {
  return { Interview: 'مقابلة', Offer: 'عرض وظيفي', Rejection: 'رفض', Question: 'سؤال', Assessment: 'اختبار', Confirmation: 'تأكيد استلام', Viewed: 'شافوا طلبك', Info: 'معلومة' }[cat] || cat;
}

function icon_(cat) {
  return { Interview: '[Interview]', Offer: '[OFFER]', Rejection: '[Update]', Question: '[Question]', Assessment: '[Assessment]', Confirmation: '[Received]' }[cat] || '[Email]';
}

function senderName_(from) { return String(from).replace(/<.*>/, '').replace(/"/g, '').trim() || from; }

function signature_() {
  var p = PropertiesService.getScriptProperties();
  return [p.getProperty('SIGNATURE_NAME') || '', p.getProperty('SIGNATURE_PHONE') || '', p.getProperty('SIGNATURE_LINKEDIN') || '']
    .filter(String).join('\n');
}

function writeDraft_(cat, app, from, subject, text) {
  var sig = signature_();
  var ai = aiDraft_(cat, app, from, subject, text, sig);
  if (ai) return ai;
  var greet = 'Dear ' + (senderName_(from).split(' ')[0] || 'Hiring Team') + ',\n\n';
  var role = app ? ' for the ' + app.Role + ' role' : '';
  var body;
  if (cat === 'Interview') {
    body = 'Thank you for reaching out' + role + '. I would be glad to meet. I am available Sunday to Thursday, ' +
      'and I can adjust to any time that suits your team. Please let me know the format (in person or online) and anything I should prepare.';
  } else {
    body = 'Thank you for your message' + role + '. I will send the requested details shortly. ' +
      'Please let me know if you need anything else from my side.';
  }
  return greet + body + '\n\nBest regards,\n' + sig;
}

/* Optional: Claude writes the draft. You still review it and press Send in the app. */
function aiDraft_(cat, app, from, subject, text, sig) {
  var props = PropertiesService.getScriptProperties();
  var key = props.getProperty('ANTHROPIC_API_KEY');
  if (!key) return '';
  var model = props.getProperty('ANTHROPIC_MODEL') || 'claude-sonnet-5-5';
  var prompt = 'Write a short, natural, professional email reply in the same language as the email below. ' +
    'Sound like a real person, not a template. Do not invent facts, dates or numbers; if the email asks for something you do not know, ' +
    'say it will follow shortly. End with this signature:\n' + sig + '\n\n' +
    (app ? 'Context: I applied for "' + app.Role + '" at ' + app.Company + '.\n' : '') +
    'Email from: ' + from + '\nSubject: ' + subject + '\n\n' + text.slice(0, 3000);
  try {
    var res = UrlFetchApp.fetch('https://api.anthropic.com/v1/messages', {
      method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' },
      payload: JSON.stringify({ model: model, max_tokens: 600, messages: [{ role: 'user', content: prompt }] })
    });
    var j = JSON.parse(res.getContentText());
    return (j.content && j.content[0] && j.content[0].text) || '';
  } catch (err) { return ''; }
}

/* ---------------- notifications ---------------- */

/* Links your Telegram bot: saves the token, finds your chat from the /start message you sent the bot, and sends a test. */
function connectTelegram_(token) {
  var p = PropertiesService.getScriptProperties();
  token = String(token || p.getProperty('TG_TOKEN') || '').trim();
  if (!/^\d+:[\w-]{20,}$/.test(token)) return { ok: false, error: 'bad_token' };
  var me = JSON.parse(UrlFetchApp.fetch('https://api.telegram.org/bot' + token + '/getMe', { muteHttpExceptions: true }).getContentText());
  if (!me.ok) return { ok: false, error: 'bad_token' };
  p.setProperty('TG_TOKEN', token);
  var up = JSON.parse(UrlFetchApp.fetch('https://api.telegram.org/bot' + token + '/getUpdates', { muteHttpExceptions: true }).getContentText());
  var chat = null;
  (up.result || []).forEach(function (u) {
    var m = u.message || u.edited_message;
    if (m && m.chat && m.chat.type === 'private') chat = m.chat.id;
  });
  if (!chat) return { ok: false, error: 'no_chat', bot: me.result.username };
  p.setProperty('TG_CHAT_ID', String(chat));
  notify_('تمام! إشعارات AhmadZz Jobs اشتغلت. أي رد من شركة هيوصلك هنا.');
  log_('تيليجرام اتربط');
  return { ok: true, bot: me.result.username };
}

function notify_(msg) {
  var p = PropertiesService.getScriptProperties();
  var tg = p.getProperty('TG_TOKEN'), chat = p.getProperty('TG_CHAT_ID');
  if (tg && chat) {
    UrlFetchApp.fetch('https://api.telegram.org/bot' + tg + '/sendMessage', {
      method: 'post', muteHttpExceptions: true,
      payload: { chat_id: chat, text: msg, disable_web_page_preview: true }
    });
  }
  var topic = p.getProperty('NTFY_TOPIC');
  if (topic) {
    UrlFetchApp.fetch('https://ntfy.sh/' + encodeURIComponent(topic), {
      method: 'post', muteHttpExceptions: true, payload: msg, headers: { Title: 'AhmadZz Jobs' }
    });
  }
}

function log_(event) {
  var sh = SpreadsheetApp.getActive().getSheetByName(SHEET_ACTIVITY);
  if (sh) sh.appendRow([new Date(), event]);
}
