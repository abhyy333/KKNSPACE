# Aturan Wajib Naskah & Voiceover (TTS) — KKN SPACE Video Toolkit

1. **Gaya Bahasa:** Bahasa Indonesia percakapan yang natural dan luwes (seperti narator manusia bercerita), bukan bahasa artikel atau terjemahan kaku.
2. **Kontrol Jeda & Intonasi:**
   - Koma (`,`) untuk jeda pendek dan variasi nada.
   - Titik (`.`) untuk jeda sedang dan penurunan nada akhir kalimat.
   - Elipsis (`...`) untuk jeda panjang, dramatis, atau kesan berpikir (`~420ms` silence otomatis di `narrate.py`).
   - Baris baru (`\n`) untuk pergantian napas antar pikiran/adegan (`~260ms` breath silence otomatis).
3. **Panjang Kalimat:** Maksimal **12–15 kata** per kalimat agar suara tidak terburu-buru atau kehabisan napas.
4. **Pengaturan Audio:**
   - Pecah audio per segmen/adegan (target **5–10 detik** per klip).
   - Kecepatan bicara di kisaran **0.92x–0.98x** (default `0.95x`).
   - Sisipkan jeda hening (`pauseMs`) **300–600ms** antar segmen.
5. **SSML & Gaya Suara:**
   - Sertakan metadata `styleInstruction` (mis. `"santai, hangat, penuh penekanan di kata kunci"`).
   - Gunakan tag `<break time="500ms"/>` pada momen penting (`narrate.py` mengonversi tag ini menjadi silence FFmpeg presisi pada engine lokal ArboTTS).
   - Pisahkan ejaan layar (`KKN SPACE`, `grup chat`, `kode QR`) dari pelafalan fonetik TTS (`KKN Speis`, `grup cet`, `kode kiu ar`) via `PRONUNCIATION_MAP`.
