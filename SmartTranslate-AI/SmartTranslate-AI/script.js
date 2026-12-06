const API_URL = "https://api.mymemory.translated.net/get";
const $ = (id) => document.getElementById(id);
const sourceLang = $("sourceLang"), targetLang = $("targetLang");
const sourceText = $("sourceText"), translatedText = $("translatedText");
const translateBtn = $("translateBtn"), message = $("message");
const copyBtn = $("copyBtn"), speakBtn = $("speakBtn");
const HISTORY_KEY = "smarttranslate_history_v1";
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
function getHistory() {
  try { return JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]"); }
  catch { return []; }
}
function saveHistory(item) {
  const history = [item, ...getHistory()].slice(0, 20);
  localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
  renderHistory();
}
function renderHistory() {
  const list = $("historyList"), history = getHistory();
  if (!history.length) {
    list.innerHTML = '<div class="empty-history"><span class="empty-icon">◷</span><strong>No translations yet</strong><span>Your recent translations will show up here.</span></div>';
    return;
  }
  list.innerHTML = history.map((item, index) => `
    <article class="history-item">
      <div class="history-column"><div class="history-language">${escapeHTML(languageNames[item.from] || item.from)} → ${escapeHTML(languageNames[item.to] || item.to)}</div><div class="history-text" title="${escapeHTML(item.original)}">${escapeHTML(item.original)}</div></div>
      <div class="history-column"><div class="history-language">TRANSLATION</div><div class="history-text" title="${escapeHTML(item.translated)}">${escapeHTML(item.translated)}</div></div>
      <div class="history-actions"><button data-action="load" data-index="${index}">↗ Open</button><button data-action="copy" data-index="${index}">▢</button></div>
    </article>`).join("");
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
    // MyMemory's public GET endpoint; URLSearchParams safely encodes text and language pair.
    const params = new URLSearchParams({ q: text, langpair: `${from}|${to}` });
    const response = await fetch(`${API_URL}?${params.toString()}`);
    if (!response.ok) throw new Error(`Translation service returned ${response.status}`);
    const data = await response.json();
    if (data.responseStatus !== 200 || !data.responseData?.translatedText) {
      throw new Error(data.responseDetails || "The translation service could not translate this text.");
    }
    currentTranslation = decodeEntities(data.responseData.translatedText);
    translatedText.textContent = currentTranslation;
    copyBtn.disabled = speakBtn.disabled = false;
    $("translationMeta").textContent = "Translated with MyMemory";
    setMessage("Translation complete. You can copy or listen to the result.");
    saveHistory({ original:text, translated:currentTranslation, from, to, time:Date.now() });
  } catch (error) {
    translatedText.textContent = "We couldn't complete this translation. Please try again.";
    translatedText.classList.add("placeholder");
    setMessage(error.message || "Something went wrong. Check your internet connection and try again.", true);
  } finally {
    translateBtn.disabled = false;
    translateBtn.innerHTML = '<span class="btn-sparkle">✦</span> Translate now <span class="btn-arrow">→</span>';
  }
}
function decodeEntities(text) {
  const el = document.createElement("textarea");
  el.innerHTML = text;
  return el.value;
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
  const item = getHistory()[Number(button.dataset.index)];
  if (!item) return;
  if (button.dataset.action === "load") {
    sourceLang.value = item.from; targetLang.value = item.to;
    sourceText.value = item.original; currentTranslation = item.translated;
    translatedText.textContent = item.translated; translatedText.classList.remove("placeholder");
    copyBtn.disabled = speakBtn.disabled = false; updateCount();
    $("translator").scrollIntoView({behavior:"smooth"}); setMessage("Loaded a previous translation.");
  } else {
    try { await navigator.clipboard.writeText(item.translated); showToast("Copied from history"); }
    catch { showToast("Clipboard access is unavailable."); }
  }
});
$("clearHistoryBtn").addEventListener("click", () => {
  if (!getHistory().length) { showToast("Your history is already empty."); return; }
  if (confirm("Clear all saved translation history from this browser?")) {
    localStorage.removeItem(HISTORY_KEY); renderHistory(); showToast("Translation history cleared");
  }
});
$("themeToggle").addEventListener("click", () => {
  document.body.classList.toggle("light-mode");
  localStorage.setItem("smarttranslate_theme", document.body.classList.contains("light-mode") ? "light" : "dark");
});
if (localStorage.getItem("smarttranslate_theme") === "light") document.body.classList.add("light-mode");
renderHistory(); updateCount();
