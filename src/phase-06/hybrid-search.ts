// src/phase-06/hybrid-search.ts
// Fase 06 — Passo 3: Busca híbrida (vetorial + fulltext)

import { pipeline } from '@xenova/transformers';
import neo4j from 'neo4j-driver';

// ============================================================
// CONFIGURAÇÕES
// ============================================================
const NEO4J_URI = 'bolt://localhost:7687';
const NEO4J_USER = 'neo4j';
const NEO4J_PASSWORD = 'senha1234';

const INDEX_VECTOR = 'chunk_embedding';   // índice da Fase 05
const INDEX_FULLTEXT = 'chunkText';       // índice da Fase 06

const TOP_K = 5;          // quantos pegar de cada busca
const FINAL_K = 5;        // quantos retornar no final
const RRF_K = 60;         // constante do RRF (padrão da literatura)

// Pesos padrão (usados quando ambas as buscas retornam resultados)
const DEFAULT_SEMANTIC_WEIGHT = 0.7;
const DEFAULT_KEYWORD_WEIGHT = 0.3;

/**
 * Calcula os pesos dinamicamente com base nos resultados.
 * 
 * Se uma das buscas retorna vazio, a outra recebe 100% do peso.
 * Caso contrário, usa os pesos padrão (70/30).
 */
function calculateWeights(
  semanticResults: ChunkResult[],
  keywordResults: ChunkResult[]
): { semantic: number; keyword: number } {
  if (keywordResults.length === 0 && semanticResults.length > 0) {
    console.log('⚠️  Fulltext vazio. Usando 100% vetorial.');
    return { semantic: 1.0, keyword: 0.0 };
  }
  
  if (semanticResults.length === 0 && keywordResults.length > 0) {
    console.log('⚠️  Vetorial vazio. Usando 100% fulltext.');
    return { semantic: 0.0, keyword: 1.0 };
  }
  
  if (semanticResults.length === 0 && keywordResults.length === 0) {
    console.log('⚠️  Ambas as buscas vazias.');
    return { semantic: 0.5, keyword: 0.5 }; // Arbitrário
  }
  
  console.log('✅ Ambas as buscas retornaram resultados. Usando 70/30.');
  return { semantic: DEFAULT_SEMANTIC_WEIGHT, keyword: DEFAULT_KEYWORD_WEIGHT };
}


// Pergunta de teste
const QUESTION = 'subsunçores';

// ============================================================
// TIPOS
// ============================================================
interface ChunkResult {
    id: string;
    text: string;
    section: string | null;
    pageStart: number;
    semanticScore?: number | undefined;
    keywordScore?: number | undefined;
    finalScore: number;
}

// ============================================================
// FUNÇÕES AUXILIARES
// ============================================================

/**
 * Gera o embedding de uma pergunta usando o modelo local.
 */
async function generateEmbedding(text: string): Promise<number[]> {
    const extractor = await pipeline(
        'feature-extraction',
        'Xenova/all-MiniLM-L6-v2'
    );
    const output = await extractor(text, {
        pooling: 'mean',
        normalize: true,
    });
    return Array.from(output.data);
}

/**
 * Normaliza um score para o intervalo [0, 1] usando min-max.
 * Necessário porque cosseno (0-1) e BM25 (0-∞) têm escalas diferentes.
 */
function normalizeScores(scores: number[]): number[] {
    const min = Math.min(...scores);
    const max = Math.max(...scores);
    if (max === min) return scores.map(() => 0.5);
    return scores.map((s) => (s - min) / (max - min));
}

/**
 * Estratégica 1: Ponderação linear com normalização.
 *
 * Mistura os scores normalizados das duas buscas,
 * aplicando pesos fixos (SEMANTIC_WEIGHT e KEYWORD_WEIGHT).
 */
function mergeLinear(
  semanticResults: ChunkResult[],
  keywordResults: ChunkResult[]
): ChunkResult[] {
  // ✅ Calcular pesos dinamicamente
  const weights = calculateWeights(semanticResults, keywordResults);
  
  const allIds = new Set([
    ...semanticResults.map((r) => r.id),
    ...keywordResults.map((r) => r.id),
  ]);

  const semanticScores = normalizeScores(
    semanticResults.map((r) => r.semanticScore ?? 0)
  );
  const keywordScores = normalizeScores(
    keywordResults.map((r) => r.keywordScore ?? 0)
  );

  const semanticMap = new Map(
    semanticResults.map((r, i) => [r.id, semanticScores[i]])
  );
  const keywordMap = new Map(
    keywordResults.map((r, i) => [r.id, keywordScores[i]])
  );

  const merged: ChunkResult[] = [];
  for (const id of allIds) {
    const sScore = semanticMap.get(id) ?? 0;
    const kScore = keywordMap.get(id) ?? 0;

    const base =
      semanticResults.find((r) => r.id === id) ??
      keywordResults.find((r) => r.id === id);

    if (!base) continue;

    merged.push({
      ...base,
      finalScore: sScore * weights.semantic + kScore * weights.keyword,
      ...(sScore > 0 && { semanticScore: sScore }),
      ...(kScore > 0 && { keywordScore: kScore }),
    });
  }

  return merged.sort((a, b) => b.finalScore - a.finalScore);
}


/**
 * Estratégica 2: Reciprocal Rank Fusion (RRF).
 *
 * Mistura as POSIÇÕES no ranking, não os scores.
 * Fórmula: score(d) = Σ 1/(k + rank(d))
 */
