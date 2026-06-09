import fs from "node:fs/promises";
import * as pdfjsLib from "pdfjs-dist/legacy/build/pdf.mjs";

const files = process.argv.slice(2);

if (files.length === 0) {
  console.error("Usage: node scripts/extract-pdf-text.mjs <pdf> [pdf...]");
  process.exit(1);
}

for (const file of files) {
  const data = await fs.readFile(file);
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(data),
    useWorkerFetch: false,
    isEvalSupported: false,
    disableFontFace: true
  });
  const pdf = await loadingTask.promise;
  console.log(`\n===== ${file} =====`);
  console.log(`PAGES: ${pdf.numPages}`);

  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    const page = await pdf.getPage(pageNumber);
    const content = await page.getTextContent();
    const text = content.items
      .map((item) => item.str)
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();

    console.log(`\n--- PAGE ${pageNumber} ---`);
    console.log(text || "[PAGE SANS TEXTE EXTRAIT]");
  }
}
