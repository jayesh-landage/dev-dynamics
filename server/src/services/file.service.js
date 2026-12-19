import { ZipArchive } from 'archiver';
import mongoose from 'mongoose';
import { File } from '../models/File.js';
import { RoomDoc } from '../models/RoomDoc.js';
import { ApiError } from '../utils/ApiError.js';
import * as activityService from './activity.service.js';
import * as ragIndexer from './rag/indexer.js';
import { getIO, getRoomChannel } from './socketServer.js';
import * as docManager from './yjs/docManager.js';

const MAX_NESTING_DEPTH = 6;
const MAX_ITEMS_PER_ROOM = 200;

const EXTENSION_LANGUAGE_MAP = {
  js: 'javascript',
  jsx: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  ts: 'typescript',
  tsx: 'typescript',
  py: 'python',
  cpp: 'cpp',
  cc: 'cpp',
  cxx: 'cpp',
  hpp: 'cpp',
  c: 'c',
  h: 'c',
  java: 'java',
  go: 'go',
  rs: 'rust',
  php: 'php',
  rb: 'ruby',
  json: 'json',
  md: 'markdown',
  html: 'html',
  htm: 'html',
  css: 'css',
  yml: 'yaml',
  yaml: 'yaml',
};

const STARTER_TEMPLATES = {
  javascript: {
    name: 'main.js',
    path: 'main.js',
    content: 'console.log("Hello, DevDynamics!");\n',
  },
  typescript: {
    name: 'main.ts',
    path: 'main.ts',
    content: 'const message: string = "Hello, DevDynamics!";\nconsole.log(message);\n',
  },
  python: {
    name: 'main.py',
    path: 'main.py',
    content: 'print("Hello, DevDynamics!")\n',
  },
  cpp: {
    name: 'main.cpp',
    path: 'main.cpp',
    content:
      '#include <iostream>\n\nint main() {\n    std::cout << "Hello, DevDynamics!" << std::endl;\n    return 0;\n}\n',
  },
  c: {
    name: 'main.c',
    path: 'main.c',
    content:
      '#include <stdio.h>\n\nint main(void) {\n    printf("Hello, DevDynamics!\\n");\n    return 0;\n}\n',
  },
  java: {
    name: 'Main.java',
    path: 'Main.java',
    content:
      'public class Main {\n    public static void main(String[] args) {\n        System.out.println("Hello, DevDynamics!");\n    }\n}\n',
  },
  go: {
    name: 'main.go',
    path: 'main.go',
    content:
      'package main\n\nimport "fmt"\n\nfunc main() {\n\tfmt.Println("Hello, DevDynamics!")\n}\n',
  },
  rust: {
    name: 'main.rs',
    path: 'main.rs',
    content: 'fn main() {\n    println!("Hello, DevDynamics!");\n}\n',
  },
  php: {
    name: 'main.php',
    path: 'main.php',
    content: '<?php\necho "Hello, DevDynamics!\\n";\n',
  },
  ruby: {
    name: 'main.rb',
    path: 'main.rb',
    content: 'puts "Hello, DevDynamics!"\n',
  },
};

/**
 * Detects editor language from a filename extension.
 * @param {string} filename
 * @param {string} [fallback='plaintext']
 * @returns {string}
 */
export function detectLanguageFromName(filename, fallback = 'plaintext') {
  const parts = filename.split('.');
  if (parts.length < 2) return fallback;
  const ext = parts.pop().toLowerCase();
  return EXTENSION_LANGUAGE_MAP[ext] || fallback;
}

/**
 * Returns starter template metadata for a room's default language.
 * @param {string} language
 * @returns {{ name: string, path: string, content: string }}
 */
export function getStarterTemplate(language) {
  return STARTER_TEMPLATES[language] || STARTER_TEMPLATES.javascript;
}

/**
 * Formats a File document into the public tree item shape.
 * @param {import('mongoose').Document|object} fileDoc
 * @returns {{ _id: string, name: string, path: string, type: 'file'|'folder', parentId: string|null, language: string, updatedAt: Date }}
 */
function formatFileItem(fileDoc) {
  return {
    _id: fileDoc._id.toString(),
    name: fileDoc.name,
    path: fileDoc.path,
    type: fileDoc.type || 'file',
    parentId: fileDoc.parentId ? fileDoc.parentId.toString() : null,
    language: fileDoc.language,
    updatedAt: fileDoc.updatedAt,
  };
}

