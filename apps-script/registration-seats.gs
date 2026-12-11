/**
 * 讓 AI 動起來｜兩場報名表名額控制（獨立 Apps Script 專案）
 *
 * 每一場是一份獨立的 Google 表單。收到報名就重算該場人數，
 * 滿 40 位就關閉那份表單；報名頁透過 doGet 讀人數，把額滿場次的按鈕鎖起來。
 *
 * 安裝：
 * 1. script.google.com 新增專案，貼上這整份並儲存。
 * 2. 執行 setup 並授權（會建立觸發器、更新表單標題、發布表單；不動表單說明以保留格式）。
 *    執行紀錄會印出兩份表單的公開網址。
 * 3. 部署 → 新增部署作業 → 網頁應用程式；執行身分「我」、存取權「所有人」。
 * 4. 網頁應用程式網址貼到 register.html 的 SEATS_API。
 */
const SESSIONS = [
  { id: '0107', formId: '1JTW_wbgGobDCFV40XYlsieJs2bPq2qOsjTO-bzftVRY', date: '2027/01/07（四）18:30–21:30', cap: 40 },
  { id: '0114', formId: '1yhn3hQ0koJkcR7WoG1EKj0gM0KgguAor5_1etQJKHmE', date: '2027/01/14（四）18:30–21:30', cap: 40 },
];
const REGISTER_PAGE = 'https://elyantw.com/register.html';
const TITLE = 'ViviDoo｜讓 AI 動起來・企業 AI 實作工作坊';

function setup() {
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
  SESSIONS.forEach(s => {
    const form = FormApp.openById(s.formId);
    form.setTitle(`${TITLE}｜${s.date.slice(5, 10)} 場`);
    try { form.setPublished(true); } catch (e) { /* 舊版表單沒有發布狀態 */ }
    ScriptApp.newTrigger('onSubmit').forForm(form).onFormSubmit().create();
    refresh_(s);
    Logger.log(`${s.id} ${form.getPublishedUrl()}`);
  });
}

function onSubmit(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const formId = e && e.source ? e.source.getId() : null;
    SESSIONS.filter(s => !formId || s.formId === formId).forEach(refresh_);
  } finally {
    lock.releaseLock();
  }
}

/** 滿額就關表單，未滿就開著。 */
function refresh_(s) {
  const form = FormApp.openById(s.formId);
  const taken = form.getResponses().length;
  const full = taken >= s.cap;
  if (full) {
    const next = SESSIONS.find(o => o !== s && FormApp.openById(o.formId).getResponses().length < o.cap);
    form.setCustomClosedFormMessage(next
      ? `${s.date.slice(5, 10)} 場已額滿，請改報名 ${next.date.slice(5, 10)} 場：${REGISTER_PAGE}`
      : `兩場皆已額滿，感謝支持。想參加下一梯次，請來信 allisonliu33@gmail.com。`);
  }
  form.setAcceptingResponses(!full);
  return { id: s.id, taken: Math.min(taken, s.cap), cap: s.cap, full };
}

/** 報名頁讀取用：只回傳各場人數與是否額滿，不含個資。 */
function doGet() {
  const sessions = SESSIONS.map(s => {
    const form = FormApp.openById(s.formId);
    const taken = form.getResponses().length;
    return { id: s.id, taken: Math.min(taken, s.cap), cap: s.cap, full: taken >= s.cap || !form.isAcceptingResponses(), url: form.getPublishedUrl() };
  });
  return ContentService.createTextOutput(JSON.stringify({ sessions }))
    .setMimeType(ContentService.MimeType.JSON);
}
