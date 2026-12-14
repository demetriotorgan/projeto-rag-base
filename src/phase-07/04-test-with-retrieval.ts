// src/phase-07/04-test-with-retrieval.ts

import 'dotenv/config';
import { Groq } from 'groq-sdk';
import { hybridRetrieve, type ChunkResult } from '../phase-06/hybridRetriever.js';

console.log('🔍 Teste: Retrieval + Groq\n');

const groq = new Groq();
const MODEL = 'qwen/qwen3.8-27b';

const QUESTION = 'O que é aprendizagem significativa segundo Ausubel?';

// ─── Passo A: Retrieval ───────────────────────────────────
console.log('📚 Fase A: Recuperando chunks...\n');

const chunks: ChunkResult[] = await hybridRetrieve(QUESTION, {
  strategy: 'linear',
  topK: 5,
});

console.log(`   Chunks encontrados: ${chunks.length}`);
chunks.forEach((c, i) => {
  const meta = [c.section && `Seção: ${c.section}`, c.pageStart && `p. ${c.pageStart}`]
    .filter(Boolean).join(' | ');
  console.log(`   [${i + 1}] ${meta || '(sem metadados)'} — ${c.text.substring(0, 80)}...`);
});

// ─── Passo B: Montar Contexto ─────────────────────────────
console.log('\n📝 Fase B: Montando prompt RAG...\n');

const context = chunks.length > 0
  ? chunks
      .map((c, i) => {
        const meta = [c.section && `Seção: ${c.section}`, c.pageStart && `Página: ${c.pageStart}`]
          .filter(Boolean).join(' | ');
        return `--- Trecho ${i + 1}${meta ? ` (${meta})` : ''} ---\n${c.text}`;
      })
      .join('\n\n')
  : '(Nenhum trecho relevante encontrado.)';

const SYSTEM_PROMPT = `Você é um assistente especializado em responder perguntas com base APENAS no contexto fornecido.

Regras:
1. Use SOMENTE as informações presentes no contexto para responder.
2. Se a resposta não estiver no contexto, diga: "Não encontrei essa informação no contexto fornecido."
3. Sempre que possível, cite a seção e/ou página de origem.
4. Seja claro, objetivo e didático.
5. Não invente informações.`;

const userPrompt = `CONTEXTO FORNECIDO:
${context}

---

PERGUNTA DO USUÁRIO: ${QUESTION}

Responda com base APENAS no contexto acima.`;

// ─── Passo C: Groq Streaming ──────────────────────────────
console.log(`📡 Fase C: Chamando Groq (${MODEL})...\n`);
console.log('💬 Resposta:\n');

const stream = await groq.chat.completions.create({
  messages: [
    { role: 'system', content: SYSTEM_PROMPT },
    { role: 'user', content: userPrompt },
  ],
  model: MODEL,
  temperature: 0.6,
  max_completion_tokens: 1024,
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

console.log(`\n\n✅ Pipeline completo! (${fullAnswer.length} caracteres, ${chunks.length} chunks)`);
