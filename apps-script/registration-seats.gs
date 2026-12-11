/**
 * AI 動起來｜報名名額控制（貼到 Google 表單的 Apps Script）
 *
 * 做什麼：
 * 1. 在表單加入「場次」單選題（第一次執行 setup 時）。
 * 2. 每收到一筆報名就重算各場人數；滿 40 位的場次自動從選項移除，
 *    報名者只能選還有名額的下一場。兩場都滿就關閉表單。
 * 3. 提供網址給報名頁讀取已報名人數（doGet），頁面顯示「剩 N 位／額滿」。
 *
 * 安裝步驟：
 * 1. 開啟表單編輯畫面 → 右上「⋮」→「Apps Script」，把這整份貼上並儲存。
 * 2. 上方函式選單選 setup → 執行，依提示授權。
 * 3. 「部署」→「新增部署作業」→ 類型「網頁應用程式」，
 *    執行身分：我；存取權：所有人 → 部署，複製網址。
 * 4. 把網址貼到 register.html 的 SEATS_API。
 *
 * 改日期或名額：改下面 SESSIONS，再執行一次 setup。
 * label 必須和 register.html 的 SESSIONS 一字不差。
 */
const SESSIONS = [
  { label: '2027/01/07（四）18:30–21:30', cap: 40 },
  { label: '2027/01/14（四）18:30–21:30', cap: 40 },
];
const QUESTION_TITLE = '場次';
const CLOSED_MESSAGE = '兩場皆已額滿，感謝支持。想參加下一梯次，請來信 allisonliu33@gmail.com。';

function setup() {
  const form = FormApp.getActiveForm();
  let item = findSessionItem_(form);
  if (!item) {
    item = form.addMultipleChoiceItem().setTitle(QUESTION_TITLE).setRequired(true);
    form.moveItem(item.getIndex(), 0); // 放在第一題
  }
  ScriptApp.getProjectTriggers()
    .filter(t => t.getHandlerFunction() === 'onSubmit')
    .forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('onSubmit').forForm(form).onFormSubmit().create();
  refresh_();
}

function onSubmit() {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { refresh_(); } finally { lock.releaseLock(); }
}

/** 重算人數，只留還有名額的場次。 */
function refresh_() {
  const form = FormApp.getActiveForm();
  const item = findSessionItem_(form).asMultipleChoiceItem();
  const taken = countTaken_(form);
  const open = SESSIONS.filter(s => (taken[s.label] || 0) < s.cap);
  if (open.length === 0) {
    form.setCustomClosedFormMessage(CLOSED_MESSAGE).setAcceptingResponses(false);
    return taken;
  }
  item.setChoiceValues(open.map(s => s.label));
  form.setAcceptingResponses(true);
  return taken;
}

function countTaken_(form) {
  const item = findSessionItem_(form);
  const taken = {};
  SESSIONS.forEach(s => (taken[s.label] = 0));
  if (!item) return taken;
  form.getResponses().forEach(r => {
    const answer = r.getResponseForItem(item);
    const value = answer && answer.getResponse();
    if (value in taken) taken[value] += 1;
  });
  return taken;
}

function findSessionItem_(form) {
  return form.getItems(FormApp.ItemType.MULTIPLE_CHOICE)
    .find(i => i.getTitle() === QUESTION_TITLE) || null;
}

/** 報名頁讀取用：只回傳各場人數，不含任何個資。 */
function doGet() {
  const taken = countTaken_(FormApp.getActiveForm());
  return ContentService.createTextOutput(JSON.stringify({ taken }))
    .setMimeType(ContentService.MimeType.JSON);
}
