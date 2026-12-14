import fs from "node:fs";
import path from "node:path";

function main() {
  const cleanPath = path.resolve("data/cleaned/capitulo-01-clean.txt");
  const clean = fs.readFileSync(cleanPath, "utf-8");

  // Pega só da página 9 em diante
  const parts = clean.split(/\[PAGE (\d+)\]/);
  let text9to17 = "";
  for (let i = 1; i < parts.length; i += 2) {
    const pNum = parseInt(parts[i] ?? "0", 10);
    if (pNum >= 9) {
      text9to17 += `\n[PAGE ${pNum}] ${parts[i + 1] ?? ""}`;
    }
  }

  console.log("=== TÍTULOS EM CAPS LOCK (prováveis headings) ===");
  // Procura sequências de 3+ palavras em CAPS
  const capsRegex = /[A-ZÀ-Ú]{3,}(?:\s+[A-ZÀ-Ú]{2,}){2,}/g;
  const found = new Set<string>();
  for (const m of text9to17.matchAll(capsRegex)) {
    const t = m[0].trim().replace(/\s+/g, " ");
    // Ignora frases muito longas que são só texto normal em caps
    if (t.length < 120 && t.length > 15) found.add(t);
  }
  [...found].forEach((h) => console.log(`- "${h}"`));

  console.log("\n=== PRIMEIRAS 200 CHARS DE CADA PÁGINA 9-17 (pra ver o título) ===");
  const pageParts = text9to17.split(/\[PAGE (\d+)\]/);
  for (let i = 1; i < pageParts.length; i += 2) {
    const pNum = pageParts[i];
    const pText = (pageParts[i + 1] ?? "").trim().slice(0, 250);
    console.log(`\n--- PAGE ${pNum} ---`);
    console.log(pText);
  }
}

main();