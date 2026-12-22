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
  'ThreadId', 'MessageId', 'DraftId', 'DraftText', 'ReplyStatus', 'Link'];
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
var NOISE_SENDER = /job ?alerts?|jobalerts|jobs-listings|glassdoor|naukrigulf|newsletter|news@|digest|marketing|notifications?@|security|accounts?@|no-?reply@(bayt|gulftalent)/i;
var NOISE_SUBJECT = /jobs? for you|new jobs|more jobs|is hiring|are hiring|hiring for|job alert|apply now|you may be a fit|similar to|recommended|top \d+|matches|password|verify|verification|sign[- ]?in|security|welcome to|newsletter|webinar|weekly|digest|people of the year|connect|invitation to connect|accepted your invitation|viewed your profile|appeared in \d+ searches|endorsed you|congratulate|work anniversary|birthday|reacted to|commented on|mentioned you|النشرة|تطابقات|اختيارات اليوم|وظائف جديدة|كلمة المرور/i;

// Strong signals (checked in this order).
var RX_OFFER = /offer letter|job offer|pleased to offer|happy to offer|extend (you )?an offer|عرض وظيفي|عرض عمل/i;
var RX_REJECT = /unfortunately|not (be )?(moving|proceeding) forward|decided to (move|proceed) with other|other candidates|not been successful|were not selected|position has been filled|regret to inform|للأسف|نعتذر عن/i;
var RX_INVITE = /invite you (to|for) (an?|the|a short|a brief)? ?(interview|call|meeting|chat)|interview invitation|invitation (to|for) (an? )?interview|schedule (an?|your|the) (interview|call)|book (a|your) (slot|time|interview)|calendly\.com|share your availability|let us know your availability|when (are|would) you (be )?available|shortlisted|move (you )?forward to the next (stage|step)|دعوة (لـ|ل)?مقابلة|تحديد موعد (ال)?مقابلة|ترشيحك/i;
var RX_ASSESS = /online assessment|technical (test|assessment)|take[- ]home|hackerrank|codility|testgorilla|coding (test|challenge)|complete (the|this|an) (assessment|test|task)|اختبار/i;
var RX_CONFIRM = /thank(s| you) for (applying|your application|your interest)|application (was|has been) (sent|received|submitted)|your application was sent|we (have )?received your application|received your (application|cv|resume)|application (received|confirmation)|we will review|review your application|شكرا(ً)? (لك )?على (تقديمك|اهتمامك)|تم استلام طلبك/i;
var RX_QUESTION = /please (send|share|provide|confirm|fill|complete)|could you (please )?(send|share|provide|confirm|tell)|can you (please )?(send|share|provide|confirm)|(expected|current) salary|notice period|are you (still )?interested|برجاء|يرجى (إرسال|تزويد|تأكيد)|نرجو (إرسال|تزويد)/i;
var NOREPLY = /no-?reply|noreply|do-not-reply|donotreply|notifications?@|mailer/i;

function scanQuery_(days) { return 'in:inbox newer_than:' + days + 'd -from:me -category:promotions'; }

function checkInbox() { return scan_(2, false); }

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
      var text = (m.getPlainBody() || '').slice(0, 5000);
      var r = analyze_(apps, from, subject, text);
      if (!r) return;

      var draftText = '', draftId = '';
      if (r.needsReply) {
        draftText = writeDraft_(r.cat, r.app, from, subject, text);
        try { draftId = m.createDraftReply(draftText).getId(); } catch (err) { draftId = ''; }
      }
      var id = Utilities.getUuid().slice(0, 8);
      emailSh.appendRow([id, m.getDate(), from, subject, clean_(text).slice(0, 300),
        r.app ? r.app.Company : companyFrom_(subject, from), r.app ? r.app.ID : '', r.cat, r.needsReply ? 'Yes' : 'No',
        t.getId(), m.getId(), draftId, draftText, r.needsReply ? 'Pending' : 'Not needed',
        'https://mail.google.com/mail/u/0/#all/' + t.getId()]);
      known[m.getId()] = true;
      added++;

      if (r.app) {
        var newStatus = { Interview: 'Interview', Rejection: 'Rejected', Offer: 'Offer', Assessment: 'Replied', Question: 'Replied', Confirmation: 'Applied' }[r.cat];
        var rank = { Draft: 0, Applied: 1, Replied: 2, Interview: 3, Rejected: 3, Offer: 4 };
        if (newStatus && (rank[newStatus] || 0) >= (rank[r.app.Status] || 0) && r.app.Status !== newStatus) {
          setAppField_(r.app.ID, 'Status', newStatus);
          r.app.Status = newStatus;
        }
      }
      if (!silent && r.cat !== 'Confirmation') {
        notify_(icon_(r.cat) + ' ' + (r.app ? r.app.Company : senderName_(from)) + '\n' + subject +
          (r.needsReply ? '\n\nA reply draft is ready in the app. Review it, then press Send.' : ''));
      }
      if (!silent) log_(catAr_(r.cat) + ': ' + (r.app ? r.app.Company : senderName_(from)) + ' - ' + subject);
    });
  });
  return added;
}

