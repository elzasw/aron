import type { TreeNode } from "../api/generated";

/** Loaded node; parentUuid is derived client-side (the seed path is a chain). */
export type LoadedNode = TreeNode & { parentUuid?: string };

export interface RememberedTree {
  nodes: LoadedNode[];
  collapsed: Set<string>;
  scrollTop: number;
  scrollLeft: number;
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

export function rememberTree(rootUuid: string, nodes: LoadedNode[], collapsed: Set<string>) {
  const known = trees.get(rootUuid);
  // re-inserted, so the map's order is the order of use
  trees.delete(rootUuid);
  trees.set(rootUuid, {
    nodes,
    collapsed,
    scrollTop: known?.scrollTop ?? 0,
    scrollLeft: known?.scrollLeft ?? 0,
  });
  if (trees.size > TREE_LIMIT) {
    const oldest = trees.keys().next().value;
    if (oldest !== undefined) {
      trees.delete(oldest);
    }
  }
}

export function rememberTreeScroll(rootUuid: string, scrollTop: number, scrollLeft: number) {
  const tree = trees.get(rootUuid);
  if (tree !== undefined) {
    tree.scrollTop = scrollTop;
    tree.scrollLeft = scrollLeft;
  }
}

export function forgetTrees() {
  trees.clear();
}
