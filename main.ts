/**
 * MOONGLASS — entrypoint pengemasan dossier
 * =========================================
 *
 * MOONGLASS adalah game curling di atas es kaca bulan: pemain meluncurkan
 * batu melintasi permukaan beku yang licin, membaca pantulan dan gesekan,
 * lalu berusaha berhenti sedekat mungkin dengan target bercahaya.
 *
 * File ini adalah titik masuk build-nya. Tugasnya sederhana dan sengaja
 * membosankan (dalam arti baik): salin aset game dan screenshot ke folder
 * output, lalu minta vendor menyusun dossier.json dari hasil salinan itu.
 * Tidak ada logika permainan di sini — permainan hidup di folder game/.
 *
 * Cara menjalankan secara lokal dari direktori entry ini:
 *
 *   MAKEFUN_OUTPUT_DIR=out node main.ts
 *
 * Tanpa variabel lingkungan tersebut, output ditulis ke /output.
 * Hanya standard library Node 22 yang dipakai; TypeScript di file ini
 * dijalankan langsung oleh Node tanpa langkah transpilasi terpisah.
 */

import { cpSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildDossier, DossierError } from './vendor/makefun-game.ts';
import type { DossierCaps } from './vendor/makefun-game.ts';

// ---------------------------------------------------------------------------
// Lokasi-lokasi penting
// ---------------------------------------------------------------------------

/** Direktori tempat file entrypoint ini berada (akar paket MOONGLASS). */
const packageRoot = dirname(fileURLToPath(import.meta.url));

/** Folder sumber aset permainan yang akan disalin apa adanya. */
const gameSource = join(packageRoot, 'game');

/** Folder sumber screenshot; boleh tidak ada, itu bukan kesalahan. */
const screenshotSource = join(packageRoot, 'screenshots');

/** Folder tujuan: dari lingkungan bila diberikan, selain itu /output. */
const outputRoot = resolve(process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

// ---------------------------------------------------------------------------
// Batas ukuran dossier MOONGLASS
// ---------------------------------------------------------------------------

/**
 * Plafon yang disepakati untuk paket ini. Angka-angkanya disengaja ketat
 * supaya dossier tetap ringan: teks dibatasi, screenshot hanya beberapa
 * lembar, dan folder game tidak boleh membengkak tanpa ketahuan.
 */
const moonglassCaps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

// ---------------------------------------------------------------------------
// Pembantu kecil untuk ringkasan deterministik
// ---------------------------------------------------------------------------

/**
 * Kumpulkan nama relatif semua file di bawah sebuah folder, terurut
 * alfabetis. Urutan yang stabil membuat ringkasan di konsol identik
 * pada setiap run, sehingga mudah dibandingkan antar-build.
 */
function listFilesSorted(root: string, prefix = ''): string[] {
  const names: string[] = [];
  const entries = readdirSync(root, { withFileTypes: true })
    .slice()
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));

  for (const entry of entries) {
    const relative = prefix === '' ? entry.name : `${prefix}/${entry.name}`;
    if (entry.isDirectory()) {
      names.push(...listFilesSorted(join(root, entry.name), relative));
    } else if (entry.isFile()) {
      names.push(relative);
    }
  }
  return names;
}

// ---------------------------------------------------------------------------
// Langkah pengemasan
// ---------------------------------------------------------------------------

function packageMoonglass(): void {
  // Siapkan kerangka folder output terlebih dahulu.
  mkdirSync(outputRoot, { recursive: true });

  // Salin seluruh folder game/ ke <output>/game.
  const gameDestination = join(outputRoot, 'game');
  cpSync(gameSource, gameDestination, { recursive: true });

  // Folder screenshots selalu dibuat, bahkan bila sumbernya tidak ada,
  // supaya bentuk output tidak berubah-ubah antar-run.
  const screenshotDestination = join(outputRoot, 'screenshots');
  mkdirSync(screenshotDestination, { recursive: true });
  const hasScreenshots = existsSync(screenshotSource);
  if (hasScreenshots) {
    cpSync(screenshotSource, screenshotDestination, { recursive: true });
  }

  // Ringkasan deterministik: hitungan dan nama-nama terurut, tanpa
  // cap waktu atau data acak apa pun.
  const copiedGameFiles = listFilesSorted(gameDestination);
  const copiedScreenshots = hasScreenshots
    ? listFilesSorted(screenshotDestination)
    : [];

  console.log(`MOONGLASS: menyalin ${copiedGameFiles.length} file game ke ${gameDestination}`);
  console.log(
    copiedScreenshots.length > 0
      ? `MOONGLASS: screenshot terlampir (${copiedScreenshots.length}): ${copiedScreenshots.join(', ')}`
      : 'MOONGLASS: tidak ada screenshot terlampir',
  );

  // Susun dossier dari folder output yang sudah lengkap, lalu tulis
  // hasilnya sebagai dossier.json di akar output.
  try {
    const dossier = buildDossier(outputRoot, moonglassCaps);
    writeFileSync(join(outputRoot, 'dossier.json'), dossier);
    console.log(`MOONGLASS: dossier.json tertulis di ${join(outputRoot, 'dossier.json')}`);
  } catch (error) {
    if (error instanceof DossierError) {
      console.error(`MOONGLASS: gagal menyusun dossier — ${error.message}`);
      process.exitCode = 1;
      return;
    }
    throw error;
  }
}

packageMoonglass();
