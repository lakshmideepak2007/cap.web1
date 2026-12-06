
"""SmartTranslate AI - Flask backend (login, SQLite storage, translation proxy)."""

import html
import os
import re
import secrets
import sqlite3
import time
import json
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from functools import wraps

from flask import Flask, jsonify, request, send_from_directory, session
from werkzeug.security import check_password_hash, generate_password_hash


# =========================================================
# CONFIGURATION
# =========================================================

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.environ.get(
    "DB_PATH",
    os.path.join(BASE_DIR, "smarttranslate.db")
)

MYMEMORY_URL = "https://api.mymemory.translated.net/get"
MYMEMORY_EMAIL = os.environ.get("MYMEMORY_EMAIL", "")

MAX_TEXT_CHARS = 5000
CHUNK_BYTES = 400
MAX_CHUNKS = 60

STATIC_FILES = {"index.html", "style.css", "script.js"}

LANGS = {
    c: c
    for c in (
        "en te hi ta kn ml bn mr ur es fr de it pt ru ja ko ar tr "
        "id nl th vi pl uk el he sv fi cs ro"
    ).split()
}

LANGS["zh"] = "zh-CN"

NO_SPACE_LANGS = {"ja", "zh", "th"}


# =========================================================
# SECRET KEY
# =========================================================

def _load_secret_key():
    """Load a persistent secret key or generate one."""

    key = os.environ.get("SECRET_KEY")

    if key:
        return key

    path = os.path.join(BASE_DIR, ".secret_key")

    try:
        with open(path, "r", encoding="utf-8") as f:
            saved = f.read().strip()

            if saved:
                return saved

    except OSError:
        pass

    key = secrets.token_hex(32)

    try:
        with open(path, "w", encoding="utf-8") as f:
            f.write(key)

    except OSError:
        pass

    return key


# =========================================================
# FLASK APPLICATION
# =========================================================

app = Flask(__name__, static_folder=None)

app.secret_key = _load_secret_key()

app.config.update(
    SESSION_COOKIE_HTTPONLY=True,
    SESSION_COOKIE_SAMESITE="Lax",
    SESSION_COOKIE_SECURE=os.environ.get("HTTPS_ONLY") == "1",
    PERMANENT_SESSION_LIFETIME=60 * 60 * 24 * 14,
    MAX_CONTENT_LENGTH=64 * 1024,
)


# =========================================================
# DATABASE
# =========================================================

@contextmanager
def db():
    """Open a database connection and close it safely."""

    conn = sqlite3.connect(DB_PATH, timeout=10)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")

    try:
        yield conn
        conn.commit()

    except Exception:
        conn.rollback()
        raise

    finally:
        conn.close()


def init_db():
    """Create database tables if they do not exist."""

    with db() as con:

        con.execute("""
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                email TEXT UNIQUE NOT NULL,
                password_hash TEXT NOT NULL,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP
            )
        """)

        con.execute("""
            CREATE TABLE IF NOT EXISTS translations (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL
                    REFERENCES users(id) ON DELETE CASCADE,
                original TEXT NOT NULL,
                translated TEXT NOT NULL,
                source_lang TEXT NOT NULL,
                target_lang TEXT NOT NULL,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP
            )
        """)

        con.execute("""
            CREATE INDEX IF NOT EXISTS idx_tr_user
            ON translations(user_id, id DESC)
        """)


init_db()


# =========================================================
# AUTHENTICATION HELPERS
# =========================================================

def login_required(fn):
    """Require a logged-in user for protected endpoints."""

    @wraps(fn)
    def wrapper(*args, **kwargs):

        if not session.get("user_id"):
            return jsonify({
                "error": "Please log in first."
            }), 401

        return fn(*args, **kwargs)

    return wrapper


_attempts = {}


def too_many_attempts(email):
    """Limit repeated login attempts."""

    key = (request.remote_addr, email)
    now = time.time()

    recent = [
        t for t in _attempts.get(key, [])
        if now - t < 300
    ]

    _attempts[key] = recent

    return len(recent) >= 8


def record_attempt(email):
    key = (request.remote_addr, email)

    _attempts.setdefault(key, []).append(time.time())


EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def read_credentials():
    data = request.get_json(silent=True) or {}

    email = str(data.get("email", "")).strip().lower()
    password = str(data.get("password", ""))

    return email, password


@app.after_request
def no_cache(resp):
    """Prevent the browser from caching old frontend files."""

    resp.headers["Cache-Control"] = "no-store"

    return resp


# =========================================================
# FRONTEND FILES
# =========================================================

@app.get("/")
def home():
    return send_from_directory(BASE_DIR, "index.html")


