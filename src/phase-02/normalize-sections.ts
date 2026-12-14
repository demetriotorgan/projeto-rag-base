import fs from 'fs';
import path from 'path';

// Palavras que devem permanecer em lowercase (artigos, preposições, conjunções)
const LOWERCASE_WORDS = new Set([
  'a', 'o', 'as', 'os',           // artigos
  'de', 'da', 'do', 'das', 'dos', // preposição "de"
  'em', 'na', 'no', 'nas', 'nos', // preposição "em"
  'por', 'para',                   // preposições
  'com', 'sem',                    // preposições
  'sob', 'sobre', 'entre',        // preposições
  'até', 'após',                   // preposições
  'e', 'ou',                       // conjunções
  'à', 'às',                       // preposição "a" com crase
]);

function toTitleCase(text: string): string {
  return text
    .toLowerCase()
    .split(' ')
    .map((word, index) => {
      // Primeira palavra sempre capitalizada
      if (index === 0) {
        return word.charAt(0).toUpperCase() + word.slice(1);
      }
      // Palavras da lista de exceções permanecem em lowercase
      if (LOWERCASE_WORDS.has(word)) {
        return word;
      }
      // Demais palavras são capitalizadas
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(' ');
}

type Chunk = {
  id: string;
  chapter: string;
  section: string;
  page_start: number;
  page_end: number;
  char_count: number;
  word_count: number;
  text: string;
};

function main() {
  const inputPath = path.resolve('data/chunks/chunks.json');
  const outputPath = path.resolve('data/chunks/chunks.json'); // sobrescreve o mesmo arquivo

  console.log('📖 Lendo chunks.json...');
  const chunks: Chunk[] = JSON.parse(fs.readFileSync(inputPath, 'utf-8'));

  console.log(`\n=== ANTES DA NORMALIZAÇÃO ===`);
  chunks.forEach((c, i) => console.log(`${i + 1}. "${c.section}"`));

  // Aplica a normalização
  const normalized = chunks.map((c) => ({
    ...c,
    section: toTitleCase(c.section),
  }));

  console.log(`\n=== DEPOIS DA NORMALIZAÇÃO ===`);
  normalized.forEach((c, i) => console.log(`${i + 1}. "${c.section}"`));

  // Salva (sobrescreve o arquivo original)
  fs.writeFileSync(outputPath, JSON.stringify(normalized, null, 2), 'utf-8');
  console.log(`\n✅ Arquivo salvo em: ${outputPath}`);
}

main();
