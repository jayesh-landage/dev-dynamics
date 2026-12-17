import mongoose from 'mongoose';
import { logger } from '../utils/logger.js';
import { env } from './env.js';

/**
 * Establishes connection to MongoDB using the validated MONGODB_URI.
 * Exits the process on initial connection failure.
 * @returns {Promise<typeof mongoose>}
 */
export async function connectDB() {
  try {
    const conn = await mongoose.connect(env.MONGODB_URI);
    logger.info({ host: conn.connection.host }, 'MongoDB connected');
    return conn;
  } catch (error) {
    logger.error({ err: error.message }, 'MongoDB connection error');
    process.exit(1);
  }
}