@app.get("/<path:path>")
def assets(path):

    if path not in STATIC_FILES:
        return jsonify({
            "error": "Not found."
        }), 404

    return send_from_directory(BASE_DIR, path)


# =========================================================
# REGISTER
# =========================================================

@app.post("/api/register")
def register():

    email, password = read_credentials()

    if len(email) > 254 or not EMAIL_RE.match(email):
        return jsonify({
            "error": "Enter a valid email address."
        }), 400

    if len(password) < 8:
        return jsonify({
            "error": "Password must be at least 8 characters."
        }), 400

    if len(password) > 128:
        return jsonify({
            "error": "Password must be 128 characters or fewer."
        }), 400

    try:

        with db() as con:

            cur = con.execute(
                """
                INSERT INTO users(email, password_hash)
                VALUES(?, ?)
                """,
                (
                    email,
                    generate_password_hash(password)
                )
            )

            user_id = cur.lastrowid

    except sqlite3.IntegrityError:

        return jsonify({
            "error": (
                "An account with this email already exists. "
                "Please log in."
            )
        }), 409

    session.clear()
    session.permanent = True

    session["user_id"] = user_id
    session["email"] = email

    return jsonify({
        "message": "Account created. You are now logged in.",
        "email": email
    }), 201


# =========================================================
# LOGIN
# =========================================================

@app.post("/api/login")
def login():

    email, password = read_credentials()

    if too_many_attempts(email):
        return jsonify({
            "error": (
                "Too many attempts. Please wait a few minutes "
                "and try again."
            )
        }), 429

    with db() as con:

        user = con.execute(
            "SELECT * FROM users WHERE email = ?",
            (email,)
        ).fetchone()

    if not user or not check_password_hash(
        user["password_hash"], password
    ):

        record_attempt(email)

        return jsonify({
            "error": "Incorrect email or password."
        }), 401

    _attempts.pop((request.remote_addr, email), None)

    session.clear()
    session.permanent = True

    session["user_id"] = user["id"]
    session["email"] = user["email"]

    return jsonify({
        "message": "Logged in.",
        "email": user["email"]
    })


# =========================================================
# LOGOUT
# =========================================================

@app.post("/api/logout")
def logout():

    session.clear()

    return jsonify({
        "message": "Logged out."
    })


# =========================================================
# CURRENT USER
# =========================================================

@app.get("/api/me")
def me():

    if not session.get("user_id"):
        return jsonify({
            "logged_in": False
        })

    return jsonify({
        "logged_in": True,
        "email": session.get("email")
    })


# =========================================================
# TRANSLATION HISTORY
# =========================================================

@app.get("/api/history")
@login_required
def history():

    with db() as con:

        rows = con.execute(
            """
            SELECT
                id,
                original,
                translated,
                source_lang AS 'from',
                target_lang AS 'to',
                created_at
            FROM translations
            WHERE user_id = ?
            ORDER BY id DESC
            LIMIT 20
            """,
            (session["user_id"],)
        ).fetchall()

    return jsonify([dict(row) for row in rows])


@app.delete("/api/history")
@login_required
def clear_history():

    with db() as con:

        con.execute(
            "DELETE FROM translations WHERE user_id = ?",
            (session["user_id"],)
        )

    return jsonify({
        "message": "History cleared."
    })


@app.delete("/api/history/<int:item_id>")
@login_required
def delete_history_item(item_id):

    with db() as con:

        cur = con.execute(
            """
            DELETE FROM translations
            WHERE id = ? AND user_id = ?
            """,
            (item_id, session["user_id"])
        )

    if cur.rowcount == 0:
        return jsonify({
            "error": "Item not found."
        }), 404

    return jsonify({
        "message": "Deleted."
    })


# =========================================================
# TRANSLATION HELPERS
# =========================================================

def split_into_chunks(text, max_bytes=CHUNK_BYTES):
    """
    Split text into chunks within the byte limit.
    Preserve line breaks.
    """

    def hard_split(piece):

        out = []
        cur = ""

        for ch in piece:

            if len((cur + ch).encode("utf-8")) > max_bytes:

                if cur:
                    out.append(cur)

                cur = ch

            else:
                cur += ch

        if cur:
            out.append(cur)

        return out

    lines = []

    for line in text.split("\n"):

        if not line.strip():
            lines.append([])
            continue

        sentences = re.split(
            r"(?<=[.!?\u0964\u3002\uff01\uff1f\u061f])\s+",
            line.strip()
        )

        chunks = []
        cur = ""

        for sentence in sentences:

            if len(sentence.encode("utf-8")) > max_bytes:

                if cur:
                    chunks.append(cur)
                    cur = ""

                chunks.extend(hard_split(sentence))
                continue

            candidate = (
                f"{cur} {sentence}".strip()
                if cur else sentence
            )

            if len(candidate.encode("utf-8")) <= max_bytes:

                cur = candidate

            else:

                if cur:
                    chunks.append(cur)

                cur = sentence

        if cur:
            chunks.append(cur)

        lines.append(chunks)

    return lines


