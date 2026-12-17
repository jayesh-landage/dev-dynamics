import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { connectDB } from '../src/config/db.js';
import { File } from '../src/models/File.js';
import * as ragIndexer from '../src/services/rag/indexer.js';
import { retrieve } from '../src/services/rag/retriever.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

async function runEval() {
  const datasetPath = path.join(__dirname, 'eval', 'sample-questions.json');
  const dataset = JSON.parse(await fs.readFile(datasetPath, 'utf8'));
  const roomId = `eval-rag-${Date.now()}`;

  await connectDB();

  try {
    await File.insertMany(
      dataset.files.map((f) => ({
        roomId,
        type: 'file',
        parentId: null,
        name: path.basename(f.path),
        path: f.path,
        language: f.language,
        content: f.content,
      }))
    );

    await ragIndexer.indexRoom(roomId, { force: true });

    let hit1 = 0;
    let hit3 = 0;
    let hit5 = 0;
    let totalChunks = 0;
    let totalTokens = 0;

    for (const item of dataset.questions) {
      const { chunks } = await retrieve(roomId, item.question, { topK: 5 });
      const paths = chunks.map((c) => c.filePath);

      if (paths[0] === item.expectedFile) hit1 += 1;
      if (paths.slice(0, 3).includes(item.expectedFile)) hit3 += 1;
      if (paths.slice(0, 5).includes(item.expectedFile)) hit5 += 1;

      totalChunks += chunks.length;
      totalTokens += chunks.reduce((sum, c) => sum + Math.ceil((c.text || '').length / 4), 0);
    }

    const n = dataset.questions.length;
    console.log(`\nRAG Retrieval Evaluation (${n} questions, project: ${dataset.project})`);
    console.log(`- Hit@1: ${hit1}/${n} (${((hit1 / n) * 100).toFixed(1)}%)`);
    console.log(`- Hit@3: ${hit3}/${n} (${((hit3 / n) * 100).toFixed(1)}%)`);
    console.log(`- Hit@5: ${hit5}/${n} (${((hit5 / n) * 100).toFixed(1)}%)`);
    console.log(`- Avg chunks returned: ${(totalChunks / n).toFixed(2)}`);
    console.log(`- Avg tokens returned: ${(totalTokens / n).toFixed(1)}`);
  } finally {
    await ragIndexer.handleRoomDeleted(roomId);
    await File.deleteMany({ roomId });
    await mongoose.connection.close();
  }
}

runEval().catch((error) => {
  console.error('Evaluation failed:', error);
  process.exit(1);
});

