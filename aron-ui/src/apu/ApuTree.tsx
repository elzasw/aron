import { Button, makeStyles, mergeClasses, Spinner, tokens, Tooltip } from "@fluentui/react-components";
import { ArrowMinimizeVerticalRegular, ChevronDown16Regular, ChevronRight16Regular } from "@fluentui/react-icons";
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { apuApi } from "../api/client";
import { TreeDirection, type TreeNode } from "../api/generated";
import { PRIMARY_DARK } from "../layout/palette";
import { type LoadedNode, recallTree, rememberTree, rememberTreeScroll } from "./apuTreeMemory";

/**
 * Incremental archival-description tree (the old portal's mechanism, typed):
 * a flat node list in tree order, drawn as a nested ARIA tree. Seeded from the
 * detail's treePath; sibling windows and children load on demand through
 * `GET /apu/{uuid}/tree?direction=BEFORE|AFTER|UNDER`.
 *
 * A node is one line. Descriptions run to whole sentences, so wrapping labels
 * would turn the pane into a wall of text and drown the indentation that
 * carries the structure. Nor does the pane scroll sideways: a label ends at the
 * pane's edge with an ellipsis, and the rest is reachable two ways - the
 * splitter widens the pane, and the tooltip carries the whole text.
 *
 * A row with visible children stays pinned at the top while its subtree
 * scrolls under it, so the reader always sees where in the fund they are. The
 * row is boxed together with its subtree, because a sticky row is held only
 * inside its parent element: it lets go once its own subtree has scrolled
 * past. With all rows as siblings a parent stayed pinned above unrelated rows.
 */

/** Fixed, because a pinned row sits exactly below the rows of the levels above it. */
const ROW_HEIGHT = 24;
const INDENT = 16;
/** Above any depth a fund reaches, so a shallower pinned row always covers a deeper one. */
const PINNED_LAYERS = 100;

/**
 * The header's colour thinned into the pane's background: a tint rather than
 * the full colour, which would drown the label. Mixed, not transparent, because
 * a pinned row has to hide what scrolls under it.
 */
const headerTint = (percent: number) =>
  `color-mix(in srgb, ${PRIMARY_DARK} ${percent}%, ${tokens.colorNeutralBackground1})`;

const PINNED_HAIRLINE = `inset 0 -${tokens.strokeWidthThin} 0 0 ${tokens.colorNeutralStroke3}`;
const ANCESTOR_BAR = `inset ${tokens.strokeWidthThick} 0 0 0 ${tokens.colorBrandStroke2}`;

