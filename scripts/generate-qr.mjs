import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import QRCode from 'qrcode';

const chapterNumbers = ['I', 'II', 'III', 'IV', 'V'];

function parseOrigin(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error('Укажите полный адрес сайта, например https://north-pole.example.');
  }

  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password
    || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('Нужен корневой адрес сайта по HTTP или HTTPS без пути, параметров и учётных данных.');
  }

  return url.origin;
}

function printSheet(cards) {
  return `<!doctype html>
<html lang="ru">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Почта Деда Мороза — QR-коды на конвертах</title>
<style>
  @page { size: A4; margin: 12mm; }
  * { box-sizing: border-box; }
  body { max-width: 720px; margin: 0 auto; padding: 20px; color: #173d32; background: #fff; font: 16px Georgia, serif; }
  h1 { margin: 0 0 16px; font-size: 24px; }
  .cards { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 3mm; }
  .card { display: grid; justify-items: center; align-content: start; min-height: 67mm; padding: 4mm; border: 1px dashed #702a37; text-align: center; break-inside: avoid; }
  .card h2 { margin: 0; color: #702a37; font-size: 18px; }
  .card img { display: block; width: 42mm; height: 42mm; }
  .card small { overflow-wrap: anywhere; font: 11px system-ui, sans-serif; }
  @media (max-width: 380px) { .cards { grid-template-columns: 1fr; } }
  @media print { body { max-width: none; padding: 0; } }
</style>
</head>
<body>
<h1>Почта Деда Мороза</h1>
<main class="cards">
${cards.map(({ id, number, url }) => `  <article class="card">
    <h2>Глава ${number}</h2>
    <img src="chapter-${id}.svg" alt="QR-код главы ${number}">
    <small>${url}</small>
  </article>`).join('\n')}
</main>
</body>
</html>
`;
}

async function main() {
  const [address, output = 'qr'] = process.argv.slice(2);
  if (!address || address === '--help' || address === '-h') {
    console.log('npm run qr -- https://адрес-сайта [папка-вывода]');
    if (!address) process.exitCode = 1;
    return;
  }

  const origin = parseOrigin(address);
  const folder = resolve(output);
  const cards = chapterNumbers.map((number, index) => {
    const id = index + 1;
    return { id, number, url: new URL(`/chapter/${id}`, origin).href };
  });

  await mkdir(folder, { recursive: true });
  await Promise.all(cards.flatMap(({ id, url }) => [
    QRCode.toFile(join(folder, `chapter-${id}.svg`), url, {
      errorCorrectionLevel: 'Q', margin: 4,
    }),
    QRCode.toFile(join(folder, `chapter-${id}.png`), url, {
      errorCorrectionLevel: 'Q', margin: 4, width: 600,
    }),
  ]));
  await writeFile(join(folder, 'print.html'), printSheet(cards), 'utf8');
  console.log(`Готовы пять QR-кодов для ${origin}`);
  console.log(`Лист для печати: ${join(folder, 'print.html')}`);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
