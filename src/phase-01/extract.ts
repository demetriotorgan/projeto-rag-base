import fs from "node:fs";
import path from "node:path";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";

async function main() {
  const pdfPath = path.resolve("data/raw/capitulo-01.pdf");
  const buffer = fs.readFileSync(pdfPath);

   const doc = await pdfjs.getDocument({
    data: new Uint8Array(buffer),
    // Silencia o warning de fonte - não precisamos renderizar, só extrair texto
    standardFontDataUrl: "https://unpkg.com/pdfjs-dist@4.2.67/standard_fonts/",
    verbosity: 0,
  }).promise;

  console.log("Páginas:", doc.numPages);

  let fullText = "";
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    const pageText = content.items.map((item: any) => item.str).join(" ");
    fullText += `\n\n--- PÁGINA ${i} ---\n\n` + pageText;
  }

  fs.mkdirSync("data/extracted", { recursive: true });
  fs.writeFileSync("data/extracted/capitulo-01-raw.txt", fullText, "utf-8");

  console.log("Total caracteres:", fullText.length);
  console.log("Salvo em data/extracted/capitulo-01-raw.txt");
}

main();