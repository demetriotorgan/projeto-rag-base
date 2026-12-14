import { pipeline } from '@xenova/transformers';
import fs from 'fs';
import path from 'path';

//Tiptagem do chunk.json
type ChunkInput = {
    id: string;
    chapter: string;
    section: string;
    page_start: number;
    page_end: number;
    char_count: number;
    word_count: number;
    text: string;
}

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
}

//Caminho do arquivo de entrada
const CHUNKS_PATCH = 'data/chunks/chunks.json';

//Caminho do arquivo de saida
const OUTPUT_PATCH = 'data/chunks-with-embeddings.json';

async function main() {
    console.log('Carregando modelo Xenova...');
    const chunks: ChunkInput[] = JSON.parse(fs.readFileSync(CHUNKS_PATCH, 'utf-8'));

    console.log(`Total de chunks encontrados: ${chunks.length}`);
    console.log('Carregando modelo Xenova/all-MiniLM-L6-v2...');

    const extractor = await pipeline(
        'feature-extraction',
        'Xenova/all-MiniLM-L6-v2'
    );

    const results: ChunkWithEmbedding[] = [];

    for (const chunk of chunks) {
        const output = await extractor(chunk.text, {
            pooling: 'mean',
            normalize: true,
        });

        results.push({
            id: chunk.id,
            text: chunk.text,
            embedding: Array.from(output.data as Float32Array),
            // AQUI ESTÁ A CORREÇÃO PRINCIPAL:
            metadata: {
                chapter: chunk.chapter,
                section: chunk.section,
                page_start: chunk.page_start,
                page_end: chunk.page_end,
                char_count: chunk.char_count,
                word_count: chunk.word_count,
            },
        });
        if (results.length % 5 === 0 || results.length === chunks.length) {
            console.log(`Progresso ${results.length}/${chunks.length}`);
        }
    }

    //Garante que o diretorio de saida existe
    fs.mkdirSync(path.dirname(OUTPUT_PATCH), {recursive: true});
    fs.writeFileSync(OUTPUT_PATCH, JSON.stringify(results, null,2));
    console.log('\n✅ Pronto! Embeddings salvos em:', OUTPUT_PATCH);

    
    const first = results[0];
    if (first) {
        console.log('Dimensão do primeiro embedding:', first.embedding.length);
        console.log('Metadados do primeiro chunk:', JSON.stringify(first.metadata, null, 2));
    }

}

main().catch((err)=>{
    console.error('Erro ao gerar Embeddings: ', err);
    process.exit(1);
});