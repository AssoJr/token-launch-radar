# Langkah submit bounty "Build the best token launch radar"

Bounty: https://make.fun/bounty/token-radar-01
Pool $1.325 (juara 1 $1.000, 2–5 masing-masing $50, 6–10 masing-masing $25),
**tanpa biaya masuk**, tutup **Senin 14 Des 2026 18.00 WITA**
(10.00 UTC). Maks 5 submit/hari, 10 total; submit terakhir sebelum tenggat
yang dihitung.

## Syarat resmi (dari halaman bounty)

- Repo GitHub **publik** (dibuat setelah kompetisi dibuka, 14 Nov 2026),
  lisensi OSI (repo ini MIT), program di `main.ts` di root — ✅ sudah.
- `vendor/makefun-board.ts` dari kit resmi + `dashboard/` statis tanpa jaringan
  — dashboard ✅; **file vendor dari kit BELUM ada** (lihat langkah 2).
- `board.json` minimal 100 baris, seluruh watchlist, tiap baris ada nilai
  tersirat + rencana farming — ✅ 703 baris.
- 3 screenshot di `screenshots/`: papan, detail, terfilter — ✅ sudah.
- `dossier.json` dari `vendor/makefun-board.ts` + transkrip sesi agent yang
  membangun entri — dossier lokal ✅ (sementara); **transkrip wajib** lewat kit.

## Yang harus Andi lakukan sendiri

1. **Buat repo GitHub publik baru** (mis. `neon-radar-token-launch-radar`),
   lalu push isi folder ini:
   ```bash
   cd token-radar-makefun
   git init && git add -A && git commit -m "Neon Radar: token launch radar"
   git branch -M main
   git remote add origin https://github.com/<username>/<repo>.git
   git push -u origin main
   ```
2. **Ambil kit resmi make.fun** untuk bounty ini dan ikuti petunjuknya:
   kit menyediakan `vendor/makefun-board.ts`, CLI untuk bundle transkrip
   (`node cli/makefun.mjs bundle`), dan submit. Salin file vendor ke repo,
   jalankan ulang bila kit meminta `dossier.json` dibuat dari file itu,
   lalu commit + push lagi. Catat **commit SHA 40 karakter** terakhir.
3. **Submit di make.fun** dari akunmu (AssoJr): isi URL repo publik + commit
   SHA + bundle transkrip sesi yang membangun entri ini (semua sesi, termasuk
   subagent). Jangan edit transkrip dengan tangan; redaksi data pribadi
   lewat flag kit saja.
4. **Wallet Solana**: pastikan akun make.fun terhubung ke wallet Solana
   milikmu (buat di Phantom/Solflare bila belum punya, simpan seed phrase
   offline, jangan pernah kirim ke siapa pun). Hadiah dibayar USDC di Solana
   ke wallet itu.
5. Kalau menang: **claim USDC** dari escrow bounty ke wallet-mu setelah hasil
   diumumkan. Tidak ada biaya masuk untuk bounty ini — kalau ada yang minta
   bayar untuk "membuka" hadiah, itu penipuan.

## Verifikasi lokal yang sudah dilakukan

- `node main.ts` → `board.json` 703 baris, 35 aman buat pemula, 340 risiko tinggi.
- `node --check dashboard/app.js` dan `node --check server.mjs` lolos.
- Server lokal (`npm start`, port 4173): `/`, `/app.js`, `/data.js` semua 200.
- 3 screenshot PNG diambil headless dari dashboard yang berjalan dan dicek visual.
