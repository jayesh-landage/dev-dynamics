import crypto from 'node:crypto';
import { ZipArchive } from 'archiver';
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { File } from '../models/File.js';
import { Room } from '../models/Room.js';
import { Snapshot } from '../models/Snapshot.js';
import { ApiError } from '../utils/ApiError.js';
import { logger } from '../utils/logger.js';
import * as activityService from './activity.service.js';
import * as chatService from './chat.service.js';
import * as debugService from './debug/debug.service.js';
import * as ragIndexer from './rag/indexer.js';
import { getIO, getRoomChannel } from './socketServer.js';
import * as docManager from './yjs/docManager.js';

const CREATOR_FIELDS = '_id name avatar color';

// Map<roomId, { timer: NodeJS.Timeout, dirty: boolean }>
const autoSnapshotState = new Map();

function computeContentHash(files) {
  const hash = crypto.createHash('sha256');
  const sorted = [...files].sort((a, b) => a.path.localeCompare(b.path));
  for (const f of sorted) {
    hash.update(`${f.path}|${f.type}|${f.content || ''}\n`);
  }
  return hash.digest('hex');
}

function formatSnapshotSummary(doc) {
  const creator =
    doc.createdBy && typeof doc.createdBy === 'object' && doc.createdBy._id
      ? {
          _id: doc.createdBy._id.toString(),
          name: doc.createdBy.name,
          avatar: doc.createdBy.avatar || '',
          color: doc.createdBy.color,
        }
      : null;

  return {
    _id: doc._id.toString(),
    roomId: doc.roomId,
    label: doc.label,
    kind: doc.kind,
    createdBy: creator,
    totalBytes: doc.totalBytes,
    fileCount: doc.fileCount,
    createdAt: doc.createdAt,
  };
}

/**
 * Computes minimal common prefix/suffix diff and applies it to a Y.Text
 * so collaborator cursors and RelativePositions remain stable.
 */
function applyMinimalDiffToYText(yText, nextContent) {
  const prev = yText.toString();
  if (prev === nextContent) return;

  let prefix = 0;
  const minLen = Math.min(prev.length, nextContent.length);
  while (prefix < minLen && prev.charCodeAt(prefix) === nextContent.charCodeAt(prefix)) {
    prefix += 1;
  }

  let prevEnd = prev.length;
  let nextEnd = nextContent.length;
  while (
    prevEnd > prefix &&
    nextEnd > prefix &&
    prev.charCodeAt(prevEnd - 1) === nextContent.charCodeAt(nextEnd - 1)
  ) {
    prevEnd -= 1;
    nextEnd -= 1;
  }

  const deleteLen = prevEnd - prefix;
  const insertText = nextContent.slice(prefix, nextEnd);

  if (deleteLen > 0) {
    yText.delete(prefix, deleteLen);
  }
  if (insertText.length > 0) {
    yText.insert(prefix, insertText);
  }
}

async function pruneOldSnapshots(roomId) {
  const total = await Snapshot.countDocuments({ roomId });
  const excess = total - env.SNAPSHOT_MAX_PER_ROOM;
  if (excess <= 0) return;

  const all = await Snapshot.find({ roomId })
    .sort({ createdAt: -1 })
    .select('_id kind createdAt')
    .lean();

  // Never delete the newest 5 snapshots
  const candidates = all.slice(5).reverse(); // oldest first
  const toDelete = [];

  for (const kind of ['auto', 'manual', 'pre-restore']) {
    for (const c of candidates) {
      if (toDelete.length >= excess) break;
      if (c.kind === kind) toDelete.push(c._id);
    }
    if (toDelete.length >= excess) break;
  }

  if (toDelete.length > 0) {
    await Snapshot.deleteMany({ _id: { $in: toDelete } });
  }
}

/**
 * Creates a snapshot of the room's current files after flushing Yjs state.
 */
