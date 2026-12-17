import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import mongoose from 'mongoose';
import { connectDB } from '../src/config/db.js';
import { Activity } from '../src/models/Activity.js';
import { AIConversation } from '../src/models/AIConversation.js';
import { AIMessage } from '../src/models/AIMessage.js';
import { Chunk } from '../src/models/Chunk.js';
import { File } from '../src/models/File.js';
import { Message } from '../src/models/Message.js';
import { RagIndex } from '../src/models/RagIndex.js';
import { Room } from '../src/models/Room.js';
import { RoomDoc } from '../src/models/RoomDoc.js';
import { Run } from '../src/models/Run.js';
import { Snapshot } from '../src/models/Snapshot.js';
import { User } from '../src/models/User.js';

const COLLECTIONS = [
  ['users', User],
  ['rooms', Room],
  ['files', File],
  ['roomDocs', RoomDoc],
  ['messages', Message],
  ['runs', Run],
  ['snapshots', Snapshot],
  ['activities', Activity],
  ['chunks', Chunk],
  ['ragIndexes', RagIndex],
  ['aiConversations', AIConversation],
  ['aiMessages', AIMessage],
];

async function runRestore() {
  const inputPath = process.argv[2];
  if (!inputPath) {
    console.error('Usage: node scripts/restore-mongo.js <path-to-backup.json.gz>');
    process.exit(1);
  }

  const absPath = path.resolve(inputPath);
  const rawGz = await fs.readFile(absPath);
  const parsed = JSON.parse(zlib.gunzipSync(rawGz).toString('utf8'));

  if (!parsed?.collections) {
    throw new Error('Invalid backup archive format');
  }

  await connectDB();

  try {
    let restoredDocs = 0;

    for (const [name, Model] of COLLECTIONS) {
      const docs = parsed.collections[name] || [];
      if (docs.length === 0) continue;

      const hydrated = docs.map((d) => {
        const copy = { ...d };
        if (typeof copy.stateBase64 === 'string') {
          copy.state = Buffer.from(copy.stateBase64, 'base64');
          delete copy.stateBase64;
        }
        return copy;
      });

      const ops = hydrated.map((doc) => ({
        replaceOne: {
          filter: { _id: doc._id },
          replacement: doc,
          upsert: true,
        },
      }));

      await Model.bulkWrite(ops, { ordered: false });
      restoredDocs += hydrated.length;
    }

    console.log(`Restore complete from ${absPath}: ${restoredDocs} documents upserted.`);
  } finally {
    await mongoose.disconnect();
  }
}

runRestore().catch((err) => {
  console.error('Restore failed:', err);
  process.exit(1);
});
