import fs from "node:fs";
import path from "node:path";

type Chunk = {
  id: string;
  chapter: string;
  section: string;
  page_start: number;
  page_end: number;
  text: string;
  char_count: number;
  word_count: number;
};

const HEADINGS = [
  "TIPOS DE APRENDIZAGEM POR RECEPÇÃO SIGNIFICATIVA",
  "Conceitos e Tipos de Aprendizagem Conceptual",
  "Identificação de Conceitos",
  "Aprendizagem Significativa de Proposições",
  "Tipos de Aprendizagem Proposicional",
  "PROCESSO DE APRENDIZAGEM POR MEMORIZAÇÃO VERSUS PROCESSO DE APRENDIZAGEM SIGNIFICATIVA",
  "Aprendizagem por Recepção versus Aprendizagem por Descoberta",
  "Papel da Linguagem na Aprendizagem Significativa",
  "A APRENDIZAGEM SIGNIFICATIVA É ACTIVA",
  "A APRENDIZAGEM SIGNIFICATIVA É SOBRETUDO APRENDIZAGEM POR RECEPÇÃO",
  "INADEQUAÇÕES DO ENSINO EXPOSITIVO",
  "RETENÇÃO SIGNIFICATIVA E ESQUECIMENTO",
  "Processo de Assimilação na Aprendizagem e na Retenção Significativas",
  "Processos de Assimilação na Aprendizagem Significativa",
  "Processo de Assimilação na Retenção e no Esquecimento",
  // NOVOS - Páginas 9 a 17
  "FACTORES DA ESTRUTURA COGNITIVA",
  "VARIÁVEIS DA ESTRUTURA COGNITIVA",
  "FASES DE MATURIDADE COGNITIVA",
  "SUPERIORIDADE DA APRENDIZAGEM E DA RETENÇÃO SIGNIFICATIVAS EM RELAÇÃO ÀS CORRESPONDENTES POR MEMORIZAÇÃO",
  "EFEITOS DA PRÁTICA",
  "RETENÇÃO SIGNIFICATIVA E ESQUECIMENTO", // pode aparecer de novo
];
function main() {
  const cleanPath = path.resolve("data/cleaned/capitulo-01-clean.txt");
  const clean = fs.readFileSync(cleanPath, "utf-8");

  // Junta tudo com marcador de página inline
  const pageParts = clean.split(/\[PAGE (\d+)\]/);
  let textWithPages = "";
  for (let i = 1; i < pageParts.length; i += 2) {
    const pNumStr = pageParts[i];
    if (!pNumStr) continue;
    const pText = pageParts[i + 1] ?? "";
    textWithPages += `\n[[PAGE:${pNumStr}]]\n${pText}`;
  }

  const escaped = HEADINGS.map((h) => h.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const headingRegex = new RegExp(`(${escaped.join("|")})`, "g");
  const parts = textWithPages.split(headingRegex);

  const chunks: Chunk[] = [];

  // Intro antes do primeiro heading
  const introRaw = parts[0] ?? "";
  const introClean = introRaw.replace(/\[\[PAGE:\d+\]\]/g, "").trim();
  if (introClean) {
    chunks.push({
      id: "cap01-chunk-00",
      chapter: "Capítulo 01",
      section: "Introdução - Apresentação da Teoria",
      page_start: 1,
      page_end: 1,
      text: introClean,
      char_count: introClean.length,
      word_count: introClean.split(/\s+/).length,
    });
  }

  for (let i = 1; i < parts.length; i += 2) {
    const heading = parts[i];
    if (!heading) continue;
    const body = parts[i + 1] ?? "";
    const pages = [...body.matchAll(/\[\[PAGE:(\d+)\]\]/g)].map((m) => parseInt(m[1] ?? "1", 10));
    const pageStart = pages[0] ?? 1;
    const pageEnd = pages[pages.length - 1] ?? pageStart;

    const cleanBody = (heading + " " + body).replace(/\[\[PAGE:\d+\]\]/g, "").replace(/\s+/g, " ").trim();

    chunks.push({
      id: `cap01-chunk-${String(chunks.length).padStart(2, "0")}`,
      chapter: "Capítulo 01",
      section: heading,
      page_start: pageStart,
      page_end: pageEnd,
      text: cleanBody,
      char_count: cleanBody.length,
      word_count: cleanBody.split(/\s+/).length,
    });
  }

  fs.mkdirSync("data/chunks", { recursive: true });
  fs.writeFileSync("data/chunks/capitulo-01-chunks.json", JSON.stringify(chunks, null, 2), "utf-8");

  console.log("Total chunks:", chunks.length);
  chunks.forEach((c) => {
    console.log(`- ${c.id} | ${c.section.slice(0, 55)} | pág ${c.page_start}-${c.page_end} | ${c.char_count} chars | ${c.word_count} palavras`);
  });

  const tooBig = chunks.filter((c) => c.char_count > 4500);
  if (tooBig.length > 0) {
    console.log("\n⚠️ Chunks grandes demais (>4500 chars) que vão precisar subdividir:");
    tooBig.forEach((c) => console.log(`  ${c.id} - ${c.char_count} chars`));
  } else {
    console.log("\n✅ Todos os chunks estão em tamanho bom para embedding!");
  }
    // --- Splitter de segurança: se ainda sobrar chunk > 4500, divide por frases ---
  const finalChunks: Chunk[] = [];
  for (const c of chunks) {
    if (c.char_count <= 4500) {
      finalChunks.push(c);
      continue;
    }

    // Divide por sentenças, acumulando até ~3000 chars
    const sentences = c.text.match(/[^.!?]+[.!?]+/g) ?? [c.text];
    let current = "";
    let part = 1;
    for (const s of sentences) {
      if ((current + s).length > 3000 && current.length > 0) {
        finalChunks.push({
          ...c,
          id: `${c.id}-p${part}`,
          section: `${c.section} (parte ${part})`,
          text: current.trim(),
          char_count: current.trim().length,
          word_count: current.trim().split(/\s+/).length,
        });
        current = s;
        part++;
      } else {
        current += s;
      }
    }
    if (current.trim()) {
      finalChunks.push({
        ...c,
        id: `${c.id}-p${part}`,
        section: `${c.section} (parte ${part})`,
        text: current.trim(),
        char_count: current.trim().length,
        word_count: current.trim().split(/\s+/).length,
      });
    }
  }

    // --- 1. Junta rabinho pequeno (<800 chars) ---
  for (let i = finalChunks.length - 1; i > 0; i--) {
    const cur = finalChunks[i]!;
    const prev = finalChunks[i - 1]!;
    const sameSection =
      prev.section.replace(/ \(parte \d+\)$/, "") ===
      cur.section.replace(/ \(parte \d+\)$/, "");
    if (sameSection && cur.char_count < 800) {
      prev.text = (prev.text + " " + cur.text).trim();
      prev.char_count = prev.text.length;
      prev.word_count = prev.text.split(/\s+/).length;
      // NÃO tira o "(parte X)" daqui, ainda existem 2 partes
      finalChunks.splice(i, 1);
    }
  }

  // ---2.Re-numera IDs---
  finalChunks.forEach((c, idx) => {
    c.id = `cap01-chunk-${String(idx).padStart(2, "0")}`;
  });

  //---3.Salva---
  fs.mkdirSync("data/chunks", { recursive: true });
  fs.writeFileSync("data/chunks/capitulo-01-chunks.json", JSON.stringify(finalChunks, null, 2), "utf-8");

  console.log("Total chunks finais:", finalChunks.length);
  finalChunks.forEach((c) => {
    console.log(`- ${c.id} | ${c.section.slice(0, 55)} | pág ${c.page_start}-${c.page_end} | ${c.char_count} chars | ${c.word_count} palavras`);
  });  
}

main();