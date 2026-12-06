const $ = (id) => document.getElementById(id);
const sourceLang = $("sourceLang"), targetLang = $("targetLang");
const sourceText = $("sourceText"), translatedText = $("translatedText");
const translateBtn = $("translateBtn"), message = $("message");
const copyBtn = $("copyBtn"), speakBtn = $("speakBtn");
let loggedIn = false;
let currentTranslation = "";
let toastTimer;

const languageNames = {
  en:"English",te:"Telugu",hi:"Hindi",ta:"Tamil",kn:"Kannada",ml:"Malayalam",
  bn:"Bengali",mr:"Marathi",ur:"Urdu",es:"Spanish",fr:"French",de:"German",
  it:"Italian",pt:"Portuguese",ru:"Russian",ja:"Japanese",ko:"Korean",zh:"Chinese",
  ar:"Arabic",tr:"Turkish",id:"Indonesian",nl:"Dutch",th:"Thai",vi:"Vietnamese",
  pl:"Polish",uk:"Ukrainian",el:"Greek",he:"Hebrew",sv:"Swedish",fi:"Finnish",
  cs:"Czech",ro:"Romanian"
};

function showToast(text) {
  const toast = $("toast");
  toast.textContent = text;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 2400);
}
function setMessage(text, error=false) {
  message.textContent = text;
  message.style.color = error ? "#f3a1aa" : "";
}
let historyCache = [];
async function api(url, options = {}) {
  const r = await fetch(url, {
    credentials: "same-origin",
    headers: options.body ? {"Content-Type": "application/json"} : undefined,
    ...options
  });
  let data = {};
  try { data = await r.json(); }
  catch { data = { error: "The Flask server did not answer. Run 'py app.py' and open http://127.0.0.1:5000 (not Live Server or a file)." }; }
  return { ok: r.ok, status: r.status, data };
}
async function getHistory() {
  if (!loggedIn) { historyCache = []; return []; }
  const { ok, data } = await api("/api/history");
  historyCache = ok ? data : [];
  return historyCache;
}
function formatTime(sql) {
  const d = new Date(String(sql).replace(" ", "T") + "Z");   // SQLite stores UTC
  return isNaN(d) ? "" : d.toLocaleString([], {dateStyle:"medium", timeStyle:"short"});
}
async function renderHistory() {
  const list = $("historyList"), history = await getHistory();
  if (!history.length) {
    const hint = loggedIn ? "Translate something and it will be saved here." : "Log in and translate to save your history.";
    list.innerHTML = `<div class="empty-history"><span class="empty-icon">◷</span><strong>No translations yet</strong><span>${hint}</span></div>`;
    return;
  }
  list.innerHTML = history.map((item, index) => `
    <article class="history-item">
      <div class="history-column"><div class="history-language">${escapeHTML(languageNames[item.from] || item.from)} → ${escapeHTML(languageNames[item.to] || item.to)}</div><div class="history-text" title="${escapeHTML(item.original)}">${escapeHTML(item.original)}</div><div class="history-time">${escapeHTML(formatTime(item.created_at))}</div></div>
      <div class="history-column"><div class="history-language">TRANSLATION</div><div class="history-text" title="${escapeHTML(item.translated)}">${escapeHTML(item.translated)}</div></div>
      <div class="history-actions"><button data-action="load" data-index="${index}">↗ Open</button><button data-action="copy" data-index="${index}" title="Copy">▢</button><button class="del" data-action="delete" data-index="${index}" title="Delete">✕</button></div>
    </article>`).join("");
}
async function refreshAuth() {
  const { data } = await api("/api/me");
  if (data.error) setMessage(data.error, true);
  loggedIn = !!data.logged_in;
  const area = $("authArea");
  area.innerHTML = loggedIn
    ? `<span class="auth-email">${escapeHTML(data.email)}</span><button class="auth-button" id="logoutBtn">Log out</button>`
    : `<button class="auth-button" id="openAuthBtn">Login / Sign up</button>`;
  $("logoutBtn")?.addEventListener("click", async () => {
    await api("/api/logout", {method:"POST"});
    await refreshAuth(); await renderHistory(); showToast("Logged out.");
  });
  $("openAuthBtn")?.addEventListener("click", () => openAuth("login"));
}
function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}
function updateCount() { $("charCount").textContent = `${sourceText.value.length.toLocaleString()} / 5,000`; }
sourceText.addEventListener("input", updateCount);