/**
 * Idempotent startup migration ensuring legacy Step 3 files have type and parentId set.
 * @returns {Promise<void>}
 */
export async function migrateLegacyFiles() {
  await File.updateMany(
    { $or: [{ type: { $exists: false } }, { parentId: { $exists: false } }] },
    { $set: { type: 'file', parentId: null } }
  );
}

/**
 * Creates the default starter file for a newly created room idempotently.
 * @param {string} roomId
 * @param {string} [language='javascript']
 * @returns {Promise<object>}
 */
export async function createDefaultFile(roomId, language = 'javascript') {
  const template = getStarterTemplate(language);
  const file = await File.findOneAndUpdate(
    { roomId, path: template.path },
    {
      $setOnInsert: {
        roomId,
        type: 'file',
        parentId: null,
        name: template.name,
        path: template.path,
        language,
        content: template.content,
      },
    },
    { upsert: true, returnDocument: 'after' }
  );

  return formatFileItem(file);
}

/**
 * Lists all files and folders in a room as a flat array for client tree assembly.
 * Lazily creates the default file only if the room has neither files nor a RoomDoc yet.
 * @param {string} roomId
 * @param {string} [roomLanguage='javascript']
 * @returns {Promise<Array<object>>}
 */
export async function listRoomFiles(roomId, roomLanguage = 'javascript') {
  const files = await File.find({ roomId })
    .select('_id name path type parentId language updatedAt')
    .lean();

  if (files.length === 0) {
    const hasDoc = await RoomDoc.exists({ roomId });
    if (!hasDoc) {
      const defaultFile = await createDefaultFile(roomId, roomLanguage);
      return [defaultFile];
    }
    return [];
  }

  return files.map(formatFileItem);
}

function getDepthOfItem(parentId, byId) {
  let depth = 1;
  let currId = parentId ? String(parentId) : null;
  const visited = new Set();

  while (currId) {
    if (visited.has(currId)) break;
    visited.add(currId);
    const parent = byId.get(currId);
    if (!parent) break;
    depth += 1;
    currId = parent.parentId ? parent.parentId.toString() : null;
  }

  return depth;
}

function collectDescendants(rootId, allFiles) {
  const childrenByParent = new Map();
  for (const item of allFiles) {
    const pId = item.parentId ? item.parentId.toString() : null;
    if (!childrenByParent.has(pId)) childrenByParent.set(pId, []);
    childrenByParent.get(pId).push(item);
  }

  const descendants = [];
  const queue = [{ id: String(rootId), relDepth: 0 }];
  let maxRelDepth = 0;

  while (queue.length > 0) {
    const { id, relDepth } = queue.shift();
    if (relDepth > maxRelDepth) maxRelDepth = relDepth;

    for (const child of childrenByParent.get(id) || []) {
      descendants.push(child);
      queue.push({ id: child._id.toString(), relDepth: relDepth + 1 });
    }
  }

  return { descendants, maxRelDepth };
}

/**
 * Creates a file or folder inside a room, enforcing depth/count limits and uniqueness.
 * @param {string} roomId
 * @param {import('mongoose').Document} actor
 * @param {{ name: string, type: 'file'|'folder', parentId?: string|null }} input
 * @returns {Promise<object>}
 */
export async function createFileItem(roomId, actor, { name, type, parentId = null }) {
  const allFiles = await File.find({ roomId }).lean();
  if (allFiles.length >= MAX_ITEMS_PER_ROOM) {
    throw new ApiError(400, `Room item limit (${MAX_ITEMS_PER_ROOM}) reached`);
  }

  const byId = new Map(allFiles.map((f) => [f._id.toString(), f]));
  let parent = null;

  if (parentId) {
    if (!mongoose.Types.ObjectId.isValid(parentId)) {
      throw new ApiError(400, 'Invalid parent folder ID');
    }
    parent = byId.get(parentId);
    if (!parent) {
      throw new ApiError(404, 'Parent folder not found');
    }
    if (parent.type !== 'folder') {
      throw new ApiError(400, 'Parent item must be a folder');
    }
  }

  const depth = getDepthOfItem(parentId, byId);
  if (depth > MAX_NESTING_DEPTH) {
    throw new ApiError(400, `Maximum folder nesting depth (${MAX_NESTING_DEPTH}) exceeded`);
  }

  const normalizedParentId = parentId ? String(parentId) : null;
  const duplicate = allFiles.some(
    (item) =>
      (item.parentId ? item.parentId.toString() : null) === normalizedParentId &&
      item.name.toLowerCase() === name.toLowerCase()
  );
  if (duplicate) {
    throw new ApiError(409, `An item named "${name}" already exists in this folder`);
  }

  const path = parent ? `${parent.path}/${name}` : name;
  const language = type === 'file' ? detectLanguageFromName(name) : 'plaintext';

  const created = await File.create({
    roomId,
    type,
    parentId: normalizedParentId,
    name,
    path,
    language,
    content: '',
  });

  const formatted = formatFileItem(created);
  const io = getIO();
  if (io) {
    io.to(getRoomChannel(roomId)).emit('files:changed', {
      roomId,
      action: 'created',
      item: formatted,
      actorId: actor._id.toString(),
      actorName: actor.name,
    });
  }

  await activityService.logActivity(roomId, actor._id.toString(), 'file.created', {
    fileId: formatted._id,
    path: formatted.path,
    itemType: formatted.type,
  });

  return formatted;
}

