// src/phase-07/01-test-groq.ts

import 'dotenv/config';
import { Groq } from 'groq-sdk';

console.log('🔍 Teste de Conexão Groq\n');

// Verificar se a chave existe
const apiKey = process.env.GROQ_API_KEY;
if (!apiKey) {
  console.error('❌ GROQ_API_KEY não encontrada no .env');
  process.exit(1);
}

console.log(`✅ Chave encontrada (${apiKey.length} chars)`);
console.log(`   Começa com "gsk_"? ${apiKey.startsWith('gsk_') ? '✅' : '❌'}\n`);

// Criar cliente
const groq = new Groq();

console.log('📡 Testando conexão com openai/gpt-oss-20b...\n');

try {
  const chatCompletion = await groq.chat.completions.create({
    messages: [
      { role: 'user', content: 'Responda apenas: OK' },
    ],
    model: 'qwen/qwen3.8-27b',
    temperature: 1,
    max_completion_tokens: 10,
    top_p: 1,
    stream: false, // sem streaming para simplificar
  });  

  console.log('✅ Conexão bem-sucedida!');
  console.log(`   Resposta: "${chatCompletion.choices[0]?.message.content}"`);
  console.log(`   Modelo: ${chatCompletion.model}`);
  console.log(`   Tokens usados: ${chatCompletion.usage?.total_tokens}`);
} catch (err: any) {
  console.error('❌ Erro:', err.message);
  process.exit(1);
}

console.log('\n✅ Teste concluído!');