export async function createSnapshot(roomId, user, { label, kind = 'manual' } = {}) {
  await docManager.flushRoomIfLoaded(roomId);

  const files = await File.find({ roomId }).sort({ path: 1 }).lean();
  const snapshotFiles = files.map((f) => ({
    path: f.path,
    name: f.name,
    type: f.type,
    language: f.language || 'plaintext',
    content: f.type === 'file' ? f.content || '' : '',
  }));

  const totalBytes = snapshotFiles.reduce(
    (sum, f) => sum + Buffer.byteLength(f.content || '', 'utf8'),
    0
  );
  if (totalBytes > env.SNAPSHOT_MAX_BYTES) {
    throw new ApiError(
      413,
      `Project size (${totalBytes} bytes) exceeds snapshot limit (${env.SNAPSHOT_MAX_BYTES} bytes)`
    );
  }

  const contentHash = computeContentHash(snapshotFiles);

  if (kind === 'auto') {
    const latest = await Snapshot.findOne({ roomId }).sort({ createdAt: -1 }).select('contentHash').lean();
    if (latest?.contentHash === contentHash) {
      return null;
    }
  }

  const defaultLabel =
    kind === 'auto'
      ? `Auto-save ${new Date().toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit' })}`
      : kind === 'pre-restore'
      ? 'Pre-restore backup'
      : `Snapshot ${new Date().toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit' })}`;

  const created = await Snapshot.create({
    roomId,
    createdBy: user?._id || null,
    label: (label && label.trim()) || defaultLabel,
    kind,
    files: snapshotFiles,
    totalBytes,
    fileCount: snapshotFiles.filter((f) => f.type === 'file').length,
    contentHash,
  });

  await pruneOldSnapshots(roomId);
  await Room.updateOne({ roomId }, { $set: { updatedAt: new Date() } }).catch(() => {});

  if (created.createdBy) {
    await created.populate('createdBy', CREATOR_FIELDS);
  }
  const summary = formatSnapshotSummary(created);

  const io = getIO();
  if (io) {
    io.to(getRoomChannel(roomId)).emit('snapshot:created', {
      roomId,
      snapshot: summary,
      user: summary.createdBy,
    });
  }

  if (kind === 'manual' && user) {
    await chatService.createSystemMessage(
      roomId,
      `${user.name} saved snapshot "${summary.label}"`
    );
    await activityService.logActivity(roomId, user._id.toString(), 'snapshot.created', {
      snapshotId: summary._id,
      label: summary.label,
      kind,
    });
  }

  const st = autoSnapshotState.get(roomId);
  if (st) st.dirty = false;

  return summary;
}

export async function listSnapshots(roomId) {
  const docs = await Snapshot.find({ roomId })
    .sort({ createdAt: -1 })
    .select('-files')
    .populate('createdBy', CREATOR_FIELDS)
    .lean();

  return docs.map(formatSnapshotSummary);
}

export async function getSnapshot(roomId, snapshotId) {
  if (!mongoose.Types.ObjectId.isValid(snapshotId)) {
    throw new ApiError(400, 'Invalid snapshot ID');
  }
  const doc = await Snapshot.findOne({ _id: snapshotId, roomId })
    .populate('createdBy', CREATOR_FIELDS)
    .lean();
  if (!doc) {
    throw new ApiError(404, 'Snapshot not found');
  }
  return {
    ...formatSnapshotSummary(doc),
    files: doc.files || [],
  };
}

export async function downloadSnapshotZip(roomId, snapshotId, res) {
  const snapshot = await getSnapshot(roomId, snapshotId);
  const safeName = snapshot.label.replace(/[^a-zA-Z0-9_-]+/g, '_') || 'snapshot';

  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', `attachment; filename="${safeName}.zip"`);

  const archive = new ZipArchive({ zlib: { level: 6 } });
  archive.on('error', (err) => {
    logger.error({ roomId, snapshotId, err: err?.message }, 'Snapshot ZIP archive error');
    if (!res.headersSent) res.status(500).end();
  });
  archive.pipe(res);

  for (const item of snapshot.files) {
    if (item.type === 'folder') {
      archive.append('', { name: `${item.path.replace(/\/+$/, '')}/` });
    } else {
      archive.append(item.content || '', { name: item.path });
    }
  }
  await archive.finalize();
}

/**
 * Restores a snapshot into the live Y.Doc (after saving a pre-restore backup).
 */
