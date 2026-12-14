// src/phase-06/fulltext-search.ts
// Fase 06 — Passo 2: Busca fulltext isolada

import neo4j from 'neo4j-driver';

// Configurações
const NEO4J_URI = 'bolt://localhost:7687';
const NEO4J_USER = 'neo4j';
const NEO4J_PASSWORD = 'senha1234';
const INDEX_NAME = 'chunkText';
const TOP_K = 5;


// Pergunta de teste
const QUESTION = 'aprendizagem significativa';

async function fulltextSearch(query: string) {
  const driver = neo4j.driver(
    NEO4J_URI,
    neo4j.auth.basic(NEO4J_USER, NEO4J_PASSWORD)
  );

  const session = driver.session();

  try {
    console.log(`🔍 Pergunta: "${query}"`);
    console.log(`📇 Índice: ${INDEX_NAME} (fulltext)\n`);

    // Executa a busca fulltext
    const result = await session.run(
      `
      CALL db.index.fulltext.queryNodes($indexName, $query)
      YIELD node, score
      OPTIONAL MATCH (node)-[:BELONGS_TO]->(s:Section)
      RETURN node.id AS id,
             node.text AS text,
             s.name AS section,
             node.page_start AS page_start,
             score
      ORDER BY score DESC
      LIMIT $topK
      `,
      { indexName: INDEX_NAME, query, topK: neo4j.int(TOP_K) }
    );

    if (result.records.length === 0) {
      console.log('⚠️ Nenhum resultado encontrado.');
      return;
    }

    // Exibe os resultados
    result.records.forEach((record, index) => {
      const id = record.get('id');
      const text = record.get('text');
      const section = record.get('section');
      const page = record.get('page_start');
      const score = record.get('score');

      // Trunca o texto para melhor visualização
      const textPreview = text.substring(0, 150).replace(/\n/g, ' ') + '...';

      console.log(`--- Resultado #${index + 1} (score: ${score.toFixed(4)}) ---`);
      console.log(`ID: ${id}`);
      console.log(`Seção: ${section ?? 'N/A'}`);
      console.log(`Página: ${page}`);
      console.log(`Texto: ${textPreview}\n`);
    });

  } catch (error) {
    console.error('❌ Erro na busca:', error);
  } finally {
    await session.close();
    await driver.close();
  }
}

// Executar
fulltextSearch(QUESTION);
