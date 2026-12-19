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
  log_('Inbox check scheduled every 10 minutes');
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
  return json_({ ok: false, error: 'unknown action' });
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
      case 'checkNow': checkInbox(); return json_({ ok: true });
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
    applications: rows_(ss.getSheetByName(SHEET_APPS)),
    emails: rows_(ss.getSheetByName(SHEET_EMAILS)),
    activity: rows_(ss.getSheetByName(SHEET_ACTIVITY)).slice(-60),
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
  var sh = SpreadsheetApp.getActive().getSheetByName(SHEET_APPS);
  var f = findRow_(sh, 'ID', id);
  if (!f) return { ok: false, error: 'not found' };
  sh.getRange(f.row, f.head.indexOf(field) + 1).setValue(value);
  sh.getRange(f.row, f.head.indexOf('LastUpdate') + 1).setValue(new Date());
  return { ok: true };
}

function setStatus_(id, status) {
  var r = setAppField_(id, 'Status', status);
  if (r.ok) log_('Status of #' + id + ' set to ' + status);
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
  log_('Reply sent to ' + get('From') + ' (' + get('Subject') + ')');
  return { ok: true };
}

/* ---------------- Gmail scan ---------------- */

var ATS_SENDERS = /workable|greenhouse|lever\.co|smartrecruiters|bayt|linkedin|naukrigulf|gulftalent|wuzzuf|zoho ?recruit|bamboohr|teamtailor|recruitee|myworkday|successfactors|taleo|jobs-noreply/i;
var JOB_WORDS = /application|applying|applied|interview|candidate|position|role|vacancy|recruit|hiring|resume|cv\b|مقابلة|وظيفة|طلبك|التقديم|ترشيح/i;

function checkInbox() {
  var ss = SpreadsheetApp.getActive();
  var me = String(Session.getEffectiveUser().getEmail() || '').toLowerCase();
  var apps = rows_(ss.getSheetByName(SHEET_APPS));
  var emailSh = ss.getSheetByName(SHEET_EMAILS);
  var known = {};
  rows_(emailSh).forEach(function (e) { known[e.MessageId] = true; });

  var threads = GmailApp.search('in:inbox newer_than:7d -from:me', 0, 60);
  var added = 0;
  threads.forEach(function (t) {
    t.getMessages().forEach(function (m) {
      if (known[m.getId()]) return;
      var from = m.getFrom();
      if (me && from.toLowerCase().indexOf(me) >= 0) return;
      var subject = m.getSubject() || '';
      var text = (m.getPlainBody() || '').slice(0, 4000);
      var hay = (from + ' ' + subject + ' ' + text).toLowerCase();
      var app = matchApp_(apps, hay);
      var jobLike = ATS_SENDERS.test(from) || JOB_WORDS.test(subject + ' ' + text.slice(0, 800));
      if (!app && !jobLike) return;

      var cat = classify_(subject + ' ' + text);
      var needsReply = (cat === 'Interview' || cat === 'Question') && !/no-?reply|noreply|do-not-reply/i.test(from);
      var draftText = '', draftId = '';
      if (needsReply) {
        draftText = writeDraft_(cat, app, from, subject, text);
        try { draftId = m.createDraftReply(draftText).getId(); } catch (err) { draftId = ''; }
      }
      var id = Utilities.getUuid().slice(0, 8);
      emailSh.appendRow([id, m.getDate(), from, subject, text.slice(0, 280).replace(/\s+/g, ' '),
        app ? app.Company : '', app ? app.ID : '', cat, needsReply ? 'Yes' : 'No',
        t.getId(), m.getId(), draftId, draftText, needsReply ? 'Pending' : 'Not needed',
        'https://mail.google.com/mail/u/0/#inbox/' + t.getId()]);
      known[m.getId()] = true;
      added++;

      if (app) {
        var newStatus = { Interview: 'Interview', Rejection: 'Rejected', Offer: 'Offer' }[cat];
        if (newStatus) setStatus_(app.ID, newStatus);
        else if (app.Status === 'Applied' && cat !== 'Confirmation') setStatus_(app.ID, 'Replied');
      }
      notify_(icon_(cat) + ' ' + (app ? app.Company : senderName_(from)) + '\n' + subject +
        (needsReply ? '\n\nA reply draft is ready in the app. Review it, then press Send.' : ''));
      log_('New email (' + cat + ') from ' + senderName_(from) + ': ' + subject);
    });
  });
  return added;
}

function matchApp_(apps, hay) {
  var best = null, bestScore = 0;
  apps.forEach(function (a) {
    var name = String(a.Company || '').toLowerCase().replace(/[^a-z0-9\u0600-\u06FF ]/g, ' ');
    var words = name.split(/\s+/).filter(function (w) { return w.length > 3 && !/company|group|solutions|technologies|middle|east|consult|services|holding|limited|confidential/.test(w); });
    var score = 0;
    words.forEach(function (w) { if (hay.indexOf(w) >= 0) score += w.length; });
    var role = String(a.Role || '').toLowerCase();
    if (role && hay.indexOf(role.slice(0, 24)) >= 0) score += 10;
    if (score > bestScore) { bestScore = score; best = a; }
  });
  return bestScore >= 5 ? best : null;
}

function classify_(s) {
  var t = s.toLowerCase();
  if (/offer letter|job offer|pleased to offer|عرض وظيفي|عرض عمل/.test(t)) return 'Offer';
  if (/interview|schedule a (call|meeting)|availability|available for a call|meet with|calendly|teams meeting|zoom|مقابلة|موعد/.test(t)) return 'Interview';
  if (/unfortunately|not (be )?moving forward|regret|other candidates|not been successful|position has been filled|للأسف|نعتذر/.test(t)) return 'Rejection';
  if (/assessment|assignment|test link|hackerrank|codility|task/.test(t)) return 'Assessment';
  if (/received your application|thank you for (applying|your application)|application (was|has been) (sent|received|submitted)|we will review/.test(t)) return 'Confirmation';
  if (/\?|please (send|share|provide|confirm)|could you|can you|kindly|يرجى|نرجو/.test(t)) return 'Question';
  return 'Info';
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
