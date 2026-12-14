// src/phase-07/generate-answer-demo.ts

import 'dotenv/config';
import { generateAnswer, closeGenerateAnswer } from './generate-answer.js';

const QUESTION = process.argv.slice(2).join(' ') || 'O que é estrutura cognitiva?';

console.log('');
console.log('═══════════════════════════════════════════════════════');
console.log('🤖 RAG — Geração de Respostas (Fase 07)');
console.log('═══════════════════════════════════════════════════════');
console.log('');
console.log(`❓ Pergunta: ${QUESTION}`);
console.log('');
console.log('────────────────────────────────────────────────────────────');
console.log('💬 Resposta:');
console.log('');

try {
  const result = await generateAnswer(QUESTION, {
    model: 'qwen/qwen3.8-27b',
    strategy: 'linear',
    topK: 5,
    onToken: (token) => process.stdout.write(token),
  });

  console.log('\n');
  console.log('────────────────────────────────────────────────────────────');
  console.log(`📊 Modelo: ${result.model}`);
  console.log(`📚 Chunks usados: ${result.chunksUsed.length}`);
  result.chunksUsed.forEach((c, i) => {
    const meta = [c.section, c.pageStart && `p. ${c.pageStart}`]
      .filter(Boolean).join(' | ');
    console.log(`   [${i + 1}] ${meta || '(sem metadados)'}`);
  });
  console.log('═══════════════════════════════════════════════════════');
} catch (err: any) {
  console.error(`\n\n❌ Erro: ${err.message}`);
  process.exit(1);
} finally {
  await closeGenerateAnswer();
}
