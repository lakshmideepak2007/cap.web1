# SmartTranslate AI — Login & Database Edition

This version keeps the original MyMemory translation API and adds account registration/login plus per-user translation history stored in a local SQLite database.

## Requirements
- Python 3.10+
- Internet connection for MyMemory translation and Google Fonts

## Run on Windows (VS Code)
1. Extract this ZIP.
2. Open the `SmartTranslate-AI` folder in VS Code.
3. Open Terminal > New Terminal.
4. Create a virtual environment:
   ```powershell
   py -m venv .venv
   .venv\\Scripts\\Activate.ps1
   ```
   If PowerShell blocks activation, run `Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass`, then activate again.
5. Install dependencies:
   ```powershell
   py -m pip install -r requirements.txt
   ```
6. Start the server:
   ```powershell
   py app.py
   ```
7. Open http://127.0.0.1:5000 in your browser.
8. Use **Login / Sign up** to create an account. Translate while logged in; your history is saved in `smarttranslate.db`.

## Verify everything works
- `py test_app.py` - 39 automated checks (signup, login, DB storage, history, security). Uses a temporary DB.
- `py check_db.py` - prints the users and translations actually stored in `smarttranslate.db`.
- `py check_translation.py` - live test of the MyMemory translation service (needs internet).

## What was added
- Flask backend and SQLite database
- Account registration and login
- Password hashing using Werkzeug
- Server-side session cookie
- Per-account translation history (up to 20 displayed)
- Logout and history loading from the database
- Translation now runs through the Flask server (`/api/translate`): long text is split into safe chunks, and the result is saved to the database automatically when you are logged in
- Optional: set `MYMEMORY_EMAIL` to raise the free daily translation limit

## Existing translation API
The project still uses the public MyMemory endpoint:
`https://api.mymemory.translated.net/get`

## Important security/deployment notes
- This is a local learning/demo setup. Do not deploy with the default Flask `SECRET_KEY`.
- Set a long random `SECRET_KEY` environment variable before deployment and use HTTPS.
- Add CSRF protection, rate limiting, email verification and password reset before production use.
- SQLite is stored locally on the machine running Flask; it is not cloud-hosted. To use Supabase/PostgreSQL, a separate integration is required.
- Do not run this version by opening `index.html` with Live Server. Run `py app.py` and visit the Flask URL.
