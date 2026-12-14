// src/phase-06/hybrid-retriever-demo.ts
// Fase 06 — Teste isolado do módulo hybridRetriever.ts

import { hybridRetrieve, closeRetriever } from './hybridRetriever.js';

const TEST_QUERIES = [
  'aprendizagem significativa',  // Caso 1: ambas buscas devem retornar
  'Ausubel',                     // Caso 2: fulltext deve retornar vazio (esperado)
  'subsunçores',                 // Caso 3: termo técnico específico
];

async function runTest() {
  console.log('🧪 INÍCIO DOS TESTES DO MÓDULO hybridRetriever');
  console.log('==============================================\n');

  for (const query of TEST_QUERIES) {
    console.log(`🔍 TESTE: "${query}"`);
    console.log('──────────────────────────────────────────\n');

    // Testar estratégia linear
    console.log('📈 Estratégia Linear:');
    const linearResults = await hybridRetrieve(query, { strategy: 'linear' });
    printResults(linearResults, 'Linear');

    console.log('');

    // Testar estratégia RRF
    console.log('📈 Estratégia RRF:');
    const rrfResults = await hybridRetrieve(query, { strategy: 'rrf' });
    printResults(rrfResults, 'RRF');

    console.log('\n──────────────────────────────────────────\n');
  }

  // Encerrar conexão
  await closeRetriever();
  console.log('✅ Testes concluídos e conexão encerrada.');
}

function printResults(results: any[], strategy: string) {
  if (results.length === 0) {
    console.log('   (nenhum resultado retornado)');
    return;
  }

  results.forEach((r, i) => {
    const preview = r.text.substring(0, 80).replace(/\n/g, ' ') + '...';
    console.log(`   #${i + 1} [${r.id}] (score: ${r.finalScore.toFixed(4)})`);
    console.log(`      Seção: ${r.section ?? 'N/A'} | Página: ${r.pageStart}`);
    console.log(`      Vetorial: ${r.semanticScore ?? '-'} | Fulltext: ${r.keywordScore ?? '-'}`);
    console.log(`      ${preview}`);
  });
}

// Executar
runTest().catch((err) => {
  console.error('❌ Erro durante os testes:', err);
  process.exit(1);
});