class TranslationError(Exception):
    pass


def mymemory_translate(chunk, src, dst):
    """Translate one chunk using the MyMemory API."""

    params = {
        "q": chunk,
        "langpair": f"{LANGS[src]}|{LANGS[dst]}"
    }

    if MYMEMORY_EMAIL:
        params["de"] = MYMEMORY_EMAIL

    url = f"{MYMEMORY_URL}?{urllib.parse.urlencode(params)}"

    try:

        req = urllib.request.Request(
            url,
            headers={
                "User-Agent": "SmartTranslateAI/1.0"
            }
        )

        with urllib.request.urlopen(req, timeout=15) as resp:

            data = json.loads(
                resp.read().decode("utf-8")
            )

    except urllib.error.HTTPError as e:

        raise TranslationError(
            f"Translation service returned HTTP {e.code}."
        )

    except (
        urllib.error.URLError,
        TimeoutError,
        OSError
    ):

        raise TranslationError(
            "Could not reach the translation service. "
            "Check your internet connection."
        )

    except (ValueError, UnicodeDecodeError):

        raise TranslationError(
            "Translation service sent an unreadable response."
        )

    status = str(data.get("responseStatus"))

    result = (
        (data.get("responseData") or {})
        .get("translatedText") or ""
    )

    if status == "429" or "MYMEMORY WARNING" in result.upper():

        raise TranslationError(
            "Daily free translation limit reached. "
            "Try again later or set MYMEMORY_EMAIL."
        )

    if status != "200" or not result:

        raise TranslationError(
            str(
                data.get("responseDetails")
                or "The service could not translate this text."
            )
        )

    return html.unescape(result)


# Tests can replace this function to avoid network requests.
translate_chunk = mymemory_translate


def translate_text(text, src, dst):
    """Translate text while preserving line breaks."""

    lines = split_into_chunks(text)

    flat = [
        chunk
        for line in lines
        for chunk in line
    ]

    if len(flat) > MAX_CHUNKS:
        raise TranslationError(
            "Text is too long to translate in one go. "
            "Please split it."
        )

    with ThreadPoolExecutor(max_workers=4) as pool:

        results = list(
            pool.map(
                lambda chunk: translate_chunk(
                    chunk, src, dst
                ),
                flat
            )
        )

    joiner = "" if dst in NO_SPACE_LANGS else " "

    output = []
    i = 0

    for line in lines:

        n = len(line)

        output.append(
            joiner.join(results[i:i + n])
        )

        i += n

    return "\n".join(output)


# =========================================================
# TRANSLATION API
# =========================================================

@app.post("/api/translate")
def translate_api():

    data = request.get_json(silent=True) or {}

    text = str(
        data.get("text", "")
    ).replace("\r\n", "\n").strip()

    src = str(data.get("from", ""))
    dst = str(data.get("to", ""))

    if not text:
        return jsonify({
            "error": "Enter some text before translating."
        }), 400

    if len(text) > MAX_TEXT_CHARS:
        return jsonify({
            "error": (
                f"Text is longer than {MAX_TEXT_CHARS} characters."
            )
        }), 400

    if src not in LANGS or dst not in LANGS:
        return jsonify({
            "error": "Unsupported language selection."
        }), 400

    if src == dst:
        return jsonify({
            "error": "Choose two different languages."
        }), 400

    try:

        translated = translate_text(text, src, dst)

    except TranslationError as e:

        return jsonify({
            "error": str(e)
        }), 502

    saved = False

    if session.get("user_id"):

        with db() as con:

            con.execute(
                """
                INSERT INTO translations(
                    user_id,
                    original,
                    translated,
                    source_lang,
                    target_lang
                )
                VALUES(?, ?, ?, ?, ?)
                """,
                (
                    session["user_id"],
                    text,
                    translated,
                    src,
                    dst
                )
            )

        saved = True

    return jsonify({
        "translated": translated,
        "saved": saved
    })


# =========================================================
# HEALTH CHECK
# =========================================================

@app.get("/api/health")
def health():

    with db() as con:

        users = con.execute(
            "SELECT COUNT(*) FROM users"
        ).fetchone()[0]

    return jsonify({
        "status": "ok",
        "database": "SQLite",
        "users": users
    })


# =========================================================
# APPLICATION START
# FIX: DISABLE DEBUG RELOADER
# =========================================================

if __name__ == "__main__":

    app.run(
        host="0.0.0.0",
        port=int(os.environ.get("PORT", "8501")),
        debug=False,
        use_reloader=False
    )
