//http://localhost:7474/browser/
//docker compose up -d
//docker ps

import neo4j, { Driver, Session } from 'neo4j-driver';
import fs from 'fs';
import path from 'path';

// --- Configuração ---
const NEO4J_URI = 'bolt://localhost:7687';
const NEO4J_USER = 'neo4j';
const NEO4J_PASSWORD = 'senha1234';

const CHUNKS_PATH = path.resolve('data/chunks-with-embeddings.json');

// --- Tipos ---
type ChunkWithEmbedding = {
    id: string;
    text: string;
    embedding: number[];
    metadata: {
        chapter: string;
        section: string;
        page_start: number;
        page_end: number;
        char_count: number;
        word_count: number;
    };
};

// --- Funções auxiliares ---
async function createConstraints(session: Session) {
    console.log('🔒 Criando constraints de unicidade...');

    // Garante que não haja documentos duplicados
    await session.run(
        `CREATE CONSTRAINT document_title IF NOT EXISTS
     FOR (d:Document) REQUIRE d.title IS UNIQUE`
    );

    // Garante que não haja seções duplicadas (pelo nome)
    await session.run(
        `CREATE CONSTRAINT section_name IF NOT EXISTS
     FOR (s:Section) REQUIRE s.name IS UNIQUE`
    );

    // Garante que não haja chunks duplicados (pelo id)
    await session.run(
        `CREATE CONSTRAINT chunk_id IF NOT EXISTS
     FOR (c:Chunk) REQUIRE c.id IS UNIQUE`
    );

    console.log('✅ Constraints criadas.');
}

async function createVectorIndex(session: Session) {
    console.log('🔍 Criando índice vetorial...');

    await session.run(
        `CREATE VECTOR INDEX chunk_embeddings IF NOT EXISTS
     FOR (c:Chunk) ON (c.embedding)
     OPTIONS {
       indexConfig: {
         \`vector.dimensions\`: 384,
         \`vector.similarity_function\`: 'cosine'
       }
     }`
    );

    console.log('✅ Índice vetorial criado (384 dims, cosine).');
}

async function importData(session: Session, chunks: ChunkWithEmbedding[]) {
    console.log(`📦 Importando ${chunks.length} chunks...`);

    // 1. Criar o Document (nó raiz)
    const chapter = chunks[0]?.metadata.chapter ?? 'Capítulo 01';
    await session.run(
        `MERGE (d:Document {title: $title})
     SET d.chapter = $chapter`,
        { title: 'Teoria da Assimilação - Ausubel', chapter }
    );
    console.log(`✅ Document criado: "Teoria da Assimilação - Ausubel"`);

    // 2. Criar Sections e Chunks em batch
    const sectionsCreated = new Set<string>();

    for (const chunk of chunks) {
        const { section, page_start, page_end, char_count, word_count } = chunk.metadata;

        // Cria a seção se ainda não existe
        if (!sectionsCreated.has(section)) {
            await session.run(
                `MERGE (s:Section {name: $name})
         MERGE (d:Document {title: 'Teoria da Assimilação - Ausubel'})
         MERGE (s)-[:PART_OF]->(d)`,
                { name: section }
            );
            sectionsCreated.add(section);
        }

        // Cria o chunk e conecta à seção
        await session.run(
            `MATCH (s:Section {name: $section})
       MERGE (c:Chunk {id: $id})
       SET c.text = $text,
           c.embedding = $embedding,
           c.page_start = $page_start,
           c.page_end = $page_end,
           c.char_count = $char_count,
           c.word_count = $word_count
       MERGE (c)-[:BELONGS_TO]->(s)`,
            {
                id: chunk.id,
                text: chunk.text,
                embedding: chunk.embedding,
                section,
                page_start,
                page_end,
                char_count,
                word_count,
            }
        );
    }

    console.log(`✅ ${sectionsCreated.size} seções criadas.`);
    console.log(`✅ ${chunks.length} chunks importados.`);

    // 3. Criar relações NEXT (ordem de leitura)
    console.log('🔗 Criando relações NEXT entre chunks...');
    for (let i = 0; i < chunks.length - 1; i++) {
        const currentChunk = chunks[i];
        const nextChunk = chunks[i + 1];

        // TypeScript agora sabe que currentChunk e nextChunk existem
        if (!currentChunk || !nextChunk) continue;

        await session.run(
            `MATCH (a:Chunk {id: $fromId})
     MATCH (b:Chunk {id: $toId})
     MERGE (a)-[:NEXT]->(b)`,
            { fromId: currentChunk.id, toId: nextChunk.id }
        );
    }
    console.log(`✅ ${chunks.length - 1} relações NEXT criadas.`);
}

// --- Main ---
async function main() {
    console.log('🚀 Iniciando importação para Neo4j...\n');

    const chunks: ChunkWithEmbedding[] = JSON.parse(
        fs.readFileSync(CHUNKS_PATH, 'utf-8')
    );

    const driver: Driver = neo4j.driver(
        NEO4J_URI,
        neo4j.auth.basic(NEO4J_USER, NEO4J_PASSWORD)
    );

    const session = driver.session();

    try {
        // Verifica conexão
        await driver.verifyConnectivity();
        console.log('✅ Conectado ao Neo4j.\n');

        // Limpa o banco (opcional — útil durante desenvolvimento)
        console.log('🧹 Limpando banco (MATCH n DETACH DELETE n)...');
        await session.run('MATCH (n) DETACH DELETE n');
        console.log('✅ Banco limpo.\n');

        // Cria constraints e índices
        await createConstraints(session);
        await createVectorIndex(session);
        console.log('');

        // Importa os dados
        await importData(session, chunks);

        console.log('\n🎉 Importação concluída com sucesso!');

        // Resumo final
        const stats = await session.run(
            `MATCH (n) RETURN labels(n)[0] AS label, count(n) AS count ORDER BY label`
        );
        console.log('\n📊 Resumo do grafo:');
        stats.records.forEach((r) => {
            console.log(`   ${r.get('label')}: ${r.get('count')} nós`);
        });

        const rels = await session.run(
            `MATCH ()-[r]->() RETURN type(r) AS type, count(r) AS count ORDER BY type`
        );
        console.log('\n🔗 Resumo das relações:');
        rels.records.forEach((r) => {
            console.log(`   ${r.get('type')}: ${r.get('count')} relações`);
        });
    } catch (err) {
        console.error('❌ Erro durante importação:', err);
    } finally {
        await session.close();
        await driver.close();
        console.log('\n🔒 Conexão fechada.');
    }
}

main();
