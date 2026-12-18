/**
 * The fund's reference to its archival-description tree root - rendered as a
 * standalone link above the parts, never as an ordinary item row (the old
 * portal's behavior; the render model keeps type codes exactly for such cases).
 */
export const ARCHDESC_ROOT_REF = "ARCHDESC~ROOT~REF";

/** The fund a record belongs to and the institution keeping it - shown above the record's name. */
export const FUND_REF = "FUND~REF";
export const FUND_INSTITUTION_REF = "FUND~INST~REF";

/** The description as a size container, for rules that follow its own width. */
export const DESCRIPTION_CONTAINER = "aron-description";
/** Wide enough for a label column beside values that still read as text. */
export const WIDE_DESCRIPTION_MIN = 520;
/**
 * The row of a record's actions above a description pane, as a size
 * container: it lies outside the description's own, and is as wide.
 */
export const ACTIONS_CONTAINER = "aron-record-actions";
