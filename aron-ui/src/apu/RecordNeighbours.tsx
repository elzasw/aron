import { Button, makeStyles, tokens } from "@fluentui/react-components";
import { ChevronLeft20Regular, ChevronRight20Regular } from "@fluentui/react-icons";
import { useQuery } from "@tanstack/react-query";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { useHref, useLinkClickHandler } from "react-router-dom";
import { apuApi } from "../api/client";
import { TreeDirection, type TreeNode } from "../api/generated";
import { recallSibling, rememberSiblings } from "./apuTreeMemory";

const useStyles = makeStyles({
  root: {
    display: "flex",
    columnGap: tokens.spacingHorizontalXS,
    flexShrink: 0,
  },
});

interface Neighbours {
  previous: TreeNode | undefined;
  next: TreeNode | undefined;
}

/**
 * The record's neighbours among its siblings, out of the tree's own memory
 * (apuTreeMemory): what the tree has loaded answers at once, and a window
 * asked for here is the tree's too when it is opened. A window holds more than
 * the nearest sibling, so a reader stepping through a series asks the server
 * again only at the edge of what is known - and not at all at either end of
 * the series, which the record's position tells (the tree's own rule).
 */
async function loadNeighbours(treePath: TreeNode[]): Promise<Neighbours> {
  const rootUuid = treePath[0].uuid;
  const parent = treePath[treePath.length - 2];
  const current = treePath[treePath.length - 1];
  const isFirst = current.pos <= 1;
  const isLast = current.pos === parent.childCount;
  const recall = (position: number) => recallSibling(rootUuid, parent.uuid, position);

  const fetchMissing = async (direction: TreeDirection, isKnown: boolean) => {
    if (isKnown) {
      return;
    }
    const fetched = await apuApi.apuGetTreeNodes({ uuid: current.uuid, direction });
    rememberSiblings(treePath, direction, fetched);
  };
  await Promise.all([
    fetchMissing(TreeDirection.Before, isFirst || recall(current.pos - 1) !== undefined),
    fetchMissing(TreeDirection.After, isLast || recall(current.pos + 1) !== undefined),
  ]);

  return {
    previous: isFirst ? undefined : recall(current.pos - 1),
    next: isLast ? undefined : recall(current.pos + 1),
  };
}

/** A step to a neighbouring record: a real link, or a disabled button where there is none. */
function NeighbourButton({
  neighbour,
  icon,
  label,
  emptyLabel,
}: {
  neighbour: TreeNode | undefined;
  icon: ReactElement;
  label: string;
  emptyLabel: string;
}) {
  const target = `/apu/${neighbour?.uuid ?? ""}`;
  const href = useHref(target);
  const open = useLinkClickHandler<HTMLAnchorElement>(target);
  if (neighbour === undefined) {
    return <Button icon={icon} aria-label={emptyLabel} disabled />;
  }
  return <Button as="a" href={href} onClick={open} icon={icon} aria-label={label} />;
}

/**
 * Steps to the record before and the record after this one among its siblings
 * in the description tree, so a reader going through a series does not open
 * the tree for every record. Nothing for a record with no place in a tree, or
 * for the tree's root, which has no siblings.
 */
export default function RecordNeighbours({
  uuid,
  treePath,
  className,
}: {
  uuid: string;
  treePath: TreeNode[];
  className?: string;
}) {
  const styles = useStyles();
  const { t } = useTranslation();
  const hasSiblings = treePath.length > 1;
  const neighbours = useQuery({
    queryKey: ["apu-neighbours", uuid],
    queryFn: () => loadNeighbours(treePath),
    enabled: hasSiblings,
    staleTime: 5 * 60 * 1000,
  });
  if (!hasSiblings) {
    return null;
  }
  const previous = neighbours.data?.previous;
  const next = neighbours.data?.next;
  return (
    <div className={className === undefined ? styles.root : `${styles.root} ${className}`}>
      <NeighbourButton
        neighbour={previous}
        icon={<ChevronLeft20Regular />}
        label={t("apu.previousRecord", { name: previous?.name })}
        emptyLabel={t("apu.noPreviousRecord")}
      />
      <NeighbourButton
        neighbour={next}
        icon={<ChevronRight20Regular />}
        label={t("apu.nextRecord", { name: next?.name })}
        emptyLabel={t("apu.noNextRecord")}
      />
    </div>
  );
}