async function translate() {
  const text = sourceText.value.trim();
  const from = sourceLang.value, to = targetLang.value;
  if (!text) { setMessage("Enter some text before translating.", true); sourceText.focus(); return; }
  if (from === to) { setMessage("Choose two different languages.", true); return; }
  translateBtn.disabled = true;
  translateBtn.innerHTML = '<span class="btn-sparkle">✦</span> Translating…';
  setMessage("Connecting to translation service…");
  translatedText.textContent = "Working on your translation…";
  translatedText.classList.remove("placeholder");
  copyBtn.disabled = speakBtn.disabled = true;
  try {
    const { ok, data } = await api("/api/translate", {
      method: "POST", body: JSON.stringify({ text, from, to })
    });
    if (!ok) throw new Error(data.error || "The translation could not be completed.");
    currentTranslation = data.translated;
    translatedText.textContent = currentTranslation;
    copyBtn.disabled = speakBtn.disabled = false;
    $("translationMeta").textContent = "Translated with MyMemory";
    if (data.saved) {
      setMessage("Translation complete and saved to your history.");
      await renderHistory();
    } else {
      setMessage("Translation complete. Log in to save it to your history.");
    }
  } catch (error) {
    translatedText.textContent = "We couldn't complete this translation. Please try again.";
    translatedText.classList.add("placeholder");
    setMessage(error.message || "Something went wrong. Please try again.", true);
  } finally {
    translateBtn.disabled = false;
    translateBtn.innerHTML = '<span class="btn-sparkle">✦</span> Translate now <span class="btn-arrow">→</span>';
  }
}
translateBtn.addEventListener("click", translate);
sourceText.addEventListener("keydown", e => {
  if ((e.ctrlKey || e.metaKey) && e.key === "Enter") translate();
});
$("swapBtn").addEventListener("click", () => {
  const from = sourceLang.value;
  sourceLang.value = targetLang.value;
  targetLang.value = from;
  const oldInput = sourceText.value;
  sourceText.value = currentTranslation || "";
  if (oldInput && currentTranslation) {
    currentTranslation = oldInput;
    translatedText.textContent = oldInput;
    translatedText.classList.remove("placeholder");
    copyBtn.disabled = speakBtn.disabled = false;
  } else {
    currentTranslation = "";
    translatedText.textContent = "Your translation will appear here...";
    translatedText.classList.add("placeholder");
    copyBtn.disabled = speakBtn.disabled = true;
  }
  updateCount();
  setMessage("Languages swapped. Translate again to refresh the result.");
});
$("clearBtn").addEventListener("click", () => {
  sourceText.value = "";
  currentTranslation = "";
  translatedText.textContent = "Your translation will appear here...";
  translatedText.classList.add("placeholder");
  copyBtn.disabled = speakBtn.disabled = true;
  $("translationMeta").textContent = "Powered by MyMemory API";
  updateCount(); setMessage("Text cleared.");
});
copyBtn.addEventListener("click", async () => {
  if (!currentTranslation) return;
  try { await navigator.clipboard.writeText(currentTranslation); showToast("Translation copied to clipboard"); }
  catch { showToast("Clipboard access is unavailable in this browser."); }
});
function speak(text, lang) {
  if (!("speechSynthesis" in window)) { showToast("Text-to-speech is not supported in this browser."); return; }
  speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = lang;
  speechSynthesis.speak(utterance);
}
speakBtn.addEventListener("click", () => speak(currentTranslation, targetLang.value));
$("voiceBtn").addEventListener("click", () => {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) { showToast("Voice input works best in Chrome or Edge."); return; }
  const recognition = new SpeechRecognition();
  recognition.lang = sourceLang.value;
  recognition.interimResults = false;
  recognition.maxAlternatives = 1;
  $("voiceBtn").disabled = true;
  $("voiceBtn").innerHTML = '<span class="tool-icon">🎙</span> Listening…';
  setMessage("Listening… Speak clearly into your microphone.");
  recognition.onresult = event => {
    sourceText.value = event.results[0][0].transcript;
    updateCount(); setMessage("Voice captured. Press Translate now when ready.");
  };
  recognition.onerror = event => setMessage(`Voice input error: ${event.error}. Check microphone permission.`, true);
  recognition.onend = () => {
    $("voiceBtn").disabled = false;
    $("voiceBtn").innerHTML = '<span class="tool-icon">🎙</span> Voice input';
  };
  try { recognition.start(); } catch { $("voiceBtn").disabled = false; }
});
$("historyList").addEventListener("click", async event => {
  const button = event.target.closest("button[data-action]");
  if (!button) return;
  const item = historyCache[Number(button.dataset.index)];
  if (!item) return;
  if (button.dataset.action === "load") {
    sourceLang.value = item.from; targetLang.value = item.to;
    sourceText.value = item.original; currentTranslation = item.translated;
    translatedText.textContent = item.translated; translatedText.classList.remove("placeholder");
    copyBtn.disabled = speakBtn.disabled = false; updateCount();
    $("translator").scrollIntoView({behavior:"smooth"}); setMessage("Loaded a previous translation.");
  } else if (button.dataset.action === "delete") {
    const r = await api(`/api/history/${item.id}`, {method:"DELETE"});
    if (r.ok) { await renderHistory(); showToast("Deleted."); } else showToast(r.data.error || "Could not delete.");
  } else {
    try { await navigator.clipboard.writeText(item.translated); showToast("Copied from history"); }
    catch { showToast("Clipboard access is unavailable."); }
  }
});
$("clearHistoryBtn").addEventListener("click", async () => {
  if (!loggedIn) { showToast("Log in to manage saved history."); return; }
  const history = await getHistory();
  if (!history.length) { showToast("Your history is already empty."); return; }
  if (confirm("Clear all saved translation history for this account?")) {
    const r = await api("/api/history", {method:"DELETE"});
    if (r.ok) { await renderHistory(); showToast("Translation history cleared"); }
    else showToast(r.data.error || "Could not clear history.");
  }
});
$("themeToggle").addEventListener("click", () => {
  document.body.classList.toggle("light-mode");
  localStorage.setItem("smarttranslate_theme", document.body.classList.contains("light-mode") ? "light" : "dark");
});
if (localStorage.getItem("smarttranslate_theme") === "light") document.body.classList.add("light-mode");
updateCount();

