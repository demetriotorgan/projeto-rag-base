import fs from "node:fs";
import path from "node:path";

function cleanPage(rawPageText: string, pageNum: number): string {
  // 0. ESSENCIAL: tira os \n\n do início, senão o ^ nunca funciona
  let text = rawPageText.trim();

  // 1. Página 1 - remove o título inteiro de uma vez só, sem usar ^
  // Padrão real da Página 1: CAPÍTULO 1 ... RETENÇÃO SIGNIFICATIVAS
  if (pageNum === 1) {
    // Remove tudo desde CAPÍTULO 1 até o segundo RETENÇÃO SIGNIFICATIVAS
    text = text.replace(
      /CAPÍTULO 1.*?RETENÇÃO SIGNIFICATIVAS\s*/g,
      ""
    );
    // Remove o resto que sobrou: SIGNIFICADO E APRENDIZAGEM E RETENÇÃO SIGNIFICATIVAS
    text = text.replace(
      /SIGNIFICADO E APRENDIZAGEM E RETENÇÃO SIGNIFICATIVAS\s*/g,
      ""
    );
  }

  // 2. Outras páginas - cabeçalhos normais
  text = text.replace(/CAPÍTULO 1 APRESENTAÇÃO DA TEORIA[^ ]* [^ ]* [^ ]* [^ ]* [^ ]* [^ ]* [^ ]*/g, "");
  text = text.replace(/APRESENTAÇÃO DA TEORIA DA ASSIMILAÇÃO DA APRENDIZAGEM E DA RETENÇÃO SIGNIFICATIVAS\s*\d+/g, "");
  text = text.replace(/^\s*\d+\s+CAPÍTULO 1.*?(?=(Conceitos|Podem|PROCESSO|APRESENTAÇÃO|A |O |Em|Na|Tal|Por|É|Se|Também|Devido|Os|As|Além|Contudo))/g, "");
  text = text.replace(/^\s*\d+\s+CAPÍTULO 1\s*/g, "");
  text = text.replace(/^APRESENTAÇÃO DA TEORIA.*?\s+\d+\s+/g, "");

  // 3. CORRIGE HIFENIZAÇÃO
  text = text.replace(/([A-Za-zÀ-ÿ])-\s+([a-zà-ÿ])/g, "$1$2");

  // 4. Normaliza espaços
  text = text.replace(/ {2,}/g, " ");
  text = text.replace(/\s+([,.!?;:])/g, "$1");
  text = text.replace(/‘\s+/g, "‘");
  text = text.replace(/\s+’/g, "’");
  text = text.replace(/\(\s+/g, "(");
  text = text.replace(/\s+\)/g, ")");

  return text.trim();
}

async function main() {
    const rawPath = path.resolve("data/extracted/capitulo-01-raw.txt");
    const raw = fs.readFileSync(rawPath, "utf-8");

    // Separa por página usando o marcador que a gente criou no extract.ts
    const parts = raw.split(/--- PÁGINA (\d+) ---/);

    const cleanedPages: { page: number; text: string }[] = [];
    let fullCleaned = "";

    // parts[0] é vazio, depois vem [numero, texto, numero, texto...]
    for (let i = 1; i < parts.length; i += 2) {
        const pageNumStr = parts[i];
        const pageTextRaw = parts[i + 1];

        if (!pageNumStr) continue;

        const pageNum = parseInt(pageNumStr, 10);
        const pageText = pageTextRaw ?? "";
        const cleaned = cleanPage(pageText, pageNum);

        cleanedPages.push({ page: pageNum, text: cleaned });
        fullCleaned += `\n\n[PAGE ${pageNum}]\n\n${cleaned}`;
    }

    fs.mkdirSync("data/cleaned", { recursive: true });
    fs.writeFileSync("data/cleaned/capitulo-01-clean.txt", fullCleaned.trim(), "utf-8");
    fs.writeFileSync(
        "data/cleaned/capitulo-01-clean.json",
        JSON.stringify({ totalPages: cleanedPages.length, pages: cleanedPages }, null, 2),
        "utf-8"
    );

    console.log("Páginas limpas:", cleanedPages.length);
    console.log("Caracteres antes:", raw.length);
    console.log("Caracteres depois:", fullCleaned.length);
    console.log("Salvo em data/cleaned/capitulo-01-clean.txt");
    console.log("Salvo em data/cleaned/capitulo-01-clean.json");

    // Teste rápido: mostra se ainda tem hifenização quebrada
    const stillBroken = (fullCleaned.match(/[A-Za-zÀ-ÿ]-\s+[a-zà-ÿ]/g) || []).length;
    console.log("Hifenizações quebradas restantes:", stillBroken);
    if (stillBroken === 0) console.log("✅ Hifenização corrigida!");
}

main();