export async function restoreSnapshot(room, user, snapshotId, { mode = 'replace', paths = [] }) {
  const roomId = room.roomId;
  const snapshot = await getSnapshot(roomId, snapshotId);

  const selectedPathsSet =
    mode === 'files' ? new Set(paths.map((p) => p.trim()).filter(Boolean)) : null;

  if (mode === 'files' && (!selectedPathsSet || selectedPathsSet.size === 0)) {
    throw new ApiError(400, 'Select at least one file path to restore');
  }

  // 1. Save pre-restore backup first so restore is always undoable
  await createSnapshot(roomId, user, {
    label: `Before restoring "${snapshot.label.slice(0, 50)}"`,
    kind: 'pre-restore',
  });

  // 2. Load live Y.Doc
  const entry = await docManager.getOrLoadDoc(roomId);
  const existingFiles = await File.find({ roomId }).lean();
  const existingByPath = new Map(existingFiles.map((f) => [f.path, f]));

  const itemsToRestore =
    mode === 'replace'
      ? snapshot.files
      : snapshot.files.filter((f) => selectedPathsSet.has(f.path));

  // Ensure folders exist in topological order (shallowest first)
  const sortedItems = [...itemsToRestore].sort(
    (a, b) => a.path.split('/').length - b.path.split('/').length
  );

  // Also ensure parent folders exist when restoring a nested file in "files" mode
  const ensuredFolders = new Map();
  for (const [p, doc] of existingByPath.entries()) {
    if (doc.type === 'folder') ensuredFolders.set(p, doc._id);
  }

  async function ensureParentFolder(filePath) {
    const parts = filePath.split('/');
    if (parts.length <= 1) return null;
    let currPath = '';
    let parentId = null;
    for (let i = 0; i < parts.length - 1; i++) {
      currPath = currPath ? `${currPath}/${parts[i]}` : parts[i];
      if (ensuredFolders.has(currPath)) {
        parentId = ensuredFolders.get(currPath);
      } else {
        const folderDoc = await File.create({
          roomId,
          type: 'folder',
          parentId,
          name: parts[i],
          path: currPath,
          language: 'plaintext',
          content: '',
        });
        ensuredFolders.set(currPath, folderDoc._id);
        existingByPath.set(currPath, folderDoc.toObject());
        parentId = folderDoc._id;
      }
    }
    return parentId;
  }

  const restoredDocs = [];
  for (const item of sortedItems) {
    const parentId = await ensureParentFolder(item.path);
    const existing = existingByPath.get(item.path);

    if (item.type === 'folder') {
      if (!existing) {
        const created = await File.create({
          roomId,
          type: 'folder',
          parentId,
          name: item.name,
          path: item.path,
          language: 'plaintext',
          content: '',
        });
        ensuredFolders.set(item.path, created._id);
        existingByPath.set(item.path, created.toObject());
      }
    } else if (existing && existing.type === 'file') {
      restoredDocs.push({ fileId: existing._id.toString(), content: item.content || '', path: item.path });
    } else {
      const created = await File.create({
        roomId,
        type: 'file',
        parentId,
        name: item.name,
        path: item.path,
        language: item.language || 'plaintext',
        content: item.content || '',
      });
      restoredDocs.push({ fileId: created._id.toString(), content: item.content || '', path: item.path });
    }
  }

  const deletedFileIds = [];
  const deletedDocIds = [];
  if (mode === 'replace') {
    const targetPaths = new Set(snapshot.files.map((f) => f.path));
    for (const ex of existingFiles) {
      if (!targetPaths.has(ex.path)) {
        deletedDocIds.push(ex._id);
        if (ex.type === 'file') deletedFileIds.push(ex._id.toString());
      }
    }
    if (deletedDocIds.length > 0) {
      await File.deleteMany({ roomId, _id: { $in: deletedDocIds } });
    }
  }

  // 3. Apply all text edits & deletions inside ONE Y.Doc transaction
  entry.doc.transact(() => {
    const metaMap = entry.doc.getMap('meta');
    const bpMap = entry.doc.getMap('breakpoints');

    for (const item of restoredDocs) {
      const yText = entry.doc.getText(`file:${item.fileId}`);
      applyMinimalDiffToYText(yText, item.content);
      metaMap.set(`seeded:${item.fileId}`, true);
    }

    for (const delId of deletedFileIds) {
      const yText = entry.doc.getText(`file:${delId}`);
      if (yText.length > 0) yText.delete(0, yText.length);
      metaMap.delete(`seeded:${delId}`);
      for (const [bpId, bp] of bpMap.entries()) {
        if (bp?.fileId === delId) bpMap.delete(bpId);
      }
    }
  }, 'snapshot-restore');

  await docManager.flushRoomIfLoaded(roomId);

  // Clean RAG & re-index changed files
  if (deletedFileIds.length > 0) {
    ragIndexer.handleFilesDeleted(roomId, deletedFileIds);
  }
  for (const item of restoredDocs) {
    ragIndexer.scheduleIndexFile(roomId, item.fileId);
  }

  // End any active debug session cleanly
  debugService.handleRoomRestored?.(roomId);

  const io = getIO();
  if (io) {
    io.to(getRoomChannel(roomId)).emit('files:changed', {
      roomId,
      action: 'restored',
      actorId: user._id.toString(),
      actorName: user.name,
    });
    io.to(getRoomChannel(roomId)).emit('snapshot:restored', {
      roomId,
      snapshot: { _id: snapshot._id, label: snapshot.label, kind: snapshot.kind },
      user: { _id: user._id.toString(), name: user.name },
    });
  }

  await chatService.createSystemMessage(roomId, `${user.name} restored "${snapshot.label}"`);
  await activityService.logActivity(roomId, user._id.toString(), 'snapshot.restored', {
    snapshotId: snapshot._id,
    label: snapshot.label,
    mode,
  });

  return { restoredCount: restoredDocs.length, deletedCount: deletedFileIds.length };
}

