import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';

let mongoServer = null;

export async function connectTestDB() {
  if (mongoose.connection.readyState === 1) return;

  const localUri = process.env.MONGODB_URI;
  if (localUri && !process.env.FORCE_MEMORY_SERVER) {
    try {
      await mongoose.connect(localUri, { serverSelectionTimeoutMS: 1500 });
      return;
    } catch {
      await mongoose.disconnect().catch(() => {});
    }
  }

  mongoServer = await MongoMemoryServer.create();
  const uri = mongoServer.getUri();
  await mongoose.connect(uri);
}

export async function clearTestDB() {
  const collections = mongoose.connection.collections;
  for (const key of Object.keys(collections)) {
    await collections[key].deleteMany({});
  }
}

export async function disconnectTestDB() {
  await mongoose.disconnect().catch(() => {});
  if (mongoServer) {
    await mongoServer.stop();
    mongoServer = null;
  }
}
