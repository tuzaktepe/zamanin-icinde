import { useEffect, useRef, useState } from "react";
import { ModalLayer } from "./ModalLayer";
import { inspectRecovery, type ConfirmRecovery, type Recovery } from "./collection-recovery";
import { canAcceptReread, readCheckedCollection } from "./collection-write";
import { type Birthday, type Collection, type CollectionSnapshot, hydrateCollection, isTimeGroup, isWritable, type TimeRecord } from "./storage";

const tr = {
  today: "Bazı kayıtlar doğrulanamadı. Zamanlar ve Doğum Günleri listelerindeki uyarıları kontrol edin.",
  partial: "Bazı kayıtlar veya alanlar okunamadı. Liste salt okunur.",
  unsupported: "Bu veri biçimi desteklenmiyor. Verileri silmeden uygulama sürümünü kontrol edin.",
  corrupt: "Kayıtlar bozuk olduğu için liste açılamadı. Özgün veriler korundu.",
  unreadable: "Kayıtlara erişilemedi. Depolama iznini kontrol edin.",
  unavailable: "Kayıt doğrulamasına erişilemedi. Liste salt okunur.",
  missingRevision: "Doğrulama özeti bulunamadı. Liste salt okunur.",
  mismatch: "Kayıtlar doğrulama özetiyle eşleşmiyor. Liste salt okunur.",
  missing: "Özet var ama kayıtlar eksik. Kurtarma için geçerli bir yedek gerekiyor.",
  inspect: "Verileri incele", retry: "Yeniden dene", cancel: "Vazgeç", title: "Kayıtları kurtar",
  good: "kurtarılabilir", bad: "sorunlu", empty: "Liste boş. Devam ederseniz bu boş listeyi kullanacaksınız.",
  blocked: "Bu veriler burada kurtarılamıyor. Özgün içerik değiştirilmeyecek.",
  privacy: "Özgün kopya bu cihazda kalır. Daha sonra sildiğiniz kayıtları da içerebilir.",
  copy: "Güvenli kopya oluştur", verified: "Özgün kopya doğrulandı.",
  replace: "Yalnızca aşağıdaki kayıtlar kullanıma açılacak. Sorunlu kayıtlar kopyada kalacak.",
  adopt: "Mevcut listeyi düzenlemek için yeni bir doğrulama özeti oluşturulacak.",
  limit: "Yeni özet eski listenin eksiksiz olduğunu kanıtlamaz.",
  confirm: "Kurtarılabilir kayıtları kullan", success: "Liste doğrulandı ve kullanıma açıldı.",
  keep: "Kopyayı tut", remove: "Kopyayı sil", removeConfirm: "Silmeyi onayla",
  removeWarning: "Yalnızca bu özgün kopya kalıcı olarak silinecek. Kopyadaki sorunlu kayıtlar kaybolabilir. Etkin liste değişmeyecek.",
  failed: "İşlem doğrulanamadı. Boş alanı ve erişimi kontrol edin. Tekrar deneyin. Sorun sürerse uygulamayı yeniden açıp güncel kayıtları inceleyin.",
  deleteFailed: "Kopyanın silindiği doğrulanamadı. Etkin liste değişmedi.",
  busy: "Kontrol ediliyor…",
};
const en: typeof tr = {
  today: "Some records could not be verified. Check the notices in Times and Birthdays.",
  partial: "Some records or fields could not be read. This list is read-only.",
  unsupported: "Unsupported format. Check the app version without clearing your data.",
  corrupt: "The list could not be opened. The original data has been preserved.",
  unreadable: "Could not access records. Check storage permissions.",
  unavailable: "Verification is unavailable. This list is read-only.",
  missingRevision: "The verification digest is missing. This list is read-only.",
  mismatch: "The records do not match their verification digest. This list is read-only.",
  missing: "The digest exists but the records are missing. Recovery requires a valid backup.",
  inspect: "Review data", retry: "Try again", cancel: "Cancel", title: "Recover records",
  good: "recoverable", bad: "with issues", empty: "This list is empty. Continuing will activate the empty list.",
  blocked: "This data cannot be recovered here. The original content will not be changed.",
  privacy: "The original copy stays on this device. It may include records you delete later.",
  copy: "Create safe copy", verified: "Original copy verified.",
  replace: "Only the records below will be activated. Records with issues will remain in the copy.",
  adopt: "A new verification digest will enable editing of the current list.",
  limit: "The new digest cannot prove that the previous list was complete.",
  confirm: "Use recoverable records", success: "List verified and ready to use.",
  keep: "Keep copy", remove: "Delete copy", removeConfirm: "Confirm deletion",
  removeWarning: "Only this original copy will be permanently deleted. Records with issues may be lost. The active list will not change.",
  failed: "Could not verify the operation. Check free space and permissions, then retry. If the problem persists, reopen the app and review the current records.",
  deleteFailed: "Could not verify deletion of the copy. The active list was not changed.",
  busy: "Checking…",
};
export const recoveryText = () => typeof document !== "undefined" && document.documentElement.lang.startsWith("en") ? en : tr;

type Row = TimeRecord | Birthday;
type Stage<T> =
  | { step: "inspect"; review: Recovery<T> }
  | { step: "confirm"; review: Recovery<T>; confirm: ConfirmRecovery<T> }
  | { step: "saved" | "delete"; remove: (signal: AbortSignal, onStart: () => void) => Promise<void> }
  | { step: "failed" };

function preview(row: Row): string[] {
  if ("name" in row) return [[row.name, [row.day, row.month, row.year].filter(Boolean).join(".")].join(" · ")];
  if (!isTimeGroup(row)) return [[row.title, row.date, row.time].filter(Boolean).join(" · ")];
  return row.items.length ? row.items.map(item => row.title + " / " + preview(item)[0]) : [row.title];
}

