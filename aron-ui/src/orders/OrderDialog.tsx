import {
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Field,
  Input,
  makeStyles,
  Spinner,
  Text,
  Textarea,
  tokens,
  useId,
} from "@fluentui/react-components";
import { Delete20Regular, Open12Regular } from "@fluentui/react-icons";
import { useMutation } from "@tanstack/react-query";
import { type FormEvent, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { useUiConfig } from "../api/useUiConfig";
import { type BasketGroup, type BasketItem, groupLabel, itemName } from "./basket";
import ConfirmDialog from "./ConfirmDialog";
import { OrderError, type OrderRequest, submitOrder } from "./orderApi";
import { useReturnFocus } from "./useReturnFocus";

/** The reader's contact, remembered between orders when they ask for it. */
const CONTACT_KEY = "aron.orderContact";

/** The old portal's rule; the order service validates the address properly. */
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Introduces the wished date inside the free text the archive receives. Not
 * translated: it is read by the archive's staff in the mail, which the order
 * service writes in Czech whatever language the reader uses.
 */
const RESERVE_DATE_PREFIX = "Na kdy rezervovat: ";

/** Today as a date input holds it ("2026-12-03"), in the reader's time zone. */
function todayIso(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

/** A date input's value as the archive's Czech-reading staff write it: "3. 12. 2026". */
function czechDate(isoDate: string): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  return `${day}. ${month}. ${year}`;
}

interface Contact {
  name: string;
  email: string;
  phoneNumber: string;
}

function storedContact(): Contact | undefined {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(CONTACT_KEY) ?? "null") as
      | Partial<Contact>
      | null;
    if (parsed === null || typeof parsed !== "object") {
      return undefined;
    }
    return {
      name: typeof parsed.name === "string" ? parsed.name : "",
      email: typeof parsed.email === "string" ? parsed.email : "",
      phoneNumber: typeof parsed.phoneNumber === "string" ? parsed.phoneNumber : "",
    };
  } catch {
    // unreadable or unavailable storage: an empty form
    return undefined;
  }
}

function rememberContact(contact: Contact | undefined): void {
  try {
    if (contact) {
      window.localStorage.setItem(CONTACT_KEY, JSON.stringify(contact));
    } else {
      window.localStorage.removeItem(CONTACT_KEY);
    }
  } catch {
    // remembering is a convenience; the order goes out either way
  }
}

const useStyles = makeStyles({
  content: {
    display: "flex",
    flexDirection: "column",
    gap: tokens.spacingVerticalM,
  },
  summary: {
    display: "flex",
    flexDirection: "column",
    gap: tokens.spacingVerticalXS,
  },
  // a long basket must not push the message and the buttons far down; scrolled
  // by keyboard too, as every entry holds a link and a button
  summaryList: {
    listStyleType: "none",
    margin: 0,
    padding: `0 ${tokens.spacingHorizontalM}`,
    maxHeight: "18rem",
    overflowY: "auto",
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorNeutralBackground2,
  },
  summaryName: {
    color: tokens.colorBrandForegroundLink,
  },
  newTabIcon: {
    verticalAlign: "middle",
  },
  srOnly: {
    position: "absolute",
    width: "1px",
    height: "1px",
    margin: "-1px",
    padding: 0,
    overflow: "hidden",
    clip: "rect(0 0 0 0)",
    whiteSpace: "nowrap",
    border: 0,
  },
  summaryItem: {
    display: "flex",
    alignItems: "flex-start",
    gap: tokens.spacingHorizontalS,
    padding: `${tokens.spacingVerticalS} 0`,
    ":not(:first-child)": {
      borderTop: `1px solid ${tokens.colorNeutralStroke2}`,
    },
  },
  summaryText: {
    flexGrow: 1,
    minWidth: 0,
    overflowWrap: "anywhere",
  },
  summaryDetail: {
    color: tokens.colorNeutralForeground2,
  },
  error: {
    color: tokens.colorPaletteRedForeground1,
  },
});

interface SummaryProps {
  items: BasketItem[];
  label: string;
  onRemove: (item: BasketItem) => void;
  /** While the order is on its way its records stay as they are. */
  sending: boolean;
}

/**
 * The ordered records as the reader checks them before sending: a list, one
 * entry per record, each of which can be taken out of the basket. A record's
 * name opens it in a new tab, so the form being filled in stays as it is.
 */