export async function deleteSnapshot(room, user, snapshotId) {
  const snap = await getSnapshot(room.roomId, snapshotId);
  const userId = user._id.toString();
  const isOwner = room.ownerId.toString() === userId;
  const isCreator = snap.createdBy?._id === userId;

  if (!isOwner && !isCreator) {
    throw new ApiError(403, 'Only the room owner or snapshot creator can delete this snapshot');
  }
  await Snapshot.deleteOne({ _id: snapshotId, roomId: room.roomId });
}

export async function deleteRoomSnapshots(roomId) {
  clearAutoSnapshotTimer(roomId);
  await Snapshot.deleteMany({ roomId });
}

/**
 * Marks a room as having edits since its last snapshot and ensures the auto-snapshot timer is armed.
 */
export function markRoomEdited(roomId) {
  let state = autoSnapshotState.get(roomId);
  if (!state) {
    const intervalMs = env.SNAPSHOT_AUTO_INTERVAL_MIN * 60 * 1000;
    const timer = setInterval(async () => {
      const curr = autoSnapshotState.get(roomId);
      if (!curr || !curr.dirty) return;
      try {
        await createSnapshot(roomId, null, { kind: 'auto' });
      } catch (err) {
        logger.warn({ roomId, err: err?.message }, 'Auto-snapshot failed');
      }
    }, intervalMs);

    state = { timer, dirty: true };
    autoSnapshotState.set(roomId, state);
  } else {
    state.dirty = true;
  }
}

export function clearAutoSnapshotTimer(roomId) {
  const state = autoSnapshotState.get(roomId);
  if (state) {
    clearInterval(state.timer);
    autoSnapshotState.delete(roomId);
  }
}

export async function flushAutoSnapshotIfDirty(roomId) {
  const state = autoSnapshotState.get(roomId);
  if (state?.dirty) {
    try {
      await createSnapshot(roomId, null, { kind: 'auto' });
    } catch {
      // non-fatal
    }
  }
  clearAutoSnapshotTimer(roomId);
}

export async function flushAllPendingAutoSnapshots() {
  for (const roomId of [...autoSnapshotState.keys()]) {
    await flushAutoSnapshotIfDirty(roomId);
  }
}