export function CollectionRecovery<T extends Row>({ collection, snapshot, onRead, disabled }: {
  collection: Collection<T>; snapshot: CollectionSnapshot<T>; onRead: (next: CollectionSnapshot<T>) => void; disabled: boolean;
}) {
  const [stage, setStage] = useState<Stage<T>>();
  const [operation, setOperation] = useState<"idle" | "waiting" | "committing">("idle");
  const busy = operation !== "idle";
  const committing = operation === "committing";
  const [error, setError] = useState(false);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  useEffect(() => {
    if (disabled && !committing) pending.current?.abort();
  }, [disabled, committing]);
  const t = recoveryText();
  const { status, raw } = snapshot;
  const transient = status === "unreadable" || status === "unavailable";
  const warning = status === "absent" || status === "ready" ? "" :
    status === "mismatch" && raw === null ? t.missing + " " + t.mismatch : t[status];

  function close() {
    if (committing) return;
    pending.current?.abort();
    setError(false);
    setStage(undefined);
  }

  function startCommit() { setOperation("committing"); }

  async function run(work: (signal: AbortSignal) => Promise<void>) {
    if (pending.current || disabled) return;
    const controller = new AbortController();
    pending.current = controller;
    setOperation("waiting");
    setError(false);
    try {
      await work(controller.signal);
    } catch {
      if (controller.signal.aborted) return;
      if (stage?.step === "delete") setError(true);
      else setStage({ step: "failed" });
    } finally {
      pending.current = null;
      setOperation("idle");
    }
  }

  function retry() {
    void run(async signal => {
      const fresh = await readCheckedCollection(collection.key, () => hydrateCollection(localStorage, collection), signal);
      if (signal.aborted) return;
      setStage(undefined);
      if (!canAcceptReread(snapshot, fresh)) {
        setError(true);
        return;
      }
      onRead(fresh);
    });
  }

  function inspect() {
    void run(async signal => {
      const review = await inspectRecovery(collection, snapshot, signal);
      if (!signal.aborted) setStage({ step: "inspect", review });
    });
  }

  if (!stage && isWritable(status)) return null;
  const review = stage && "review" in stage ? stage.review : undefined;
  const create = review?.createRecoveryCopy;
  return <>
    {warning && <div className="recovery-notice">
      <p role="status" className="form-error">{error && !stage ? t.failed : warning}</p>
      <button type="button" disabled={busy || disabled} onClick={transient ? retry : inspect}>
        {busy && !stage ? t.busy : transient ? t.retry : t.inspect}
      </button>
    </div>}
    {stage && <ModalLayer onClose={close}>
      <section className="bottom-sheet recovery-sheet" role="dialog" aria-modal="true" aria-labelledby="recovery-title" aria-busy={busy}>
        <div className="sheet-handle" />
        <h2 id="recovery-title">{t.title}</h2>
        {review && <>
          <p>{warning}</p>
          {(create || review.rejected > 0) && <strong>{review.count} {t.good} · {review.rejected} {t.bad}</strong>}
          {create ? <>
            {stage.step === "confirm" && <strong role="status">{t.verified}</strong>}
            <p>{!review.count ? t.empty : review.rejected ? t.replace : t.adopt} {t.limit}</p>
            {review.count > 0 && <ul>{review.items.flatMap(preview).map((label, i) => <li dir="auto" key={i}>{label}</li>)}</ul>}
            <p>{t.privacy}</p>
          </> : <p>{t.blocked}</p>}
        </>}
        {stage.step === "failed" && <p role="alert">{t.failed}</p>}
        {stage.step === "saved" && <><strong role="status">{t.success}</strong><p>{t.privacy}</p></>}
        {stage.step === "delete" && <p>{t.removeWarning}</p>}
        {error && <p role="alert">{t.deleteFailed}</p>}
        <fieldset disabled={disabled || committing}>
          {stage.step === "inspect" && create && <button disabled={busy} className="primary-button" onClick={() => run(async signal => {
            const confirm = await create(signal, startCommit);
            if (!signal.aborted) setStage({ step: "confirm", review: stage.review, confirm });
          })}>{t.copy}</button>}
          {stage.step === "confirm" && <button disabled={busy} className="primary-button" onClick={() => run(async signal => {
            const result = await stage.confirm(signal, startCommit);
            if (result.status !== "saved" || signal.aborted) return;
            setStage({ step: "saved", remove: result.deleteRecoveryCopy });
            onRead(result.snapshot);
          })}>{busy ? t.busy : t.confirm}</button>}
          {(stage.step === "failed" || stage.step === "inspect") && <button disabled={busy} className="secondary-button" onClick={retry}>{t.retry}</button>}
          {stage.step === "saved" && <>
            <button className="primary-button" onClick={close}>{t.keep}</button>
            <button className="secondary-button" onClick={() => setStage({ ...stage, step: "delete" })}>{t.remove}</button>
          </>}
          {stage.step === "delete" && <button disabled={busy} className="danger-button" onClick={() => run(async signal => {
            await stage.remove(signal, startCommit);
            if (!signal.aborted) setStage(undefined);
          })}>{t.removeConfirm}</button>}
          {stage.step !== "saved" && <button className="secondary-button" onClick={() => {
            pending.current?.abort();
            if (stage.step === "delete") { setStage({ ...stage, step: "saved" }); setError(false); }
            else close();
          }}>{t.cancel}</button>}
        </fieldset>
      </section>
    </ModalLayer>}
  </>;
}
