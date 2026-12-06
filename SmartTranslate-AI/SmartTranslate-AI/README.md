# SmartTranslate AI — Language Translator

A responsive language translator website built with HTML, CSS and vanilla JavaScript. It uses the **MyMemory Translation API** for real text translation and browser speech features for voice input and text-to-speech.

## Features

- Translate text between a selection of popular languages
- Swap source and target languages
- Voice input using the browser Speech Recognition API
- Text-to-speech playback using the browser Speech Synthesis API
- Copy translated text
- Translation history saved in browser LocalStorage
- Dark/light appearance toggle
- Responsive desktop, tablet and mobile layout
- Keyboard shortcut: `Ctrl + Enter` (or `Cmd + Enter`) to translate

## Run the project

1. Extract `SmartTranslate-AI.zip`.
2. Open the `SmartTranslate-AI` folder in VS Code.
3. Recommended: install the **Live Server** extension.
4. Right-click `index.html` and choose **Open with Live Server**.
5. Enter text, select languages and click **Translate now**.

You can also open `index.html` directly in a modern browser for text translation. For microphone features, use localhost (Live Server) or HTTPS and allow microphone permission.

## API integration

The project calls the MyMemory public endpoint:

`https://api.mymemory.translated.net/get?q=Hello&langpair=en|te`

In `script.js`, the request is built with `URLSearchParams`:

```js
const params = new URLSearchParams({
  q: text,
  langpair: `${sourceLanguage}|${targetLanguage}`
});
const response = await fetch(
  `https://api.mymemory.translated.net/get?${params.toString()}`
);
const data = await response.json();
```

No API key is required for the public MyMemory endpoint. The public service has usage limits and availability can vary. If it is temporarily unavailable, try again later or configure another translation provider. Avoid putting private API keys in browser JavaScript; use a backend proxy for paid providers.

## Browser support notes

- Voice input uses `SpeechRecognition` / `webkitSpeechRecognition`; it is not supported in every browser. Chrome and Edge generally provide the best support. Microphone permission is required.
- Text-to-speech uses `speechSynthesis`. The available voices depend on the user's operating system and browser.
- Some language pairs may not be available from the translation provider even if they appear in the dropdown.
- An internet connection is required for translation and Google Fonts.

## Project structure

```text
SmartTranslate-AI/
├── index.html
├── style.css
├── script.js
└── README.md
```

## Customization

- Add or remove language options in both language `<select>` elements in `index.html`.
- Add matching language codes to `languageNames` in `script.js`.
- Change colors and layout in `style.css`.
- Change `API_URL` in `script.js` if you later integrate a different translation service.

## Important

This is a learning/demo project, not a certified translation service. Review important translations before relying on them.
