// src/phase-06/hybridRetriever.ts
// Módulo reutilizável de busca híbrida (vetorial + fulltext).
//
// Uso:
//   import { hybridRetrieve, closeRetriever } from './hybridRetriever';
//
//   const results = await hybridRetrieve('aprendizagem significativa');
//   const resultsRRF = await hybridRetrieve('aprendizagem significativa', { strategy: 'rrf' });
// # Sem debug (output limpo)
// npx tsx src/phase-07/generate-answer-demo.ts "O que é aprendizagem significativa?"

// # Com debug (quando precisar)

import { pipeline } from '@xenova/transformers';
import neo4j from 'neo4j-driver';

// ============================================================
// CONFIGURAÇÃO (valores padrão; override via variáveis de ambiente)
// ============================================================
const NEO4J_URI = process.env.NEO4J_URI;
const NEO4J_USER = process.env.NEO4J_USER;
const NEO4J_PASSWORD = process.env.NEO4J_PASSWORD;

const INDEX_VECTOR = process.env.INDEX_VECTOR ?? 'chunk_embedding';
const INDEX_FULLTEXT = process.env.INDEX_FULLTEXT ?? 'chunkText';

// Apenas a senha é obrigatória (não deve ter fallback!)
if (!NEO4J_URI || !NEO4J_USER || !NEO4J_PASSWORD) {
  throw new Error(
    '❌ Variáveis Neo4j ausentes no .env: NEO4J_URI, NEO4J_USER, NEO4J_PASSWORD'
  );
}

const EMBEDDING_MODEL = 'Xenova/all-MiniLM-L6-v2';

const DEFAULT_TOP_K = 5;
const DEFAULT_FINAL_K = 5;
const DEFAULT_RRF_K = 60;
const DEFAULT_SEMANTIC_WEIGHT = 0.7;
const DEFAULT_KEYWORD_WEIGHT = 0.3;

// ============================================================
// TIPOS
// ============================================================
export interface ChunkResult {
    id: string;
    text: string;
    section: string | null;
    pageStart: number;
    semanticScore?: number;
    keywordScore?: number;
    finalScore: number;
}

export type MergeStrategy = 'linear' | 'rrf';

export interface HybridRetrieverOptions {
    /** Quantos resultados pegar de cada busca individual. */
    topK?: number;
    /** Quantos resultados retornar após a mesclagem. */
    finalK?: number;
    /** Constante k do RRF (padrão da literatura: 60). */
    rrfK?: number;
    /** Peso da busca vetorial na estratégia linear. */
    semanticWeight?: number;
    /** Peso da busca fulltext na estratégia linear. */
    keywordWeight?: number;
    /** Estratégia de mesclagem. Padrão: 'linear'. */
    strategy?: MergeStrategy;
}

// ============================================================
// SINGLETONS (evitam reconectar e recarregar o modelo a cada query)
// ============================================================
let driver: neo4j.Driver | null = null;
let extractor: any = null;

function getDriver(): neo4j.Driver {
    if (!driver) {
        driver = neo4j.driver(
            NEO4J_URI!,
            neo4j.auth.basic(NEO4J_USER!, NEO4J_PASSWORD!)
        );
    }
    return driver;
}

async function getExtractor(): Promise<any> {
    if (!extractor) {
        extractor = await pipeline('feature-extraction', EMBEDDING_MODEL);
    }
    return extractor;
}

// ============================================================
// QUERIES
// ============================================================
const VECTOR_QUERY = `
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
`;

const FULLTEXT_QUERY = `
  CALL db.index.fulltext.queryNodes($indexName, $query)
  YIELD node, score
  OPTIONAL MATCH (node)-[:BELONGS_TO]->(s:Section)
  RETURN node.id AS id,
         node.text AS text,
         s.name AS section,
         node.page_start AS pageStart,
         score
  ORDER BY score DESC
  LIMIT $topK
`;

// ============================================================
// FUNÇÕES AUXILIARES
// ============================================================

/**
 * Gera o embedding de um texto usando o modelo local (carregado uma única vez).
 */
async function generateEmbedding(text: string): Promise<number[]> {
    const model = await getExtractor();
    const output = await model(text, {
        pooling: 'mean',
        normalize: true,
    });
    return Array.from(output.data);
}

/**
 * Normaliza scores para o intervalo [0, 1] usando min-max.
 * Necessário porque cosseno (0-1) e BM25 (0-∞) têm escalas diferentes.
 */
function normalizeScores(scores: number[]): number[] {
    if (scores.length === 0) return [];
    const min = Math.min(...scores);
    const max = Math.max(...scores);
    if (max === min) return scores.map(() => 0.5);
    return scores.map((s) => (s - min) / (max - min));
}

