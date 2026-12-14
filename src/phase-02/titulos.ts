import fs from 'fs';

const chunks = JSON.parse(fs.readFileSync('data/chunks/chunks.json', 'utf-8'));

console.log('=== LISTA DE SEÇÕES ===\n');
chunks.forEach((c: any, i: number) => {
  console.log(`${i + 1}. "${c.section}"`);
});

// Estatísticas
const capsCount = chunks.filter((c: any) => c.section === c.section.toUpperCase()).length;
const titleCaseCount = chunks.length - capsCount;

console.log(`\n=== ESTATÍSTICAS ===`);
console.log(`Total de seções: ${chunks.length}`);
console.log(`Em CAPS LOCK: ${capsCount}`);
console.log(`Em Title Case/misto: ${titleCaseCount}`);
