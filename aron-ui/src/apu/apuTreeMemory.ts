import { TreeDirection, type TreeNode } from "../api/generated";

/** Loaded node; parentUuid is derived client-side (the seed path is a chain). */
export type LoadedNode = TreeNode & { parentUuid?: string };

export interface RememberedTree {
  nodes: LoadedNode[];
  collapsed: Set<string>;
  scrollTop: number;
  /**
   * Begun by the record's steps to its neighbours (RecordNeighbours), which
   * ask for the open record's siblings alone: the tree has yet to fan out
   * around the rest of the path before it shows this as its own.
   */
  partial: boolean;
}

/** Insert after the node's whole subtree (skip deeper nodes). */
function afterSubtree(nodes: LoadedNode[], index: number): number {
  const depth = nodes[index].depth;
  let end = index + 1;
  while (end < nodes.length && nodes[end].depth > depth) {
    end++;
  }
  return end;
}

/** The nodes with one fetched window put in its place around a node; those already there are kept. */
export function insertNodes(
  nodes: LoadedNode[],
  aroundUuid: string,
  direction: TreeDirection,
  fetched: TreeNode[],
): LoadedNode[] {
  const index = nodes.findIndex((node) => node.uuid === aroundUuid);
  if (index < 0) {
    return nodes;
  }
  const around = nodes[index];
  const parentUuid = direction === TreeDirection.Under ? around.uuid : around.parentUuid;
  const known = new Set(nodes.map((node) => node.uuid));
  const inserted = fetched
    .filter((node) => !known.has(node.uuid))
    .map((node) => ({ ...node, parentUuid }));
  const position =
    direction === TreeDirection.Before
      ? index
      : direction === TreeDirection.Under
        ? index + 1
        : afterSubtree(nodes, index);
  const next = [...nodes];
  next.splice(position, 0, ...inserted);
  return next;
}

/** The path to a record as the nodes a tree starts from: a chain, each the parent of the next. */
export function seedNodes(treePath: TreeNode[]): LoadedNode[] {
  return treePath.map((node, index) => ({
    ...node,
    parentUuid: index > 0 ? treePath[index - 1].uuid : undefined,
  }));
}

/**
 * What the reader has loaded and folded in a tree, kept outside the component.
 * Opening another node of the tree goes through the record page's loading
 * state, which unmounts the tree; component state would be gone by the time
 * the record arrives, and the tree would be seeded from the bare path again.
 * Keeping the tree mounted instead would mean drawing the page before its
 * record is known. Keyed by the tree's root, so each fund keeps its own.
 */
const trees = new Map<string, RememberedTree>();

/** A session can walk through many funds; only the latest few are worth their memory. */
const TREE_LIMIT = 8;

/** The remembered tree of this root - only when it already holds the given node. */
export function recallTree(rootUuid: string | undefined, uuid: string): RememberedTree | undefined {
  if (rootUuid === undefined) {
    return undefined;
  }
  const tree = trees.get(rootUuid);
  const holdsNode = tree?.nodes.some((node) => node.uuid === uuid) ?? false;
  return holdsNode ? tree : undefined;
}

/** The child of a parent at a position among its siblings, when a remembered tree holds it. */
export function recallSibling(
  rootUuid: string,
  parentUuid: string,
  position: number,
): LoadedNode | undefined {
  return trees
    .get(rootUuid)
    ?.nodes.find((node) => node.parentUuid === parentUuid && node.pos === position);
}

/**
 * Adds a window of siblings fetched around the record a path leads to. They
 * join the remembered tree that holds the record; without one a tree is begun
 * from the path, marked partial for the tree to complete when it is opened.
 */
export function rememberSiblings(
  treePath: TreeNode[],
  direction: TreeDirection,
  fetched: TreeNode[],
) {
  const rootUuid = treePath[0].uuid;
  const currentUuid = treePath[treePath.length - 1].uuid;
  const known = recallTree(rootUuid, currentUuid);
  rememberTree(
    rootUuid,
    insertNodes(known?.nodes ?? seedNodes(treePath), currentUuid, direction, fetched),
    known?.collapsed ?? new Set(),
    known?.partial ?? true,
  );
}

export function rememberTree(
  rootUuid: string,
  nodes: LoadedNode[],
  collapsed: Set<string>,
  partial = false,
) {
  const known = trees.get(rootUuid);
  // re-inserted, so the map's order is the order of use
  trees.delete(rootUuid);
  trees.set(rootUuid, {
    nodes,
    collapsed,
    scrollTop: known?.scrollTop ?? 0,
    partial,
  });
  if (trees.size > TREE_LIMIT) {
    const oldest = trees.keys().next().value;
    if (oldest !== undefined) {
      trees.delete(oldest);
    }
  }
}

export function rememberTreeScroll(rootUuid: string, scrollTop: number) {
  const tree = trees.get(rootUuid);
  if (tree !== undefined) {
    tree.scrollTop = scrollTop;
  }
}

export function forgetTrees() {
  trees.clear();
}
