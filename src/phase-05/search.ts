import neo4j, { Driver } from 'neo4j-driver';
import { pipeline } from '@xenova/transformers';

// --- Configuração ---
const NEO4J_URI = 'bolt://localhost:7687';
const NEO4J_USER = 'neo4j';
const NEO4J_PASSWORD = 'senha1234';
const VECTOR_INDEX = 'chunk_embedding';
const TOP_K = 5;

// --- Gera embedding da query ---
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

// --- Busca vetorial no Neo4j ---
async function searchSimilarChunks(driver: Driver, queryEmbedding: number[], topK: number) {
    const session = driver.session();

    try {
        const result = await session.run(
            `
      CALL db.index.vector.queryNodes($indexName, $topK, $queryEmbedding)
      YIELD node, score

      // Busca a seção através da relação
  OPTIONAL MATCH (node)-[:BELONGS_TO]->(s:Section)
  
  RETURN node.id AS id,
         node.text AS text,
         s.name AS section,           // ✅ vem do nó Section
         node.page_start AS page_start,
         score
  ORDER BY score DESC
      `,
            {
                indexName: VECTOR_INDEX,
                topK,
                queryEmbedding,
            }
        );

        return result.records.map((record) => ({
            id: record.get('id'),
            section: record.get('section'),
            page_start: record.get('page_start'),
            score: record.get('score'),
            text: record.get('text'),
        }));
    } finally {
        await session.close();
    }
}

// --- Main ---
async function main() {
    const query = 'O que é aprendizagem significativa?';

    console.log(`🔍 Pergunta: "${query}"\n`);

    // 1. Gerar embedding da pergunta
    console.log('🧠 Gerando embedding da pergunta...');
    const queryEmbedding = await embedQuery(query);
    console.log(`✅ Embedding gerado (${queryEmbedding.length} dimensões)\n`);

    // 2. Conectar ao Neo4j
    const driver = neo4j.driver(
        NEO4J_URI,
        neo4j.auth.basic(NEO4J_USER, NEO4J_PASSWORD)
    );

    try {
        await driver.verifyConnectivity();
        console.log('✅ Conectado ao Neo4j\n');

        // 3. Buscar chunks similares
        console.log(`🔎 Buscando os ${TOP_K} chunks mais relevantes...`);
        const results = await searchSimilarChunks(driver, queryEmbedding, TOP_K);

        // 4. Mostrar resultados
        console.log(`\n📚 RESULTADOS (${results.length} encontrados):\n`);

        results.forEach((chunk, index) => {
            console.log(`--- Resultado #${index + 1} (score: ${chunk.score.toFixed(4)}) ---`);
            console.log(`ID: ${chunk.id}`);
            console.log(`Seção: ${chunk.section}`);
            console.log(`Página: ${chunk.page_start}`);
            console.log(`Texto: ${chunk.text.slice(0, 300)}...`);
            console.log('');
        });
    } catch (err) {
        console.error('❌ Erro na busca:', err);
    } finally {
        await driver.close();
        console.log('🔒 Conexão fechada.');
    }
}

main().catch(console.error);