/**
 * Calcula os pesos dinamicamente:
 * se uma busca retorna vazio, a outra recebe 100% do peso.
 */
function calculateWeights(
    semanticResults: ChunkResult[],
    keywordResults: ChunkResult[],
    defaultSemantic: number,
    defaultKeyword: number
): { semantic: number; keyword: number } {
    if (semanticResults.length === 0 && keywordResults.length === 0) {
        return { semantic: 0.5, keyword: 0.5 };
    }
    if (semanticResults.length === 0) {
        return { semantic: 0, keyword: 1 };
    }
    if (keywordResults.length === 0) {
        return { semantic: 1, keyword: 0 };
    }
    return { semantic: defaultSemantic, keyword: defaultKeyword };
}

/**
 * Converte registros do Neo4j em objetos ChunkResult.
 */
function toChunkResult(
    records: neo4j.Record[],
    scoreKey: 'semanticScore' | 'keywordScore'
): ChunkResult[] {
    return records.map((r) => ({
        id: r.get('id'),
        text: r.get('text'),
        section: r.get('section'),
        pageStart: r.get('pageStart'),
        [scoreKey]: r.get('score'),
        finalScore: 0,
    }));
}

/**
 * Estratégia 1: Ponderação linear com normalização.
 * Mistura os scores normalizados das duas buscas aplicando pesos.
 */
function mergeLinear(
    semanticResults: ChunkResult[],
    keywordResults: ChunkResult[],
    defaultSemanticWeight: number,
    defaultKeywordWeight: number
): ChunkResult[] {
    const weights = calculateWeights(
        semanticResults,
        keywordResults,
        defaultSemanticWeight,
        defaultKeywordWeight
    );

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
    // No hybridRetriever.ts, adicione:
    const DEBUG = process.env.DEBUG === 'true';

    // E troque:
    if (DEBUG) {
        console.log('DEBUG: semanticResults IDs =', semanticResults.map(r => r.id));
        console.log('DEBUG: keywordResults IDs =', keywordResults.map(r => r.id));
    }
    return merged.sort((a, b) => b.finalScore - a.finalScore);
}

/**
 * Estratégia 2: Reciprocal Rank Fusion (RRF).
 * Mistura as POSIÇÕES no ranking, não os scores.
 * Fórmula: score(d) = Σ 1/(k + rank(d))
 */
function mergeRRF(
    semanticResults: ChunkResult[],
    keywordResults: ChunkResult[],
    rrfK: number
): ChunkResult[] {
    const allIds = new Set([
        ...semanticResults.map((r) => r.id),
        ...keywordResults.map((r) => r.id),
    ]);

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

        const sScore = sRank ? 1 / (rrfK + sRank) : 0;
        const kScore = kRank ? 1 / (rrfK + kRank) : 0;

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
// RETRIEVER (função principal)
// ============================================================
export async function hybridRetrieve(
    query: string,
    options: HybridRetrieverOptions = {}
): Promise<ChunkResult[]> {
    const {
        topK = DEFAULT_TOP_K,
        finalK = DEFAULT_FINAL_K,
        rrfK = DEFAULT_RRF_K,
        semanticWeight = DEFAULT_SEMANTIC_WEIGHT,
        keywordWeight = DEFAULT_KEYWORD_WEIGHT,
        strategy = 'linear',
    } = options;

    const queryEmbedding = await generateEmbedding(query);

    const d = getDriver();
    const sessionVector = d.session();
    const sessionFulltext = d.session();

    try {
        const [semanticRes, keywordRes] = await Promise.all([
            sessionVector.run(VECTOR_QUERY, {
                indexName: INDEX_VECTOR,
                topK: neo4j.int(topK),
                embedding: queryEmbedding,
            }),
            sessionFulltext.run(FULLTEXT_QUERY, {
                indexName: INDEX_FULLTEXT,
                query,
                topK: neo4j.int(topK),
            }),
        ]);

        const semanticChunks = toChunkResult(
            semanticRes.records,
            'semanticScore'
        );
        const keywordChunks = toChunkResult(keywordRes.records, 'keywordScore');

        const merged =
            strategy === 'rrf'
                ? mergeRRF(semanticChunks, keywordChunks, rrfK)
                : mergeLinear(
                    semanticChunks,
                    keywordChunks,
                    semanticWeight,
                    keywordWeight
                );

        return merged.slice(0, finalK);
    } finally {
        await sessionVector.close();
        await sessionFulltext.close();
    }
}

/**
 * Encerra a conexão com o Neo4j (útil ao final do processo).
 */
export async function closeRetriever(): Promise<void> {
    if (driver) {
        await driver.close();
        driver = null;
    }
}
