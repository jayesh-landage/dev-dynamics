/**
 * Sorts tree nodes with folders first, then alphabetically (case-insensitive).
 * @param {object} a
 * @param {object} b
 * @returns {number}
 */
function compareNodes(a, b) {
  if (a.type !== b.type) {
    return a.type === 'folder' ? -1 : 1;
  }
  return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
}

/**
 * Builds a nested, sorted file tree from a flat array of File items.
 * @param {Array<object>} flatItems
 * @returns {Array<object>}
 */
export function buildFileTree(flatItems = []) {
  const nodeMap = new Map();
  const roots = [];

  for (const item of flatItems) {
    nodeMap.set(item._id, { ...item, children: [] });
  }

  for (const node of nodeMap.values()) {
    if (node.parentId && nodeMap.has(node.parentId)) {
      nodeMap.get(node.parentId).children.push(node);
    } else {
      roots.push(node);
    }
  }

  const sortRecursive = (nodes) => {
    nodes.sort(compareNodes);
    for (const node of nodes) {
      if (node.children.length > 0) {
        sortRecursive(node.children);
      }
    }
  };

  sortRecursive(roots);
  return roots;
}

/**
 * Flattens currently visible (expanded) tree nodes in render order for keyboard navigation.
 * @param {Array<object>} treeNodes
 * @param {Set<string>} expandedSet
 * @returns {Array<object>}
 */
export function flattenVisibleTree(treeNodes, expandedSet) {
  const result = [];
  const walk = (nodes) => {
    for (const node of nodes) {
      result.push(node);
      if (node.type === 'folder' && expandedSet.has(node._id) && node.children.length > 0) {
        walk(node.children);
      }
    }
  };
  walk(treeNodes);
  return result;
}

/**
 * Collects all descendant IDs of a given folder ID from the flat list.
 * @param {Array<object>} flatItems
 * @param {string} folderId
 * @returns {Set<string>}
 */
export function getDescendantIds(flatItems, folderId) {
  const childrenByParent = new Map();
  for (const item of flatItems) {
    const pId = item.parentId || null;
    if (!childrenByParent.has(pId)) childrenByParent.set(pId, []);
    childrenByParent.get(pId).push(item._id);
  }

  const descendants = new Set();
  const queue = [...(childrenByParent.get(folderId) || [])];

  while (queue.length > 0) {
    const id = queue.shift();
    if (!descendants.has(id)) {
      descendants.add(id);
      for (const childId of childrenByParent.get(id) || []) {
        queue.push(childId);
      }
    }
  }

  return descendants;
}

