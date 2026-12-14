// src/phase-07/generateAnswer.ts

import 'dotenv/config';
import { Groq } from 'groq-sdk';
import { hybridRetrieve, type ChunkResult } from '../phase-06/hybridRetriever.js';

// ─────────────────────────────────────────────────────────
// Tipos
// ─────────────────────────────────────────────────────────

export interface GenerateAnswerOptions {
  model?: string;
  temperature?: number;
  maxTokens?: number;
  topP?: number;
  strategy?: 'linear' | 'rrf';
  topK?: number;
  onToken?: (token: string) => void;
}

export interface GenerateAnswerResult {
  answer: string;
  chunksUsed: ChunkResult[];
  model: string;
}

// ─────────────────────────────────────────────────────────
// Singleton do cliente Groq
// ─────────────────────────────────────────────────────────

let groqClient: Groq | null = null;

function getGroqClient(): Groq {
  if (!groqClient) {
    const apiKey = process.env.GROQ_API_KEY;
    if (!apiKey) {
      throw new Error(
        'GROQ_API_KEY não configurada. Adicione-a ao arquivo .env'
      );
    }
    groqClient = new Groq({ apiKey });
  }
  return groqClient;
}

// ─────────────────────────────────────────────────────────
// Construção do Prompt RAG
// ─────────────────────────────────────────────────────────

const SYSTEM_PROMPT = `Você é um assistente especializado em responder perguntas com base APENAS no contexto fornecido.

Regras:
1. Use SOMENTE as informações presentes no contexto para responder.
2. Se a resposta não estiver no contexto, diga claramente: "Não encontrei essa informação no contexto fornecido."
3. Sempre que possível, cite a seção e/ou página de onde tirou a informação.
4. Seja claro, objetivo e didático.
5. Não invente informações nem complemente com conhecimento externo.`;

function buildContext(chunks: ChunkResult[]): string {
  if (chunks.length === 0) {
    return '(Nenhum trecho relevante encontrado no contexto.)';
  }

  return chunks
    .map((chunk, i) => {
      const meta = [
        chunk.section && `Seção: ${chunk.section}`,
        chunk.pageStart && `Página: ${chunk.pageStart}`,
      ]
        .filter(Boolean)
        .join(' | ');

      return `--- Trecho ${i + 1}${meta ? ` (${meta})` : ''} ---\n${chunk.text}`;
    })
    .join('\n\n');
}

function buildUserPrompt(question: string, context: string): string {
  return `CONTEXTO FORNECIDO:
${context}

---

PERGUNTA DO USUÁRIO: ${question}

Responda com base APENAS no contexto acima.`;
}

// ─────────────────────────────────────────────────────────
// Função Principal
// ─────────────────────────────────────────────────────────

export async function generateAnswer(
  question: string,
  options: GenerateAnswerOptions = {}
): Promise<GenerateAnswerResult> {
  const {
    model = 'qwen/qwen3.8-27b',
    temperature = 0.6,
    maxTokens = 2048,
    topP = 0.95,
    strategy = 'linear',
    topK = 5,
    onToken,
  } = options;

  // 1. Recuperar chunks relevantes
  const chunksUsed = await hybridRetrieve(question, { strategy, topK });

  // 2. Montar prompt
  const context = buildContext(chunksUsed);
  const userPrompt = buildUserPrompt(question, context);

  // 3. Chamar Groq com streaming
  const groq = getGroqClient();
  const stream = await groq.chat.completions.create({
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: userPrompt },
    ],
    model,
    temperature,
    max_completion_tokens: maxTokens,
    top_p: topP,
    stream: true,
  });

  // 4. Consumir streaming
  let fullAnswer = '';
  for await (const chunk of stream) {
    const token = chunk.choices[0]?.delta?.content ?? '';
    if (token) {
      fullAnswer += token;
      onToken?.(token);
    }
  }

  return { answer: fullAnswer, chunksUsed, model };
}

// ─────────────────────────────────────────────────────────
// Cleanup
// ─────────────────────────────────────────────────────────

export async function closeGenerateAnswer(): Promise<void> {
  groqClient = null;
}
