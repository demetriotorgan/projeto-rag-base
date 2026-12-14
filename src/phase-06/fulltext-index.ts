// src/phase-06/fulltext-index.ts
// Fase 06 — Passo 1: Criação do índice fulltext no Neo4j

import neo4j from 'neo4j-driver';

// Configurações de conexão (mesmas da Fase 04/05)
const NEO4J_URI = 'bolt://localhost:7687';
const NEO4J_USER = 'neo4j';
const NEO4J_PASSWORD = 'senha1234';

// Nome do índice fulltext (note: diferente de 'chunk_embedding')
const INDEX_NAME = 'chunkText';

async function createFulltextIndex() {
  // 1. Conectar ao Neo4j
  const driver = neo4j.driver(
    NEO4J_URI,
    neo4j.auth.basic(NEO4J_USER, NEO4J_PASSWORD)
  );

  const session = driver.session();

  try {
    console.log('📇 Criando índice fulltext...');
    console.log(`   Nome: ${INDEX_NAME}`);
    console.log('   Alvo: propriedade `text` dos nós `Chunk`\n');

    // 2. Criar o índice (idempotente)
    await session.run(`
      CREATE FULLTEXT INDEX ${INDEX_NAME} IF NOT EXISTS
      FOR (c:Chunk) ON EACH [c.text]
    `);

    console.log('✅ Índice criado/confirmado com sucesso!\n');

    // 3. Verificar se o índice realmente existe
    const verify = await session.run(`
      SHOW FULLTEXT INDEXES
      YIELD name, labelsOrTypes, properties
      WHERE name = $indexName
      RETURN name, labelsOrTypes, properties
    `, { indexName: INDEX_NAME });

    if (verify.records.length > 0) {
      const record = verify.records[0];
      
      if(!record){
        console.warn('Indice não encontrado na verificação')
        return;
      }
      console.log('📋 Detalhes do índice:');
      console.log(`   Nome: ${record.get('name')}`);
      console.log(`   Labels: ${record.get('labelsOrTypes')}`);
      console.log(`   Propriedades: ${record.get('properties')}`);
    } else {
      console.warn('⚠️ Índice não encontrado na verificação.');
    }

  } catch (error) {
    console.error('❌ Erro ao criar o índice:', error);
  } finally {
    // 4. Sempre fechar conexões
    await session.close();
    await driver.close();
  }
}

// Executar
createFulltextIndex();