function OrderSummary({ items, label, onRemove, sending }: SummaryProps) {
  const { t } = useTranslation();
  const styles = useStyles();
  const labelId = useId("order-summary");
  const [removed, setRemoved] = useState("");
  const removeButtons = useRef(new Map<string, HTMLElement>());

  function remove(item: BasketItem, index: number): void {
    // this button is about to disappear; the focus goes on to the next record,
    // or the previous one. Without either the form closes and the basket takes it.
    const neighbour = items[index + 1] ?? items[index - 1];
    if (neighbour) {
      removeButtons.current.get(neighbour.uuid)?.focus();
    }
    setRemoved(t("orders.basket.itemRemoved", { name: itemName(item) }));
    onRemove(item);
  }

  return (
    <div className={styles.summary}>
      <Text id={labelId} weight="semibold">
        {label}
      </Text>
      <ul aria-labelledby={labelId} className={styles.summaryList}>
        {items.map((item, index) => {
          const { archivalie } = item;
          const fund = [t("orders.form.summary.nad", { number: archivalie.cisloNad })];
          if (archivalie.dilciList != null) {
            fund.push(t("orders.form.summary.subNumber", { number: archivalie.dilciList }));
          }
          if (archivalie.archivniIdentifikator) {
            fund.push(archivalie.archivniIdentifikator);
          }
          return (
            <li key={item.uuid} className={styles.summaryItem}>
              <div className={styles.summaryText}>
                <Text block weight="semibold">
                  <Link
                    to={`/apu/${item.uuid}`}
                    target="_blank"
                    rel="noreferrer"
                    className={styles.summaryName}
                  >
                    {archivalie.uplnyPopis ?? itemName(item)}{" "}
                    <Open12Regular className={styles.newTabIcon} />
                    <span className={styles.srOnly}>{t("orders.form.summary.opensNewTab")}</span>
                  </Link>
                </Text>
                {archivalie.formNazev && (
                  <Text block size={200} className={styles.summaryDetail}>
                    {archivalie.formNazev}
                  </Text>
                )}
                <Text block size={200} className={styles.summaryDetail}>
                  {fund.join(" · ")}
                </Text>
                <Text block size={200} className={styles.summaryDetail}>
                  {t("orders.form.summary.accessType", {
                    type: t(`orders.accessType.${item.accessType}`),
                  })}
                </Text>
              </div>
              <Button
                ref={(button) => {
                  if (button) {
                    removeButtons.current.set(item.uuid, button);
                  } else {
                    removeButtons.current.delete(item.uuid);
                  }
                }}
                appearance="subtle"
                size="small"
                icon={<Delete20Regular />}
                aria-label={t("orders.removeFor", { name: itemName(item) })}
                disabledFocusable={sending}
                onClick={() => remove(item, index)}
              />
            </li>
          );
        })}
      </ul>
      {/* present from the start, so that a removal is announced */}
      <div role="status" aria-live="polite">
        {removed && <Text size={200}>{removed}</Text>}
      </div>
    </div>
  );
}

export interface Props {
  /** The items of one order: one archive, one reading room. */
  group: BasketGroup;

  onClose: () => void;

  /**
   * The reader took a record out of the basket in the form. The group comes
   * back without it; taking the last one out leaves nothing to order, so the
   * form is then closed by its owner.
   */
  onRemove: (item: BasketItem) => void;

  /**
   * The order was accepted, under the number the order service assigned; the
   * dialog has nothing more to do.
   */
  onSent: (group: BasketGroup, orderNumber: string) => void;
}

/**
 * The order form of one basket group: who orders, an optional wished date and
 * message, and the list of records for a last check. The order goes to the
 * deployment's order service (`orderApi.ts`), which mails it to the reading
 * room or hands it to the archive's own system.
 *
 * Where the deployment completes its orders in another application
 * (`UiConfig.orderCommitUrl`), the reader says there who they are, so the form
 * asks for no name, e-mail or phone and leaves a remembered contact as it is.
 *
 * Mistakes are shown once the reader has tried to send - a form that reddens
 * while it is being filled in reads as a reproach - and the first faulty field
 * then takes the focus. Sending is confirmed, as in the old portal: an order
 * reaches people, and cannot be called back from here. Every failure is said
 * in the dialog, in the service's own words where it has any.
 */
