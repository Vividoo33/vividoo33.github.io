/**
 * AI 動起來｜報名表名額控制（獨立 Apps Script 專案）
 *
 * 每一場是一份獨立的 Google 表單。收到報名就重算該場人數，
 * 滿 30 位就關閉那份表單；報名頁透過 doGet 讀人數，把額滿場次的按鈕鎖起來。
 *
 * 安裝：
 * 1. script.google.com 新增專案，貼上這整份並儲存。
 * 2. 執行 setup 並授權（會建立觸發器、更新表單標題、發布表單；不動表單說明以保留格式）。
 *    執行紀錄會印出兩份表單的公開網址。
 * 3. 部署 → 新增部署作業 → 網頁應用程式；執行身分「我」、存取權「所有人」。
 * 4. 網頁應用程式網址貼到 register.html 的 SEATS_API 與 download.html 的 API。
 *
 * 學員下載頁（download.html）：專案設定 → 指令碼屬性，新增下列屬性。改屬性立即生效，不用重新部署。
 *   DOWNLOAD_URL    課程資料的 Google Drive 連結；沒填就顯示「尚未開放」。
 *   EXTRA_EMAILS    選填，沒走表單但可下載的 Email，用逗號分隔。
 *   BLOCKED_EMAILS  選填，有報名但不可下載的 Email（例如未付款），用逗號分隔。
 * 這個檔案在公開的 repo，連結與 Email 不要寫進程式碼。
 */
const SESSIONS = [
  { id: '0107', formId: '1JTW_wbgGobDCFV40XYlsieJs2bPq2qOsjTO-bzftVRY', date: '2027/01/07（四）18:30–21:30', cap: 30 },
];
const REGISTER_PAGE = 'https://elyantw.com/register.html';
const TITLE = 'ViviDoo｜AI 動起來・企業 AI 實作工作坊';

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
      : `本場已額滿，感謝支持。想參加下一梯次，請來信 allisonliu33@gmail.com。`);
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

const EMAIL_QUESTION = 'Email';
const MAX_MISSES = 60; // 10 分鐘內查無名單的總次數上限，擋大量猜 Email

/** 學員下載頁用：Email 在名單內才回傳課程連結。 */
function doPost(e) {
  return ContentService.createTextOutput(JSON.stringify(lookup_(e)))
    .setMimeType(ContentService.MimeType.JSON);
}

function lookup_(e) {
  const email = normalize_(e && e.parameter && e.parameter.email);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return { status: 'invalid' };

  const cache = CacheService.getScriptCache();
  const key = `misses-${Math.floor(Date.now() / 600000)}`;
  const misses = Number(cache.get(key)) || 0;
  if (misses >= MAX_MISSES) return { status: 'busy' };

  const props = PropertiesService.getScriptProperties();
  const listed = name => (props.getProperty(name) || '').split(/[,，;；\s]+/).map(normalize_).includes(email);
  if (listed('BLOCKED_EMAILS') || !(listed('EXTRA_EMAILS') || registered_(email))) {
    cache.put(key, String(misses + 1), 600);
    return { status: 'not_found' };
  }
  const url = (props.getProperty('DOWNLOAD_URL') || '').trim();
  return url ? { status: 'ok', url } : { status: 'not_ready' };
}

function registered_(email) {
  return SESSIONS.some(s => {
    const form = FormApp.openById(s.formId);
    const item = form.getItems().find(i => i.getTitle().trim() === EMAIL_QUESTION);
    if (!item) throw new Error(`表單 ${s.id} 找不到「${EMAIL_QUESTION}」題目`);
    return form.getResponses().some(r => {
      const answer = r.getResponseForItem(item);
      return !!answer && normalize_(answer.getResponse()) === email;
    });
  });
}

/** 全形轉半形、去空白、轉小寫，避免手機輸入法造成比對失敗。 */
function normalize_(value) {
  return String(value || '').normalize('NFKC').replace(/\s+/g, '').toLowerCase();
}
