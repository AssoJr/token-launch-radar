# 🛰️ Neon Radar — Token Launch Radar

Radar token launching untuk protokol DeFi yang **belum punya token**, dibangun dari
snapshot lokal data DefiLlama. Setiap protokol dinilai nilai launching tersiratnya,
skor peluang launching, dan — ini pembedanya — **skor risiko yang transparan**.

![Papan radar](screenshots/1-board.png)

## Pembeda dari radar lain

1. **Skor risiko transparan, bukan angka misterius.** Setiap poin risiko dan
   skor launching dipecah per faktor (likuiditas tipis, TVL kabur, belum diaudit,
   protokol baru, konsentrasi satu chain, risiko kategori) lengkap dengan alasan
   berbahasa sederhana di halaman detail tiap protokol.
2. **Mode "aman buat pemula"** (menyala secara bawaan): menyembunyikan semua
   protokol yang tidak lolos saringan aman — risiko rendah, TVL ≥ $5 juta, dan
   sudah diaudit. Jumlah yang disembunyikan ditampilkan terang-terangan.
3. **Peringatan rug-pull berbahasa sederhana** di protokol berisiko tinggi:
   likuiditas tipis, holder terkonsentrasi, dan mint authority aktif dijelaskan
   apa adanya, termasuk cek wajib saat token launching (holder terbesar >20% =
   bahaya, mint authority belum dicabut = tim bisa cetak token tanpa batas,
   likuiditas tidak dikunci = bisa ditarik kapan saja).

## Cara kerja

- `data/snapshot.json` — snapshot lokal dari API publik DefiLlama
  (`https://api.llama.fi/protocols`, tanpa kunci API), dipangkas ke protokol
  tanpa token (TVL > $250rb) dan protokol pembanding yang sudah punya token.
- `main.ts` (Node ≥ 22.18) menyaring watchlist: tanpa token, bukan produk
  wrapped/staked dari aset yang sudah diperdagangkan, bukan produk induk yang
  sudah punya token, bukan canonical bridge. Nilai tersirat = TVL × median
  rasio mcap/TVL protokol se-kategori yang sudah punya token (dibatasi 20×).
- Keluarannya: `board.json` (seluruh watchlist, tiap baris ada nilai tersirat,
  rincian faktor skor, dan rencana farming), `dossier.json`, dan
  `dashboard/data.js`.
- `dashboard/` — halaman statis yang jalan **tanpa jaringan sama sekali**
  (bisa dibuka dari `file://`): papan radar, pencarian, filter kategori/chain/
  risiko, mode aman pemula, urutan, dan halaman detail tiap protokol berisi
  grafik momentum TVL, rincian faktor, peringatan rug-pull, dan langkah farming.

## Menjalankan

```bash
node main.ts     # bangun ulang board.json + dashboard/data.js dari snapshot
npm start        # sajikan dashboard di http://localhost:4173
npm run check    # cek sintaks
```

Atau buka `dashboard/index.html` langsung di browser — tidak perlu server.

## Screenshot

| Papan radar (mode aman) | Detail protokol | Tampilan terfilter |
|---|---|---|
| ![Board](screenshots/1-board.png) | ![Detail](screenshots/2-detail.png) | ![Filtered](screenshots/3-filtered.png) |

## Catatan jujur

Nilai tersirat adalah perkiraan kasar dari kelipatan kategori, bukan janji cuan.
Faktor risiko adalah proksi dari data publik; konsentrasi holder dan mint
authority baru bisa dicek setelah tokennya ada — dashboard memberi tahu persis
apa yang harus dicek saat itu. Token yang belum launching belum bisa dibeli;
yang bisa dilakukan sekarang adalah farming airdrop-nya dengan dompet khusus
dan nominal kecil.

Lisensi: MIT.

[![make.fun](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/AssoJr/token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard)
[![reward](https://make.fun/badge/token-radar-01/AssoJr/token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01)
