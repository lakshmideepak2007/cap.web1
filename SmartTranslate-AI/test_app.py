"""Automated checks: signup, login, DB storage, history isolation, translation, security.
Run:  py test_app.py        (uses a temporary database; your real one is untouched)"""
import os, sqlite3, tempfile, sys

tmp = tempfile.mkdtemp()
os.environ["DB_PATH"] = os.path.join(tmp, "test.db")
import app as A

# Fake translator so the test needs no internet (live check: check_translation.py)
A.translate_chunk = lambda chunk, s, d: f"[{s}->{d}] {chunk}"

passed = failed = 0
def check(name, cond):
    global passed, failed
    if cond: passed += 1; print(f"  PASS  {name}")
    else:    failed += 1; print(f"  FAIL  {name}")

def raw(sql, args=()):
    c = sqlite3.connect(A.DB_PATH); c.row_factory = sqlite3.Row
    rows = c.execute(sql, args).fetchall(); c.close(); return rows

a, b = A.app.test_client(), A.app.test_client()

print("Signup")
r = a.post("/api/register", json={"email": "bad", "password": "password123"}); check("invalid email rejected (400)", r.status_code == 400)
r = a.post("/api/register", json={"email": "a@x.com", "password": "short"});  check("short password rejected (400)", r.status_code == 400)
r = a.post("/api/register", json={"email": "  A@X.com ", "password": "password123"})
check("valid signup succeeds (201)", r.status_code == 201)
check("signup auto-logs-in", a.get("/api/me").get_json()["logged_in"] is True)
r = a.post("/api/register", json={"email": "a@x.com", "password": "password123"}); check("duplicate email rejected (409)", r.status_code == 409)
rows = raw("SELECT * FROM users")
check("exactly 1 user row stored", len(rows) == 1)
check("email stored lowercase/trimmed", rows[0]["email"] == "a@x.com")
check("password NOT stored in plain text", "password123" not in rows[0]["password_hash"] and len(rows[0]["password_hash"]) > 40)

print("Login / logout")
a.post("/api/logout"); check("logout works", a.get("/api/me").get_json()["logged_in"] is False)
r = a.post("/api/login", json={"email": "a@x.com", "password": "wrongpass1"}); check("wrong password rejected (401)", r.status_code == 401)
r = a.post("/api/login", json={"email": "nobody@x.com", "password": "password123"}); check("unknown email rejected (401)", r.status_code == 401)
r = a.post("/api/login", json={"email": "A@x.com", "password": "password123"}); check("correct login works", r.status_code == 200)
check("session shows email", a.get("/api/me").get_json()["email"] == "a@x.com")

print("Translation + storage")
r = b.post("/api/translate", json={"text": "Hello", "from": "en", "to": "te"})
check("translate works when logged out", r.status_code == 200 and r.get_json()["saved"] is False)
check("logged-out translation NOT stored", len(raw("SELECT * FROM translations")) == 0)
r = a.post("/api/translate", json={"text": "Good morning", "from": "en", "to": "hi"})
check("translate works when logged in + saved flag", r.status_code == 200 and r.get_json()["saved"] is True)
rows = raw("SELECT * FROM translations")
check("row stored in DB with correct fields", len(rows) == 1 and rows[0]["original"] == "Good morning" and rows[0]["source_lang"] == "en" and rows[0]["target_lang"] == "hi" and rows[0]["user_id"] == 1)
check("translated text stored", rows[0]["translated"] == "[en->hi] Good morning")
tel = "నమస్కారం. " * 60   # Telugu = 3 bytes/char: tests byte-based chunking
r = a.post("/api/translate", json={"text": tel, "from": "te", "to": "en"}); check("long Telugu text translates (chunked)", r.status_code == 200)
chunks = [c for line in A.split_into_chunks(tel.strip()) for c in line]
check("every chunk <= 400 bytes (MyMemory limit 500)", all(len(c.encode()) <= 400 for c in chunks) and len(chunks) > 1)
r = a.post("/api/translate", json={"text": "Line1\n\nLine2", "from": "en", "to": "fr"})
check("line breaks preserved", r.get_json()["translated"].count("\n") == 2)
check("same language rejected", a.post("/api/translate", json={"text": "x", "from": "en", "to": "en"}).status_code == 400)
check("bad language code rejected", a.post("/api/translate", json={"text": "x", "from": "en", "to": "zz"}).status_code == 400)
check("empty text rejected", a.post("/api/translate", json={"text": "  ", "from": "en", "to": "fr"}).status_code == 400)
check("text over 5000 chars rejected", a.post("/api/translate", json={"text": "a"*5001, "from": "en", "to": "fr"}).status_code == 400)

print("History")
h = a.get("/api/history").get_json()
check("history returns saved items, newest first", len(h) == 3 and h[0]["original"] == "Line1\n\nLine2")
check("history requires login", b.get("/api/history").status_code == 401)
b.post("/api/register", json={"email": "b@x.com", "password": "password456"})
check("second user starts with empty history (isolation)", b.get("/api/history").get_json() == [])
b.post("/api/translate", json={"text": "Thanks", "from": "en", "to": "es"})
check("user A cannot see user B's items", all(i["original"] != "Thanks" for i in a.get("/api/history").get_json()))
bid = b.get("/api/history").get_json()[0]["id"]
check("user A cannot delete user B's item (404)", a.delete(f"/api/history/{bid}").status_code == 404)
check("user B can delete own item", b.delete(f"/api/history/{bid}").status_code == 200)
a.delete("/api/history"); check("clear history empties only own rows", len(raw("SELECT * FROM translations WHERE user_id=1")) == 0)

print("Security")
for p in ("app.py", "smarttranslate.db", ".secret_key", "test_app.py"):
    check(f"/{p} is NOT downloadable", a.get("/" + p).status_code == 404)
check("index.html served", a.get("/").status_code == 200 and b"SmartTranslate" in a.get("/").data)
check("style.css / script.js served", a.get("/style.css").status_code == 200 and a.get("/script.js").status_code == 200)
for i in range(8): A.app.test_client().post("/api/login", json={"email": "z@x.com", "password": "nope12345"})
check("brute-force limiter kicks in (429)", A.app.test_client().post("/api/login", json={"email": "z@x.com", "password": "nope12345"}).status_code == 429)

print(f"\n{passed} passed, {failed} failed"); sys.exit(1 if failed else 0)
