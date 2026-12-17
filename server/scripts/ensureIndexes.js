import { Activity } from '../src/models/Activity.js';
import { AIConversation } from '../src/models/AIConversation.js';
import { AIMessage } from '../src/models/AIMessage.js';
import { File } from '../src/models/File.js';
import { Message } from '../src/models/Message.js';
import { RagIndex } from '../src/models/RagIndex.js';
import { Room } from '../src/models/Room.js';
import { RoomDoc } from '../src/models/RoomDoc.js';
import { Run } from '../src/models/Run.js';
import { Snapshot } from '../src/models/Snapshot.js';
import { User } from '../src/models/User.js';
import { logger } from '../src/utils/logger.js';

const MODELS = [
  User,
  Room,
  File,
  RoomDoc,
  Message,
  Run,
  RagIndex,
  AIConversation,
  AIMessage,
  Snapshot,
  Activity,
];

export async function ensureIndexes() {
  for (const Model of MODELS) {
    await Model.syncIndexes();
  }
  logger.info({ models: MODELS.length }, 'MongoDB indexes verified');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  import('../src/config/db.js').then(async ({ connectDB }) => {
    const mongoose = (await import('mongoose')).default;
    await connectDB();
    await ensureIndexes();
    await mongoose.connection.close();
  });
}
