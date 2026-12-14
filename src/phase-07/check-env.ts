// src/utils/check-env.ts
import 'dotenv/config';

console.log('🔍 Verificando variáveis de ambiente:\n');

const required = [
  'NEO4J_URI',
  'NEO4J_USER',
  'NEO4J_PASSWORD',
  'INDEX_VECTOR',
  'INDEX_FULLTEXT',
  'GROQ_API_KEY',
];

let allOk = true;
for (const key of required) {
  const value = process.env[key];
  if (!value) {
    console.log(`   ❌ ${key} — AUSENTE`);
    allOk = false;
  } else {
    // Mostra só os primeiros 8 chars para não vazar secrets
    const masked = value.length > 12 
      ? value.substring(0, 8) + '...' + value.substring(value.length - 4)
      : '***';
    console.log(`   ✅ ${key} — ${masked}`);
  }
}

console.log(allOk ? '\n✅ Todas as variáveis configuradas!' : '\n❌ Variáveis faltando!');