// ---------- Account dialog (login + signup) ----------
const authModal = $("authModal");
let authMode = "login";
function setAuthMode(mode) {
  authMode = mode;
  const signup = mode === "signup";
  $("tabLogin").classList.toggle("active", !signup); $("tabSignup").classList.toggle("active", signup);
  $("tabLogin").setAttribute("aria-selected", String(!signup)); $("tabSignup").setAttribute("aria-selected", String(signup));
  $("authTitle").textContent = signup ? "Create your account" : "Welcome back";
  $("authIntro").textContent = signup ? "Sign up free to keep your translation history across sessions." : "Log in to save your translation history to your account.";
  $("authSubmit").textContent = signup ? "Create account" : "Log in";
  $("confirmWrap").hidden = !signup;
  $("authConfirm").required = signup;
  $("authPassword").autocomplete = signup ? "new-password" : "current-password";
  $("authMessage").textContent = ""; $("authMessage").classList.remove("error");
}
function openAuth(mode) { setAuthMode(mode); authModal.classList.add("show"); setTimeout(() => $("authEmail").focus(), 50); }
function closeAuth() { authModal.classList.remove("show"); $("authPassword").value = ""; $("authConfirm").value = ""; }
function authError(text) { $("authMessage").textContent = text; $("authMessage").classList.add("error"); }

$("closeAuth").addEventListener("click", closeAuth);
authModal.addEventListener("click", e => { if (e.target === authModal) closeAuth(); });
document.addEventListener("keydown", e => { if (e.key === "Escape") closeAuth(); });
$("tabLogin").addEventListener("click", () => setAuthMode("login"));
$("tabSignup").addEventListener("click", () => setAuthMode("signup"));
$("pwToggle").addEventListener("click", () => {
  const show = $("authPassword").type === "password";
  $("authPassword").type = show ? "text" : "password";
  $("pwToggle").textContent = show ? "Hide" : "Show";
});
$("authForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const email = $("authEmail").value.trim(), password = $("authPassword").value;
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return authError("Enter a valid email address.");
  if (password.length < 8) return authError("Password must be at least 8 characters.");
  if (authMode === "signup" && password !== $("authConfirm").value) return authError("Passwords do not match.");
  $("authSubmit").disabled = true;
  try {
    const { ok, data } = await api(authMode === "signup" ? "/api/register" : "/api/login", {
      method: "POST", body: JSON.stringify({ email, password })
    });
    if (!ok) return authError(data.error || "Unable to continue.");
    closeAuth();
    await refreshAuth(); await renderHistory();
    showToast(authMode === "signup" ? "Account created. Welcome to SmartTranslate!" : "Logged in. Welcome back!");
  } catch { authError("Could not reach the server. Is app.py running?"); }
  finally { $("authSubmit").disabled = false; }
});

(async () => { await refreshAuth(); await renderHistory(); })();
