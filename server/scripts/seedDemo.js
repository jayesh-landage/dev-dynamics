import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import * as Y from 'yjs';
import { connectDB } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import { File } from '../src/models/File.js';
import { Message } from '../src/models/Message.js';
import { Room } from '../src/models/Room.js';
import { RoomDoc } from '../src/models/RoomDoc.js';
import { Snapshot } from '../src/models/Snapshot.js';
import { User } from '../src/models/User.js';
import { indexRoom } from '../src/services/rag/indexer.js';

const DEMO_ROOM_ID = 'demo-calc';

async function upsertDemoUser({ name, email, password, color }) {
  let user = await User.findOne({ email });
  if (!user) {
    const passwordHash = await bcrypt.hash(password, 12);
    user = await User.create({ name, email, passwordHash, color });
  }
  return user;
}

async function seedDemo() {
  if (env.NODE_ENV === 'production' && !env.DEMO_MODE) {
    console.error('Refusing to run seedDemo in production without DEMO_MODE=true');
    process.exit(1);
  }

  await connectDB();

  try {
    const owner = await upsertDemoUser({
      name: 'Ada Lovelace',
      email: 'demo.owner@devdynamics.dev',
      password: 'DemoPass123',
      color: '#6366f1',
    });

    const dev = await upsertDemoUser({
      name: 'Ravi Kumar',
      email: 'demo.dev@devdynamics.dev',
      password: 'DemoPass123',
      color: '#10b981',
    });

    let room = await Room.findOne({ roomId: DEMO_ROOM_ID });
    if (!room) {
      room = await Room.create({
        roomId: DEMO_ROOM_ID,
        name: 'Order Calculator Demo',
        description: 'Multi-file JS demo with a planted discount bug for debugging & AI fix.',
        ownerId: owner._id,
        language: 'javascript',
        isPrivate: false,
        members: [
          { userId: owner._id, role: 'owner' },
          { userId: dev._id, role: 'editor' },
        ],
      });
    }

    const demoFiles = [
      {
        path: 'src',
        name: 'src',
        type: 'folder',
        parentPath: null,
        language: 'plaintext',
        content: '',
      },
      {
        path: 'src/calculator.js',
        name: 'calculator.js',
        type: 'file',
        parentPath: 'src',
        language: 'javascript',
        content:
          '// Intentional bug: discount is added instead of subtracted!\nfunction applyDiscount(price, discountPercent) {\n  const discountAmount = price * (discountPercent / 100);\n  return price + discountAmount;\n}\n',
      },
      {
        path: 'src/index.js',
        name: 'index.js',
        type: 'file',
        parentPath: 'src',
        language: 'javascript',
        content:
          'function applyDiscount(price, discountPercent) {\n  const discountAmount = price * (discountPercent / 100);\n  return price + discountAmount;\n}\n\nconst total = applyDiscount(100, 20);\nconsole.log("Expected 80, got:", total);\nif (total !== 80) {\n  throw new Error("Discount calculation bug: expected 80 but got " + total);\n}\n',
      },
    ];

    // Idempotent file creation
    const folderMap = new Map();
    const fileDocs = [];
    for (const item of demoFiles) {
      const parentId = item.parentPath ? folderMap.get(item.parentPath) || null : null;
      let doc = await File.findOne({ roomId: DEMO_ROOM_ID, path: item.path });
      if (!doc) {
        doc = await File.create({
          roomId: DEMO_ROOM_ID,
          type: item.type,
          parentId,
          name: item.name,
          path: item.path,
          language: item.language,
          content: item.content,
        });
      }
      if (item.type === 'folder') folderMap.set(item.path, doc._id);
      fileDocs.push(doc);
    }

    // Seed Y.Doc state if missing
    const existingDoc = await RoomDoc.findOne({ roomId: DEMO_ROOM_ID });
    if (!existingDoc) {
      const ydoc = new Y.Doc();
      const meta = ydoc.getMap('meta');
      for (const f of fileDocs) {
        if (f.type === 'file') {
          ydoc.getText(`file:${f._id}`).insert(0, f.content || '');
          meta.set(`seeded:${f._id}`, true);
        }
      }
      await RoomDoc.create({
        roomId: DEMO_ROOM_ID,
        state: Buffer.from(Y.encodeStateAsUpdate(ydoc)),
      });
    }

    // Seed initial chat messages if empty
    const msgCount = await Message.countDocuments({ roomId: DEMO_ROOM_ID });
    if (msgCount === 0) {
      await Message.create([
        {
          roomId: DEMO_ROOM_ID,
          userId: owner._id,
          type: 'text',
          text: 'Hey Ravi! The discount test in src/index.js is failing. Can you take a look?',
        },
        {
          roomId: DEMO_ROOM_ID,
          userId: dev._id,
          type: 'text',
          text: 'Sure — let us run it and step through applyDiscount in the debugger.',
        },
      ]);
    }

    // Seed one snapshot if empty
    const snapCount = await Snapshot.countDocuments({ roomId: DEMO_ROOM_ID });
    if (snapCount === 0) {
      const snapshotFiles = fileDocs.map((f) => ({
        path: f.path,
        name: f.name,
        type: f.type,
        language: f.language,
        content: f.content || '',
      }));
      const totalBytes = snapshotFiles.reduce(
        (acc, f) => acc + Buffer.byteLength(f.content, 'utf8'),
        0
      );
      await Snapshot.create({
        roomId: DEMO_ROOM_ID,
        createdBy: owner._id,
        label: 'Initial buggy baseline',
        kind: 'manual',
        files: snapshotFiles,
        totalBytes,
        fileCount: snapshotFiles.filter((f) => f.type === 'file').length,
        contentHash: crypto.createHash('sha256').update(JSON.stringify(snapshotFiles)).digest('hex'),
      });
    }

    // Index room for RAG
    await indexRoom(DEMO_ROOM_ID, { force: true });

    console.log('Demo seed complete!');
    console.log(`- Room: ${DEMO_ROOM_ID} ("Order Calculator Demo")`);
    console.log('- Owner: demo.owner@devdynamics.dev / DemoPass123');
    console.log('- Editor: demo.dev@devdynamics.dev / DemoPass123');
  } finally {
    await mongoose.disconnect();
  }
}

seedDemo().catch((err) => {
  console.error('Demo seed failed:', err);
  process.exit(1);
});
