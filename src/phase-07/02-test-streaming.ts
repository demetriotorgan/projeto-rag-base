// src/phase-07/02-test-streaming.ts

import 'dotenv/config';
import { Groq } from 'groq-sdk';

console.log('🔍 Teste de Streaming Groq\n');

const groq = new Groq();

const QUESTION = 'Responda em uma frase: O que é aprendizagem significativa?';
const MODEL = 'qwen/qwen3.8-27b'; // modelo que funcionou

console.log(`📡 Modelo: ${MODEL}`);
console.log(`❓ Pergunta: ${QUESTION}\n`);
console.log('💬 Resposta (streaming):\n');

try {
  const stream = await groq.chat.completions.create({
    messages: [
      { role: 'user', content: QUESTION },
    ],
    model: MODEL,
    temperature: 0.6,
    max_completion_tokens: 250,
    top_p: 1,
    stream: true,
  });

  let fullAnswer = '';
  let tokenCount = 0;

  for await (const chunk of stream) {
    const token = chunk.choices[0]?.delta?.content ?? '';
    if (token) {
      process.stdout.write(token);
      fullAnswer += token;
      tokenCount++;
    }
  }

  console.log(`\n\n✅ Streaming concluído!`);
  console.log(`   Tokens recebidos: ${tokenCount}`);
  console.log(`   Tamanho total: ${fullAnswer.length} caracteres`);
} catch (err: any) {
  console.error('\n❌ Erro:', err.message);
  if (err.stack) console.error(err.stack);
  process.exit(1);
}