const useStyles = makeStyles({
  root: {
    display: "flex",
    flexDirection: "column",
    flexGrow: 1,
    minHeight: 0,
    minWidth: 0,
  },
  // the tree's own controls on the left, the host's (folding the pane) on the
  // right
  toolbar: {
    display: "flex",
    justifyContent: "space-between",
    flexShrink: 0,
    padding: `${tokens.spacingVerticalXS} ${tokens.spacingHorizontalS}`,
  },
  pane: {
    display: "flex",
    flexDirection: "column",
    gap: tokens.spacingVerticalXS,
    // the pane is the tree's own viewport: it scrolls, the page stays put; never
    // sideways - labels end in an ellipsis at its edge
    overflowY: "auto",
    overflowX: "hidden",
    // the tree keeps the reader's place itself when rows arrive above them, so
    // the browser must not also correct the scroll position - both would apply
    overflowAnchor: "none",
    flexGrow: 1,
    minHeight: 0,
    minWidth: 0,
  },
  list: {
    listStyleType: "none",
    margin: 0,
    padding: 0,
  },
  // exactly the pane's width: a long label shrinks to an ellipsis, and every
  // row's highlight reaches the pane's edge
  tree: {
    width: "100%",
    flexShrink: 0,
  },
  row: {
    // the bounds of the label's click area (a pinned row is sticky instead,
    // which bounds it as well)
    position: "relative",
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalXS,
    height: `${ROW_HEIGHT}px`,
    boxSizing: "border-box",
  },
  // zebra stripes by drawn row, to follow a long row across a wide pane; both
  // opaque, so a pinned row hides what scrolls under it
  evenRow: {
    backgroundColor: tokens.colorNeutralBackground1,
  },
  oddRow: {
    backgroundColor: tokens.colorNeutralBackground2,
  },
  // the hairline is what tells the reader that rows do pass under it
  pinnedRow: {
    position: "sticky",
    boxShadow: PINNED_HAIRLINE,
  },
  // the way down to the open record: a lighter tint and a thinner bar than the
  // open row's, so the path reads as leading to it
  ancestorRow: {
    backgroundColor: headerTint(10),
    borderRadius: 0,
    boxShadow: ANCESTOR_BAR,
  },
  // an ancestor is usually pinned too, and keeps the hairline beside its bar
  pinnedAncestorRow: {
    boxShadow: `${ANCESTOR_BAR}, ${PINNED_HAIRLINE}`,
  },
  // a row that opens a record when clicked anywhere says so under the pointer;
  // a step darker than either stripe, and opaque like them for a pinned row
  openableRow: {
    ":hover": {
      backgroundColor: tokens.colorNeutralBackground3Hover,
    },
    ":active": {
      backgroundColor: tokens.colorNeutralBackground3Pressed,
    },
  },
  // the open record keeps a visible place in the tree, not only a bold label
  currentRow: {
    backgroundColor: headerTint(25),
    borderRadius: 0,
    boxShadow: `inset ${tokens.strokeWidthThicker} 0 0 0 ${PRIMARY_DARK}`,
  },
  // above the label's click area, which spans the row
  toggle: {
    position: "relative",
    zIndex: 1,
    minWidth: "24px",
    maxWidth: "24px",
    padding: 0,
  },
  // a node without children: no arrow, its label in line with its siblings'
  togglePlaceholder: {
    width: "24px",
    flexShrink: 0,
  },
  label: {
    background: "none",
    border: "none",
    padding: 0,
    cursor: "pointer",
    textAlign: "left",
    fontSize: tokens.fontSizeBase300,
    fontWeight: tokens.fontWeightRegular,
    color: tokens.colorNeutralForeground1,
    whiteSpace: "nowrap",
    // gives way to the row's width rather than widening it
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    // room for the ellipsis to sit clear of the pane's right edge
    paddingRight: tokens.spacingHorizontalS,
    // the whole row opens the record, the indent and the leaf marker too
    "::before": {
      content: '""',
      position: "absolute",
      inset: 0,
    },
  },
  // the open record and the levels leading to it, readable at a glance
  pathLabel: {
    fontWeight: tokens.fontWeightSemibold,
  },
  current: {
    cursor: "default",
    ":hover": { textDecorationLine: "none" },
  },
  more: {
    fontSize: tokens.fontSizeBase200,
  },
});

/** Insert after the node's whole subtree (skip deeper nodes). */
function afterSubtree(nodes: LoadedNode[], index: number): number {
  const depth = nodes[index].depth;
  let end = index + 1;
  while (end < nodes.length && nodes[end].depth > depth) {
    end++;
  }
  return end;
}