/**
 * Renames and/or moves a file or folder, recomputing paths for the item and all descendants.
 * @param {string} roomId
 * @param {string} fileId
 * @param {import('mongoose').Document} actor
 * @param {{ name?: string, parentId?: string|null }} updates
 * @returns {Promise<object>}
 */
export async function updateFileItem(roomId, fileId, actor, updates) {
  if (!mongoose.Types.ObjectId.isValid(fileId)) {
    throw new ApiError(400, 'Invalid file ID');
  }

  const allFiles = await File.find({ roomId }).lean();
  const byId = new Map(allFiles.map((f) => [f._id.toString(), f]));
  const target = byId.get(fileId);

  if (!target) {
    throw new ApiError(404, 'File or folder not found');
  }

  const newName = updates.name !== undefined ? updates.name : target.name;
  const hasParentChange = updates.parentId !== undefined;
  const newParentId = hasParentChange
    ? updates.parentId
      ? String(updates.parentId)
      : null
    : target.parentId
      ? target.parentId.toString()
      : null;

  const { descendants, maxRelDepth } =
    target.type === 'folder'
      ? collectDescendants(fileId, allFiles)
      : { descendants: [], maxRelDepth: 0 };

  if (newParentId) {
    if (!mongoose.Types.ObjectId.isValid(newParentId)) {
      throw new ApiError(400, 'Invalid destination folder ID');
    }
    if (newParentId === fileId || descendants.some((d) => d._id.toString() === newParentId)) {
      throw new ApiError(400, 'Cannot move a folder into itself or its descendants');
    }
    const destParent = byId.get(newParentId);
    if (!destParent) {
      throw new ApiError(404, 'Destination folder not found');
    }
    if (destParent.type !== 'folder') {
      throw new ApiError(400, 'Destination must be a folder');
    }
  }

  const newBaseDepth = getDepthOfItem(newParentId, byId);
  if (newBaseDepth + maxRelDepth > MAX_NESTING_DEPTH) {
    throw new ApiError(400, `Maximum folder nesting depth (${MAX_NESTING_DEPTH}) exceeded`);
  }

  const collision = allFiles.some(
    (item) =>
      item._id.toString() !== fileId &&
      (item.parentId ? item.parentId.toString() : null) === newParentId &&
      item.name.toLowerCase() === newName.toLowerCase()
  );
  if (collision) {
    throw new ApiError(409, `An item named "${newName}" already exists in the target folder`);
  }

  const parentObj = newParentId ? byId.get(newParentId) : null;
  const newPath = parentObj ? `${parentObj.path}/${newName}` : newName;
  const oldPrefix = `${target.path}/`;
  const newLanguage =
    target.type === 'file' ? detectLanguageFromName(newName, target.language) : 'plaintext';

  const bulkOps = [
    {
      updateOne: {
        filter: { _id: target._id, roomId },
        update: {
          $set: {
            name: newName,
            parentId: newParentId,
            path: newPath,
            language: newLanguage,
          },
        },
      },
    },
  ];

  for (const desc of descendants) {
    const suffix = desc.path.startsWith(oldPrefix) ? desc.path.slice(oldPrefix.length) : desc.name;
    bulkOps.push({
      updateOne: {
        filter: { _id: desc._id, roomId },
        update: { $set: { path: `${newPath}/${suffix}` } },
      },
    });
  }

  await File.bulkWrite(bulkOps);

  const updatedDoc = await File.findById(target._id)
    .select('_id name path type parentId language updatedAt')
    .lean();
  const formatted = formatFileItem(updatedDoc);

  const ragUpdatedFiles = [];
  if (target.type === 'file') {
    ragUpdatedFiles.push({
      _id: target._id,
      path: newPath,
      language: newLanguage,
    });
  }
  for (const desc of descendants) {
    if (desc.type === 'file') {
      const suffix = desc.path.startsWith(oldPrefix) ? desc.path.slice(oldPrefix.length) : desc.name;
      ragUpdatedFiles.push({
        _id: desc._id,
        path: `${newPath}/${suffix}`,
        language: desc.language,
      });
    }
  }
  if (ragUpdatedFiles.length > 0) {
    ragIndexer.handleFilesRenamedOrMoved(roomId, ragUpdatedFiles);
  }

  const isMoved =
    (target.parentId ? target.parentId.toString() : null) !== newParentId;
  const action = isMoved && updates.name === undefined ? 'moved' : 'renamed';

  const io = getIO();
  if (io) {
    io.to(getRoomChannel(roomId)).emit('files:changed', {
      roomId,
      action,
      item: formatted,
      actorId: actor._id.toString(),
      actorName: actor.name,
    });
  }

  await activityService.logActivity(
    roomId,
    actor._id.toString(),
    action === 'moved' ? 'file.moved' : 'file.renamed',
    {
      fileId: formatted._id,
      oldPath: target.path,
      path: formatted.path,
    }
  );

  return formatted;
}

