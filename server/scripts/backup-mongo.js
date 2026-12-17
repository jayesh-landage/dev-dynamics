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

async function runBackup() {
  const outArg = process.argv[2];
  const backupDir = path.resolve(process.cwd(), 'backups');
  await fs.mkdir(backupDir, { recursive: true });

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const outPath = outArg
    ? path.resolve(outArg)
    : path.join(backupDir, `devdynamics-backup-${stamp}.json.gz`);

  await connectDB();

  try {
    const data = {};
    let totalDocs = 0;

    for (const [name, Model] of COLLECTIONS) {
      const selectStr = name === 'users' ? '+passwordHash +refreshTokens' : '';
      const query = Model.find({});
      if (selectStr) query.select(selectStr);
      const docs = await query.lean();

      // Convert Buffer (e.g. RoomDoc.state) cleanly to base64
      data[name] = docs.map((d) => {
        if (d.state && Buffer.isBuffer(d.state?.buffer || d.state)) {
          const buf = Buffer.isBuffer(d.state) ? d.state : Buffer.from(d.state.buffer);
          return { ...d, stateBase64: buf.toString('base64'), state: undefined };
        }
        return d;
      });
      totalDocs += docs.length;
    }

    const payload = {
      version: 1,
      exportedAt: new Date().toISOString(),
      collections: data,
    };

    const compressed = zlib.gzipSync(Buffer.from(JSON.stringify(payload), 'utf8'));
    await fs.writeFile(outPath, compressed);

    console.log(
      `Backup complete: ${outPath} (${totalDocs} documents across ${COLLECTIONS.length} collections, ${compressed.length} bytes gzipped)`
    );
  } finally {
    await mongoose.disconnect();
  }
}

runBackup().catch((err) => {
  console.error('Backup failed:', err);
  process.exit(1);
});