export default function OrderDialog({ group, onClose, onRemove, onSent }: Props) {
  const { t } = useTranslation();
  const styles = useStyles();
  const { data: config } = useUiConfig();
  const askContact = !config?.orderCommitUrl;
  const [contact] = useState(storedContact);
  const [name, setName] = useState(contact?.name ?? "");
  const [email, setEmail] = useState(contact?.email ?? "");
  const [phoneNumber, setPhoneNumber] = useState(contact?.phoneNumber ?? "");
  const [remember, setRemember] = useState(contact !== undefined);
  // prefilled in the reader's language, as it is the subject of the mail they get too
  const [subject, setSubject] = useState(() => t("orders.form.defaultSubject"));
  const [reserveDate, setReserveDate] = useState("");
  const [message, setMessage] = useState("");
  const [attempted, setAttempted] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const reserveDateRef = useRef<HTMLInputElement>(null);
  const [today] = useState(todayIso);
  // the confirmation returns the focus here, whichever way it was answered
  const sendRef = useRef<HTMLButtonElement>(null);
  const openedBy = useReturnFocus(confirming, sendRef);
  const addressee = groupLabel(group);

  const nameError = askContact && name.trim() === "" ? t("orders.form.required") : undefined;
  const emailError = !askContact
    ? undefined
    : email.trim() === ""
      ? t("orders.form.required")
      : EMAIL.test(email.trim())
        ? undefined
        : t("orders.form.invalidEmail");
  // the picker offers no past day, but one can still be typed in; ISO dates compare as text
  const isPastDate = reserveDate !== "" && reserveDate < today;
  const reserveDateError = isPastDate ? t("orders.form.pastDate") : undefined;

  const send = useMutation({
    mutationFn: submitOrder,
    onSuccess: (orderNumber) => onSent(group, orderNumber),
  });

  function submit(event: FormEvent): void {
    event.preventDefault();
    if (send.isPending) {
      // Enter in a field while the order is on its way must not send a second one
      return;
    }
    setAttempted(true);
    if (nameError) {
      nameRef.current?.focus();
    } else if (emailError) {
      emailRef.current?.focus();
    } else if (reserveDateError) {
      reserveDateRef.current?.focus();
    } else {
      if (sendRef.current) {
        openedBy(sendRef.current);
      }
      setConfirming(true);
    }
  }

  function sendOrder(): void {
    setConfirming(false);
    const trimmed = { name: name.trim(), email: email.trim(), phoneNumber: phoneNumber.trim() };
    if (askContact) {
      rememberContact(remember ? trimmed : undefined);
    }
    const text = [
      reserveDate && RESERVE_DATE_PREFIX + czechDate(reserveDate),
      message.trim(),
    ].filter(Boolean);
    const sender = askContact
      ? { name: trimmed.name, email: trimmed.email, phoneNumber: trimmed.phoneNumber || undefined }
      : {};
    const order: OrderRequest = {
      ...sender,
      subjects: [subject.trim()],
      returnUrl: window.location.href,
      archiv: group.institution.code,
      badatelna: group.badatelna?.code,
      popis: text.length > 0 ? text.join("\n") : undefined,
      polozky: group.items.map((item) => ({
        archivalie: item.archivalie,
        zpusobZpristupneni: item.accessType,
      })),
    };
    send.mutate(order);
  }

  return (
    <>
    <Dialog
      open
      onOpenChange={(_event, data) => {
        // an order on its way is not abandoned by a stray click or Escape
        if (!data.open && !send.isPending) {
          onClose();
        }
      }}
    >
      <DialogSurface>
        <form onSubmit={submit} noValidate>
          <DialogBody>
            <DialogTitle>{t("orders.form.title")}</DialogTitle>
            <DialogContent className={styles.content}>
              {askContact && (
                <>
                  <Field
                    label={t("orders.form.name")}
                    required
                    validationMessage={attempted ? nameError : undefined}
                  >
                    <Input
                      ref={nameRef}
                      value={name}
                      autoComplete="name"
                      onChange={(_event, data) => setName(data.value)}
                    />
                  </Field>
                  <Field
                    label={t("orders.form.email")}
                    required
                    validationMessage={attempted ? emailError : undefined}
                  >
                    <Input
                      ref={emailRef}
                      type="email"
                      value={email}
                      autoComplete="email"
                      onChange={(_event, data) => setEmail(data.value)}
                    />
                  </Field>
                  <Field label={t("orders.form.phone")}>
                    <Input
                      type="tel"
                      value={phoneNumber}
                      autoComplete="tel"
                      onChange={(_event, data) => setPhoneNumber(data.value)}
                    />
                  </Field>
                  <Checkbox
                    label={t("orders.form.remember")}
                    checked={remember}
                    onChange={(_event, data) => setRemember(data.checked === true)}
                  />
                </>
              )}
              <Field label={t("orders.form.subject")}>
                <Input value={subject} onChange={(_event, data) => setSubject(data.value)} />
              </Field>
              <Field
                label={t("orders.form.reserveDate")}
                validationMessage={attempted ? reserveDateError : undefined}
              >
                <Input
                  ref={reserveDateRef}
                  type="date"
                  min={today}
                  value={reserveDate}
                  onChange={(_event, data) => setReserveDate(data.value)}
                />
              </Field>
              <OrderSummary
                items={group.items}
                label={t("orders.form.summaryFor", { addressee })}
                onRemove={onRemove}
                sending={send.isPending}
              />
              <Field label={t("orders.form.messageFor", { addressee })}>
                <Textarea
                  rows={4}
                  value={message}
                  onChange={(_event, data) => setMessage(data.value)}
                />
              </Field>
              {send.isPending && <Spinner size="small" label={t("orders.form.sending")} />}
              {send.isError && (
                <Text role="alert" className={styles.error}>
                  {send.error instanceof OrderError && send.error.serverMessage
                    ? send.error.serverMessage
                    : t("orders.form.sendFailed")}
                </Text>
              )}
            </DialogContent>
            <DialogActions>
              {/* not focusable-disabled: the focus rests here while the order is
                  on its way, and a disabled button would drop it out of the dialog */}
              <Button
                ref={sendRef}
                type="submit"
                appearance="primary"
                disabledFocusable={send.isPending}
              >
                {t("orders.form.send")}
              </Button>
              <Button appearance="secondary" disabledFocusable={send.isPending} onClick={onClose}>
                {t("orders.form.cancel")}
              </Button>
            </DialogActions>
          </DialogBody>
        </form>
      </DialogSurface>
    </Dialog>
    {confirming && (
      <ConfirmDialog
        message={t("orders.confirm.send")}
        onConfirm={sendOrder}
        onCancel={() => setConfirming(false)}
      />
    )}
    </>
  );
}