/* Returns null for mail that is not about your applications. */
function analyze_(apps, from, subject, text) {
  var body = text.slice(0, 2500);
  var all = subject + '\n' + body;
  var app = matchApp_(apps, subject, from.replace(/<.*>/, ''), body.slice(0, 1500));
  var noise = NOISE_SENDER.test(from) || NOISE_SUBJECT.test(subject);
  var cat = classify_(subject, body);
  // Bulk / promo mail is dropped unless it clearly concerns one of your applications.
  if (noise && !(app && cat !== 'Info')) return null;
  if (!app && cat === 'Info') return null;
  if (!app && cat === 'Question' && NOREPLY.test(from)) return null;
  var person = !NOREPLY.test(from) && !/linkedin\.com|workable|greenhouse|lever\.co|smartrecruiters|bayt|gulftalent|wuzzuf|myworkday|successfactors|taleo/i.test(from.replace(/.*</, ''));
  var needsReply = (cat === 'Interview' || cat === 'Question' || cat === 'Offer' || (cat === 'Assessment' && person)) && !NOREPLY.test(from);
  return { app: app, cat: cat, needsReply: needsReply };
}

function classify_(subject, body) {
  var all = subject + '\n' + body;
  if (RX_OFFER.test(all)) return 'Offer';
  // An auto "thanks for applying" stays a confirmation even if its body mentions interviews or "unfortunately".
  if (RX_CONFIRM.test(subject)) return RX_INVITE.test(body) && !RX_CONFIRM.test(body) ? 'Interview' : 'Confirmation';
  if (RX_REJECT.test(all)) return 'Rejection';
  if (RX_INVITE.test(all)) return 'Interview';
  if (RX_ASSESS.test(all)) return 'Assessment';
  if (RX_CONFIRM.test(all)) return 'Confirmation';
  if (RX_QUESTION.test(all)) return 'Question';
  return 'Info';
}

function norm_(s) {
  return String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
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

/* The subject decides first (it names the company), then the sender, then the body. */
function matchApp_(apps, subject, from, body) {
  var parts = [norm_(subject).replace(/confidentiel/g, 'confidential'), norm_(from), norm_(body)];
  for (var i = 0; i < parts.length; i++) {
    var best = null, bestScore = 0;
    apps.forEach(function (a) {
      if (!a.Company) return;
      var sc = scoreApp_(a, parts[i]);
      if (sc > bestScore) { bestScore = sc; best = a; }
    });
    // Body text is full of generic words, so it needs a stronger match than the subject or sender.
    if (bestScore >= (i === 2 ? 5 : 4)) return best;
  }
  return null;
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
  for (var i = 1; i < aVals.length; i++) if (/^(Replied|Interview|Rejected)$/.test(aVals[i][sc])) aSh.getRange(i + 1, sc + 1).setValue('Applied');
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
  return { Interview: 'مقابلة', Offer: 'عرض وظيفي', Rejection: 'رفض', Question: 'سؤال', Assessment: 'اختبار', Confirmation: 'تأكيد استلام', Info: 'معلومة' }[cat] || cat;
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