/**
 * Deletes a file or folder (recursively with all descendants) and clears live Y.Text entries.
 * @param {string} roomId
 * @param {string} fileId
 * @param {import('mongoose').Document} actor
 * @returns {Promise<{ deletedIds: string[] }>}
 */
export async function deleteFileItem(roomId, fileId, actor) {
  if (!mongoose.Types.ObjectId.isValid(fileId)) {
    throw new ApiError(400, 'Invalid file ID');
  }

  const allFiles = await File.find({ roomId }).lean();
  const target = allFiles.find((f) => f._id.toString() === fileId);
  if (!target) {
    throw new ApiError(404, 'File or folder not found');
  }

  const { descendants } =
    target.type === 'folder' ? collectDescendants(fileId, allFiles) : { descendants: [] };

  const toDelete = [target, ...descendants];
  const deletedIds = toDelete.map((d) => d._id.toString());

  await File.deleteMany({
    roomId,
    _id: { $in: toDelete.map((d) => d._id) },
  });

  const deletedFileIds = [];
  for (const entry of toDelete) {
    if (entry.type === 'file') {
      docManager.removeFileText(roomId, entry._id.toString());
      deletedFileIds.push(entry._id.toString());
    }
  }
  if (deletedFileIds.length > 0) {
    ragIndexer.handleFilesDeleted(roomId, deletedFileIds);
  }

  const formattedTarget = formatFileItem(target);
  const io = getIO();
  if (io) {
    io.to(getRoomChannel(roomId)).emit('files:changed', {
      roomId,
      action: 'deleted',
      item: formattedTarget,
      deletedIds,
      actorId: actor._id.toString(),
      actorName: actor.name,
    });
  }

  await activityService.logActivity(roomId, actor._id.toString(), 'file.deleted', {
    path: formattedTarget.path,
    itemType: formattedTarget.type,
  });

  return { deletedIds };
}

/**
 * Flushes live Yjs edits to MongoDB and streams the room's files & folders as a ZIP archive.
 * @param {import('mongoose').Document} room
 * @param {import('express').Response} res
 * @returns {Promise<void>}
 */
export async function streamRoomZip(room, res) {
  const { roomId, name } = room;
  await docManager.flushRoomIfLoaded(roomId);

  const items = await File.find({ roomId }).sort({ path: 1 }).lean();
  const safeName = (name || roomId).replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-|-$/g, '') || roomId;

  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', `attachment; filename="${safeName}.zip"`);

  const archive = new ZipArchive({ zlib: { level: 9 } });
  archive.on('error', (err) => {
    throw err;
  });

  archive.pipe(res);

  for (const item of items) {
    if (item.type === 'folder') {
      archive.append('', { name: `${item.path}/` });
    } else {
      archive.append(item.content || '', { name: item.path });
    }
  }

  await archive.finalize();
}

/**
 * Deletes all File and RoomDoc documents belonging to a deleted room.
 * @param {string} roomId
 * @returns {Promise<void>}
 */
export async function deleteRoomFiles(roomId) {
  await Promise.all([File.deleteMany({ roomId }), RoomDoc.deleteOne({ roomId })]);
}
