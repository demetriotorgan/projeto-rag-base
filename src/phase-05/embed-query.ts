import { pipeline } from '@xenova/transformers';

async function embedQuery(text: string): Promise<number[]> {
  const extractor = await pipeline(
    'feature-extraction',
    'Xenova/all-MiniLM-L6-v2'
  );

  const output = await extractor(text, {
    pooling: 'mean',
    normalize: true,
  });

  return Array.from(output.data as Float32Array);
}

// Exemplo de uso
async function main() {
  const query = 'O que é aprendizagem significativa?';
  const embedding = await embedQuery(query);

  console.log(`Query: "${query}"`);
  console.log(`Dimensão do embedding: ${embedding.length}`);
  console.log(`Primeiros 5 valores: ${embedding.slice(0, 5)}`);
}

main().catch(console.error);