function insertNodes(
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

/**
 * Puts a node into the middle of the pane. The pane is scrolled directly
 * instead of through scrollIntoView(), which would scroll the page as well and
 * take the header out of view. What is measured is the box around the node's
 * subtree, not its row: a pinned row reports where it is held, not where it
 * belongs.
 */
function centerBranch(pane: HTMLElement, branch: HTMLElement, smooth: boolean) {
  const top =
    pane.scrollTop +
    branch.getBoundingClientRect().top -
    pane.getBoundingClientRect().top -
    (pane.clientHeight - ROW_HEIGHT) / 2;
  if (smooth) {
    pane.scrollTo({ top, behavior: "smooth" });
  } else {
    pane.scrollTop = top;
  }
}

interface ApuTreeProps {
  treePath: TreeNode[];
  currentUuid: string;
  /** The hosting page's controls for the pane, at the far end of the tree's header. */
  headerActions?: ReactNode;
}

export default function ApuTree({ treePath, currentUuid, headerActions }: ApuTreeProps) {
  const styles = useStyles();
  const { t } = useTranslation();
  const navigate = useNavigate();

  const rootUuid = treePath.length > 0 ? treePath[0].uuid : undefined;
  /** The tree as the reader left it, when the record opened is already part of it. */
  const [remembered] = useState(() => recallTree(rootUuid, currentUuid));
  const [nodes, setNodes] = useState<LoadedNode[]>(remembered?.nodes ?? []);
  const [collapsed, setCollapsed] = useState<Set<string>>(remembered?.collapsed ?? new Set());
  /** Root of the tree the nodes belong to - while another one loads, still the previous. */
  const [loadedRoot, setLoadedRoot] = useState(remembered === undefined ? undefined : rootUuid);
  const [loading, setLoading] = useState(false);
  /** APU whose fan-out has landed - the moment the tree can be positioned. */
  const [seeded, setSeeded] = useState<string>();
  const paneRef = useRef<HTMLDivElement>(null);
  const currentRowRef = useRef<HTMLDivElement>(null);
  const currentBranchRef = useRef<HTMLDivElement>(null);
  /** Where the reader was before rows were inserted above them. */
  const anchor = useRef<{ scrollTop: number; scrollHeight: number } | null>(null);
  const scrollToRestore = useRef(remembered ?? null);
  /** "Show selected" had to unfold the way first; the row exists after the next render. */
  const revealPending = useRef(false);

  const isCurrentLoaded = nodes.some((node) => node.uuid === currentUuid);

  // The page may hand over another record without unmounting the tree (a record
  // it has cached). Moving inside the loaded tree changes nothing but the
  // selection; a record outside it brings back that tree if it is remembered.
  // Adjusted during render so that the seeding effect below sees the result.
  const [lastUuid, setLastUuid] = useState(currentUuid);
  if (currentUuid !== lastUuid) {
    setLastUuid(currentUuid);
    setSeeded(undefined);
    const other = isCurrentLoaded ? undefined : recallTree(rootUuid, currentUuid);
    if (other !== undefined) {
      setNodes(other.nodes);
      setCollapsed(other.collapsed);
      setLoadedRoot(rootUuid);
    }
  }

  const fetchNodes = (uuid: string, direction: TreeDirection) =>
    apuApi.apuGetTreeNodes({ uuid, direction });

  // seed from the tree path and fan out around it (the old portal's rule):
  // earlier/later siblings of every path node, children of the APU itself -
  // unless the record is in the loaded tree, which then stays as the reader has it
  useEffect(() => {
    if (isCurrentLoaded) {
      return;
    }
    let cancelled = false;
    const seed: LoadedNode[] = treePath.map((node, index) => ({
      ...node,
      parentUuid: index > 0 ? treePath[index - 1].uuid : undefined,
    }));
    const load = async () => {
      setLoading(true);
      const requests: { uuid: string; direction: TreeDirection }[] = [];
      seed.forEach((node, index) => {
        const parent = index > 0 ? seed[index - 1] : undefined;
        if (node.pos > 1) {
          requests.push({ uuid: node.uuid, direction: TreeDirection.Before });
        }
        if (parent === undefined || node.pos !== parent.childCount) {
          requests.push({ uuid: node.uuid, direction: TreeDirection.After });
        }
        if (index === seed.length - 1 && node.childCount > 0) {
          requests.push({ uuid: node.uuid, direction: TreeDirection.Under });
        }
      });
      try {
        const results = await Promise.all(
          requests.map(async (request) => ({
            ...request,
            fetched: await fetchNodes(request.uuid, request.direction),
          })),
        );
        if (!cancelled) {
          let next = seed;
          for (const result of results) {
            next = insertNodes(next, result.uuid, result.direction, result.fetched);
          }
          setNodes(next);
        }
      } catch {
        // the tree is a navigation aid - a failed fan-out keeps the plain path
        if (!cancelled) {
          setNodes(seed);
        }
      } finally {
        if (!cancelled) {
          // a newly seeded tree starts unfolded
          setCollapsed(new Set());
          setLoadedRoot(rootUuid);
          setLoading(false);
          setSeeded(currentUuid);
        }
      }
    };
    load();
    return () => {
      cancelled = true;
    };
    // treePath always changes together with the record it leads to, and its
    // array identity is new on every render - reloading on it would loop
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUuid]);

  useEffect(() => {
    if (loadedRoot !== undefined) {
      rememberTree(loadedRoot, nodes, collapsed);
    }
  }, [loadedRoot, nodes, collapsed]);

  // A record opened by its own URL lands the reader anywhere inside the fund, so
  // the tree brings the open record into view itself - once per seeded record,
  // as soon as its surroundings have arrived.
  useEffect(() => {
    const pane = paneRef.current;
    const branch = currentBranchRef.current;
    if (seeded !== currentUuid || pane === null || branch === null) {
      return;
    }
    centerBranch(pane, branch, false);
  }, [seeded, currentUuid]);

  // A record of the tree already loaded: the pane goes back to where the reader
  // had it, so the row they clicked is still under the pointer. Only a row that
  // would not be seen there - the record was reached from elsewhere - is
  // brought into view. A row under the pinned rows of its ancestors counts as
  // unseen, hence the offset by its level.
  useLayoutEffect(() => {
    const pane = paneRef.current;
    if (pane === null) {
      return;
    }
    const kept = scrollToRestore.current;
    scrollToRestore.current = null;
    if (kept !== null) {
      pane.scrollTop = kept.scrollTop;
      pane.scrollLeft = kept.scrollLeft;
    }
    const row = currentRowRef.current;
    const branch = currentBranchRef.current;
    if (row === null || branch === null) {
      return;
    }
    const paneBox = pane.getBoundingClientRect();
    const rowBox = row.getBoundingClientRect();
    const pinnedAbove = Number(row.dataset.level) * ROW_HEIGHT;
    const isInView = rowBox.top >= paneBox.top + pinnedAbove && rowBox.bottom <= paneBox.bottom;
    if (!isInView) {
      centerBranch(pane, branch, false);
    }
  }, [currentUuid]);

  // Earlier siblings arrive above what the reader is reading, so the pane is
  // moved down by exactly what appeared: the rows grow upwards and the node
  // they were asked for stays under the same pixel. Runs before the paint, or
  // the jump would be visible.
  useLayoutEffect(() => {
    const pane = paneRef.current;
    const kept = anchor.current;
    anchor.current = null;
    if (pane === null || kept === null) {
      return;
    }
    pane.scrollTop = kept.scrollTop + pane.scrollHeight - kept.scrollHeight;
  }, [nodes]);

  useEffect(() => {
    const pane = paneRef.current;
    const branch = currentBranchRef.current;
    if (!revealPending.current || pane === null || branch === null) {
      return;
    }
    revealPending.current = false;
    centerBranch(pane, branch, true);
  }, [collapsed]);

  const nodesByUuid = new Map(nodes.map((node) => [node.uuid, node]));
  const childrenByParent = new Map<string | undefined, LoadedNode[]>();
  for (const node of nodes) {
    const siblings = childrenByParent.get(node.parentUuid);
    if (siblings === undefined) {
      childrenByParent.set(node.parentUuid, [node]);
    } else {
      siblings.push(node);
    }
  }

  /** The loaded nodes above the open record, nearest first. */
  const currentAncestors: LoadedNode[] = [];
  let ancestor = nodesByUuid.get(nodesByUuid.get(currentUuid)?.parentUuid ?? "");
  while (ancestor !== undefined) {
    currentAncestors.push(ancestor);
    ancestor = nodesByUuid.get(ancestor.parentUuid ?? "");
  }
  // the root is above every record of the fund - marking it would say nothing
  const highlighted = new Set(
    currentAncestors.filter((node) => node.parentUuid !== undefined).map((node) => node.uuid),
  );

  const toggle = async (node: LoadedNode) => {
    if (childrenByParent.has(node.uuid)) {
      const next = new Set(collapsed);
      if (next.has(node.uuid)) {
        next.delete(node.uuid);
      } else {
        next.add(node.uuid);
      }
      setCollapsed(next);
      return;
    }
    setLoading(true);
    try {
      const fetched = await fetchNodes(node.uuid, TreeDirection.Under);
      setNodes((current) => insertNodes(current, node.uuid, TreeDirection.Under, fetched));
    } finally {
      setLoading(false);
    }
  };

  const loadSiblings = async (edge: LoadedNode, direction: TreeDirection) => {
    setLoading(true);
    try {
      const fetched = await fetchNodes(edge.uuid, direction);
      if (direction === TreeDirection.Before && paneRef.current !== null) {
        // rows about to appear above the reader would otherwise push everything
        // down by their height; remember the place to restore (see above)
        anchor.current = {
          scrollTop: paneRef.current.scrollTop,
          scrollHeight: paneRef.current.scrollHeight,
        };
      }
      setNodes((current) => insertNodes(current, edge.uuid, direction, fetched));
    } finally {
      setLoading(false);
    }
  };

  const showSelected = () => {
    const isHidden = currentAncestors.some((node) => collapsed.has(node.uuid));
    if (isHidden) {
      const next = new Set(collapsed);
      currentAncestors.forEach((node) => next.delete(node.uuid));
      revealPending.current = true;
      setCollapsed(next);
      return;
    }
    if (paneRef.current !== null && currentBranchRef.current !== null) {
      centerBranch(paneRef.current, currentBranchRef.current, true);
    }
  };

  const rememberScroll = () => {
    if (loadedRoot !== undefined && paneRef.current !== null) {
      rememberTreeScroll(loadedRoot, paneRef.current.scrollTop, paneRef.current.scrollLeft);
    }
  };

  const minDepth = nodes.length > 0 ? Math.min(...nodes.map((node) => node.depth)) : 0;

  // Stripes go by the rows as drawn, the "more" rows included. The lists are
  // nested, so CSS cannot count them; the rows are numbered as they are
  // rendered, which is the order they appear in.
  let rowsDrawn = 0;
  const nextStripe = () => (rowsDrawn++ % 2 === 0 ? styles.evenRow : styles.oddRow);

  const renderMore = (edge: LoadedNode, direction: TreeDirection, stripe: string) => (
    <div
      className={mergeClasses(styles.row, stripe)}
      style={{ paddingLeft: `${(edge.depth - minDepth) * INDENT}px` }}
    >
      <span className={styles.togglePlaceholder} />
      <Button
        appearance="transparent"
        size="small"
        className={styles.more}
        onClick={() => loadSiblings(edge, direction)}
      >
        {t(direction === TreeDirection.Before ? "apu.treeMoreBefore" : "apu.treeMoreAfter")}
      </Button>
    </div>
  );

  const renderNode = (node: LoadedNode, siblings: LoadedNode[], parent?: LoadedNode): ReactNode => {
    const children = childrenByParent.get(node.uuid) ?? [];
    const level = node.depth - minDepth;
    const isCurrent = node.uuid === currentUuid;
    const isAncestorOfCurrent = highlighted.has(node.uuid);
    const expandable = node.childCount > 0;
    const expanded = children.length > 0 && !collapsed.has(node.uuid);
    // what a record is called tells a reader more than its description, often
    // only a reference ("inv. č. 22") - the old portal put the description first
    const label = node.name || node.description;
    const firstLoaded = siblings[0].uuid === node.uuid && node.pos > 1;
    const lastLoaded =
      siblings[siblings.length - 1].uuid === node.uuid &&
      parent !== undefined &&
      node.pos < parent.childCount;
    // numbered in the order drawn: the row above, this row, its subtree, the row below
    const moreBefore = firstLoaded ? renderMore(node, TreeDirection.Before, nextStripe()) : null;
    const stripe = nextStripe();
    const subtree = expanded ? children.map((child) => renderNode(child, children, node)) : null;
    const moreAfter = lastLoaded ? renderMore(node, TreeDirection.After, nextStripe()) : null;
    return (
      <li
        key={node.uuid}
        role="treeitem"
        aria-level={level + 1}
        aria-selected={isCurrent}
        aria-expanded={expandable ? expanded : undefined}
      >
        {moreBefore}
        <div ref={isCurrent ? currentBranchRef : undefined}>
          <div
            className={mergeClasses(
              styles.row,
              stripe,
              expanded && styles.pinnedRow,
              isAncestorOfCurrent && styles.ancestorRow,
              isAncestorOfCurrent && expanded && styles.pinnedAncestorRow,
              isCurrent ? styles.currentRow : styles.openableRow,
            )}
            style={{
              paddingLeft: `${level * INDENT}px`,
              // below the pinned rows of the levels above, which cover it
              ...(expanded && { top: `${level * ROW_HEIGHT}px`, zIndex: PINNED_LAYERS - level }),
            }}
            data-level={level}
            data-pinned={expanded ? "" : undefined}
            data-selected-ancestor={isAncestorOfCurrent ? "" : undefined}
            ref={isCurrent ? currentRowRef : undefined}
          >
            {expandable ? (
              <Button
                appearance="transparent"
                size="small"
                className={styles.toggle}
                aria-label={t(expanded ? "apu.treeCollapse" : "apu.treeExpand", { name: label })}
                icon={expanded ? <ChevronDown16Regular /> : <ChevronRight16Regular />}
                onClick={() => toggle(node)}
              />
            ) : (
              <span className={styles.togglePlaceholder} />
            )}
            {/* the drawn label may be clipped - the tooltip is the whole text */}
            <button
              type="button"
              title={label}
              className={mergeClasses(
                styles.label,
                (isCurrent || isAncestorOfCurrent) && styles.pathLabel,
                isCurrent && styles.current,
              )}
              aria-current={isCurrent ? "page" : undefined}
              onClick={() => !isCurrent && navigate(`/apu/${node.uuid}`)}
            >
              {label}
            </button>
          </div>
          {expanded && (
            <ul role="group" className={styles.list}>
              {subtree}
            </ul>
          )}
        </div>
        {moreAfter}
      </li>
    );
  };

  const roots = childrenByParent.get(undefined) ?? [];

  return (
    <div className={styles.root}>
      <div className={styles.toolbar}>
        <Tooltip content={t("apu.treeShowSelected")} relationship="label">
          <Button
            appearance="subtle"
            size="small"
            icon={<ArrowMinimizeVerticalRegular />}
            disabled={!isCurrentLoaded}
            onClick={showSelected}
          />
        </Tooltip>
        {headerActions}
      </div>
      <div className={styles.pane} ref={paneRef} onScroll={rememberScroll}>
        <ul role="tree" aria-label={t("apu.tree")} className={mergeClasses(styles.list, styles.tree)}>
          {roots.map((root) => renderNode(root, roots))}
        </ul>
        {loading && <Spinner size="tiny" />}
      </div>
    </div>
  );
}
