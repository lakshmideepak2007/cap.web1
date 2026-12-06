"""Live test of the real MyMemory service (needs internet).   Run:  py check_translation.py"""
import app
tests = [("Good morning, how are you?", "en", "te"), ("Hello my friend", "en", "hi"),
         ("Where is the railway station?", "en", "fr"), ("Thank you very much", "en", "zh")]
ok = True
for text, s, d in tests:
    try:
        print(f"OK    {s}->{d}: {text!r}  =>  {app.translate_text(text, s, d)!r}")
    except Exception as e:
        ok = False; print(f"FAIL  {s}->{d}: {e}")
print("\nTranslation service is working." if ok else "\nSome translations failed (see messages above).")