function mergeRRF(
    semanticResults: ChunkResult[],
    keywordResults: ChunkResult[]
): ChunkResult[] {
    const allIds = new Set([
        ...semanticResults.map((r) => r.id),
        ...keywordResults.map((r) => r.id),
    ]);

    // rank começa em 1 (primeiro lugar = 1)
    const semanticRank = new Map(
        semanticResults.map((r, i) => [r.id, i + 1])
    );
    const keywordRank = new Map(
        keywordResults.map((r, i) => [r.id, i + 1])
    );

    const merged: ChunkResult[] = [];
    for (const id of allIds) {
        const sRank = semanticRank.get(id);
        const kRank = keywordRank.get(id);

        const sScore = sRank ? 1 / (RRF_K + sRank) : 0;
        const kScore = kRank ? 1 / (RRF_K + kRank) : 0;

        const base =
            semanticResults.find((r) => r.id === id) ??
            keywordResults.find((r) => r.id === id);

        if (!base) continue;

        merged.push({
            ...base,
            finalScore: sScore + kScore,
            ...(sRank !== undefined && { semanticScore: sRank }),
            ...(kRank !== undefined && { keywordScore: kRank }),
        });
    }

    return merged.sort((a, b) => b.finalScore - a.finalScore);
}

// ============================================================
// BUSCA HÍBRIDA
// ============================================================
async function hybridSearch(query: string) {
    const driver = neo4j.driver(
        NEO4J_URI,
        neo4j.auth.basic(NEO4J_USER, NEO4J_PASSWORD)
    );

    // ✅ Criar duas sessões independentes
    const sessionVector = driver.session();
    const sessionFulltext = driver.session();

    try {
        console.log(`🔍 Pergunta: "${query}"`);
        console.log(`📇 Índices: ${INDEX_VECTOR} + ${INDEX_FULLTEXT}\n`);

        // 1. Gerar embedding da pergunta
        console.log('⏳ Gerando embedding da pergunta...');
        const queryEmbedding = await generateEmbedding(query);

        // 2. Executar as duas buscas em paralelo, cada uma na sua sessão
        console.log('⏳ Executando buscas vetorial e fulltext...\n');
        const [semanticRes, keywordRes] = await Promise.all([
            // Busca vetorial
            sessionVector.run(
                `
        CALL db.index.vector.queryNodes($indexName, $topK, $embedding)
        YIELD node, score
        OPTIONAL MATCH (node)-[:BELONGS_TO]->(s:Section)
        RETURN node.id AS id,
               node.text AS text,
               s.name AS section,
               node.page_start AS pageStart,
               score
        ORDER BY score DESC
        LIMIT $topK
        `,
                {
                    indexName: INDEX_VECTOR,
                    topK: neo4j.int(TOP_K),
                    embedding: queryEmbedding,
                }
            ),
            // Busca fulltext
            sessionFulltext.run(
                `
        CALL db.index.fulltext.queryNodes($indexName, $query)
        YIELD node, score
        OPTIONAL MATCH (node)-[:BELONGS_TO]->(s:Section)
        RETURN node.id AS id,
               node.text AS text,
               s.name AS section,
               node.page_start AS pageStart,
               score
        ORDER BY score DESC
        `,
                {
                    indexName: INDEX_FULLTEXT,
                    query,
                    topK: neo4j.int(TOP_K),
                }
            ),
        ]);

        // 3. Converter registros para objetos
        const toChunkResult = (
            records: neo4j.Record[],
            scoreKey: 'semanticScore' | 'keywordScore'
        ): ChunkResult[] =>
            records.map((r) => ({
                id: r.get('id'),
                text: r.get('text'),
                section: r.get('section'),
                pageStart: r.get('pageStart'),
                [scoreKey]: r.get('score'),
                finalScore: 0, // será calculado na mesclagem
            }));

        const semanticChunks = toChunkResult(semanticRes.records, 'semanticScore');
        const keywordChunks = toChunkResult(keywordRes.records, 'keywordScore');

        // 4. Mostrar resultados individuais (para comparação)
        console.log('📊 Resultados individuais:');
        console.log(`   Vetorial: ${semanticChunks.map((c) => c.id).join(', ')}`);
        console.log(`   Fulltext: ${keywordChunks.map((c) => c.id).join(', ')}\n`);

        // 5. Mesclar com as duas estratégias
        const linearMerged = mergeLinear(semanticChunks, keywordChunks).slice(
            0,
            FINAL_K
        );
        const rrfMerged = mergeRRF(semanticChunks, keywordChunks).slice(0, FINAL_K);

        // 6. Exibir resultados
        console.log('═══════════════════════════════════════════════');
        console.log('📈 ESTRATÉGIA 1: Ponderação Linear (70/30)');
        console.log('═══════════════════════════════════════════════');
        printResults(linearMerged);

        console.log('\n═══════════════════════════════════════════════');
        console.log(`📈 ESTRATÉGIA 2: RRF (k=${RRF_K})`);
        console.log('═══════════════════════════════════════════════');
        printResults(rrfMerged);
    } catch (error) {
        console.error('❌ Erro na busca híbrida:', error);
    } finally {
        await sessionVector.close();
        await sessionFulltext.close();
        await driver.close();
    }
}

/**
 * Exibe os resultados formatados.
 */
function printResults(results: ChunkResult[]) {
    results.forEach((r, i) => {
        const textPreview =
            r.text.substring(0, 120).replace(/\n/g, ' ') + '...';

        console.log(`\n--- Resultado #${i + 1} (score final: ${r.finalScore.toFixed(4)}) ---`);
        console.log(`ID: ${r.id}`);
        console.log(`Seção: ${r.section ?? 'N/A'}`);
        console.log(`Página: ${r.pageStart}`);
        console.log(`Score vetorial (rank): ${r.semanticScore ?? '-'}`);
        console.log(`Score fulltext (rank): ${r.keywordScore ?? '-'}`);
        console.log(`Texto: ${textPreview}`);
    });
}

// Executar
hybridSearch(QUESTION);
