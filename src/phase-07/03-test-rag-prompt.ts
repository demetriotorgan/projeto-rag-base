// src/phase-07/03-test-rag-prompt.ts

import 'dotenv/config';
import { Groq } from 'groq-sdk';

console.log('🔍 Teste de Prompt RAG\n');

const groq = new Groq();
const MODEL = 'qwen/qwen3.8-27b';

// System prompt igual ao do generateAnswer
const SYSTEM_PROMPT = `Você é um assistente especializado em responder perguntas com base APENAS no contexto fornecido.

Regras:
1. Use SOMENTE as informações presentes no contexto para responder.
2. Se a resposta não estiver no contexto, diga claramente: "Não encontrei essa informação no contexto fornecido."
3. Sempre que possível, cite a seção e/ou página de onde tirou a informação.
4. Seja claro, objetivo e didático.
5. Não invente informações nem complemente com conhecimento externo.`;

// Contexto simulado (hardcoded para teste)
const CONTEXT = `--- Trecho 1 (Seção: Aprendizagem Significativa | Página: 15) ---
A aprendizagem significativa é um processo no qual novas informações se relacionam de maneira substantiva e não arbitrária a conceitos relevantes já existentes na estrutura cognitiva do indivíduo. Segundo Ausubel (1968), esse tipo de aprendizagem ocorre quando o material potencialmente significativo é relacionado aos subsunçores apropriados.

--- Trecho 2 (Seção: Subsunçores | Página: 22) ---
Subsunçores são ideias ou conceitos inclusores, já estabelecidos na estrutura cognitiva do aprendiz, que servem como ponto de ancoragem para novas informações. Eles são fundamentais para que a aprendizagem significativa ocorra.`;

const QUESTION = 'O que é aprendizagem significativa segundo Ausubel?';

const userPrompt = `CONTEXTO FORNECIDO:
${CONTEXT}

---

PERGUNTA DO USUÁRIO: ${QUESTION}

Responda com base APENAS no contexto acima.`;

console.log(`📡 Modelo: ${MODEL}`);
console.log(`❓ Pergunta: ${QUESTION}\n`);
console.log('💬 Resposta:\n');

try {
  const stream = await groq.chat.completions.create({
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: userPrompt },
    ],
    model: MODEL,
    temperature: 0.6,
    max_completion_tokens: 500,
    top_p: 0.95,
    stream: true,
  });

  let fullAnswer = '';
  for await (const chunk of stream) {
    const token = chunk.choices[0]?.delta?.content ?? '';
    if (token) {
      process.stdout.write(token);
      fullAnswer += token;
    }
  }

  console.log(`\n\n✅ Teste concluído! (${fullAnswer.length} caracteres)`);
} catch (err: any) {
  console.error('\n❌ Erro:', err.message);
  process.exit(1);
}
