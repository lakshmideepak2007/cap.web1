"""Show what is actually stored in smarttranslate.db.   Run:  py check_db.py"""
import os, sqlite3
path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "smarttranslate.db")
if not os.path.exists(path):
    raise SystemExit("smarttranslate.db not found - start the app once with: py app.py")
c = sqlite3.connect(path); c.row_factory = sqlite3.Row
print(f"Database: {path}\n")
users = c.execute("SELECT id, email, substr(password_hash,1,25) AS hash, created_at FROM users").fetchall()
print(f"USERS ({len(users)})")
for u in users: print(f"  #{u['id']}  {u['email']:30}  hash={u['hash']}...  created={u['created_at']}")
rows = c.execute("""SELECT t.id, u.email, t.source_lang, t.target_lang, t.original, t.translated, t.created_at
                    FROM translations t JOIN users u ON u.id=t.user_id ORDER BY t.id DESC LIMIT 50""").fetchall()
total = c.execute("SELECT COUNT(*) FROM translations").fetchone()[0]
print(f"\nTRANSLATIONS ({total} total, showing latest {len(rows)})")
for r in rows:
    print(f"  #{r['id']}  {r['email']}  {r['source_lang']}->{r['target_lang']}  {r['created_at']}")
    print(f"        original  : {r['original'][:70]}\n        translated: {r['translated'][:70]}")
