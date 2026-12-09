import { useLiveQuery } from 'dexie-react-hooks';
import { useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { OptionRecord } from '../../db/schema';
import { downloadBackup, importBackup } from '../../sync/backupFile';
import { useSync } from '../../sync/SyncProvider';
import { forgetDriveLocation } from '../../sync/syncEngine';
import { NEWER_SCHEMA_COPY } from '../components/SyncBanner';

const APP_VERSION = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '';

/** "Last synced 10:42 today" / "… yesterday" / "… 3 Dec", in the owner's locale. */
export function lastSyncedText(at: number | null, now = Date.now()): string {
  if (at === null) return 'Not synced yet';
  const d = new Date(at);
  const n = new Date(now);
  const dayStart = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((dayStart(n) - dayStart(d)) / 86_400_000);
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (days === 0) return `Last synced ${time} today`;
  if (days === 1) return `Last synced ${time} yesterday`;
  return `Last synced ${d.toLocaleDateString([], { day: 'numeric', month: 'short' })}`;
}

function Row(props: { title: string; sub?: ReactNode; children?: ReactNode; onClick?: () => void; to?: string; disabled?: boolean }) {
  const inner = (
    <>
      <span>
        {props.title}
        {props.sub ? <small>{props.sub}</small> : null}
      </span>
      {props.children}
    </>
  );
  if (props.to) return <Link className="srow" to={props.to}>{inner}</Link>;
  if (props.onClick) return <button type="button" className="srow" onClick={props.onClick} disabled={props.disabled}>{inner}</button>;
  return <div className="srow">{inner}</div>;
}

function Section(props: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="lab sec settings-lab">{props.title}</h2>
      <div className="list">{props.children}</div>
    </section>
  );
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function DriveSection() {
  const { auth, db, lastResult, lastSyncAt, pending, syncing, syncNow } = useSync();
  const [, rerender] = useState(0); // signOut changes auth state, not React state
  if (!auth.configured) {
    return (
      <Section title="Google Drive">
        <Row title="Sync isn't set up yet" sub="see SETUP.md" />
      </Section>
    );
  }
  const connected = auth.hasValidToken() || auth.signedInBefore();
  const status = lastResult?.status;
  const error =
    status === 'newer-schema' ? NEWER_SCHEMA_COPY
    : status === 'error' ? 'Sync failed — tap Sync now to retry'
    : status === 'needs-auth' ? 'Google needs you to sign in again'
    : null;
  // What went wrong, in the engine's own words (e.g. "Google Drive API isn't turned on…").
  const detail = lastResult?.status === 'error' ? lastResult.message : undefined;
  // The tap handler calls syncNow(true) synchronously (no await before it), which opens the Google
  // popup within the gesture; this matters on an installed Android PWA.
  const run = () => {
    void syncNow(true);
  };
  const subParts = [lastSyncedText(lastSyncAt)];
  if (pending > 0) subParts.push(plural(pending, 'change') + ' waiting');
  return (
    <Section title="Google Drive">
      {connected ? (
        <Row title="Connected" sub={subParts.join(' · ')}>
          <button type="button" className="btn cream" onClick={run} disabled={syncing}>
            {syncing ? 'Syncing…' : 'Sync now'}
          </button>
        </Row>
      ) : (
        <Row title="Not connected" sub="Back up your journal to your Google Drive">
          <button type="button" className="btn cream" onClick={run} disabled={syncing}>Connect</button>
        </Row>
      )}
      {error && <Row title={error} sub={detail ? <span className="settings-error">{detail}</span> : undefined} />}
      {connected && (
        <Row
          title="Disconnect" sub="Your journal stays on this phone"
          onClick={() => {
            // Forget the cached Drive folder/journal ids too, so another Google account starts clean.
            void Promise.all([auth.signOut(), forgetDriveLocation(db).catch(() => undefined)])
              .then(() => rerender((n) => n + 1));
          }}
        />
      )}
    </Section>
  );
}

function BackupSection() {
  const { db } = useSync();
  const input = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);

  const doExport = async () => {
    try {
      await downloadBackup(db);
      setMessage({ text: 'Backup file saved', error: false });
    } catch (e) {
      setMessage({ text: `Could not export: ${e instanceof Error ? e.message : 'unknown error'}`, error: true });
    }
  };
  const doImport = async (file: File) => {
    try {
      const { records, photos } = await importBackup(db, file);
      setMessage({ text: `Imported ${plural(records, 'record')} and ${plural(photos, 'photo')}`, error: false });
    } catch (e) {
      setMessage({ text: `Could not import: ${e instanceof Error ? e.message : 'unknown error'}`, error: true });
    }
  };
  return (
    <Section title="Backup">
      <Row title="Export backup file" sub="Everything, photos included" onClick={() => void doExport()} />
      <Row title="Import backup file" sub="Merges with what you have" onClick={() => input.current?.click()} />
      <input
        ref={input} type="file" accept="application/json,.json" hidden aria-label="Backup file"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void doImport(f);
        }}
      />
      {message && (
        <div className="srow" role="status">
          <span className={message.error ? 'settings-error' : undefined}>{message.text}</span>
        </div>
      )}
    </Section>
  );
}

function ListsSection() {
  const { db } = useSync();
  const options = useLiveQuery(() => db.options.toArray(), [db]);
  const count = (kind: OptionRecord['kind']) => (options ?? []).filter((o) => o.kind === kind && o.deletedAt === null && !o.hidden).length;
  const chev = <span className="mute" aria-hidden="true">›</span>;
  return (
    <Section title="Your lists">
      <Row title="Drink types" sub={`${count('drinkType')} · add from the drink guide`} to="/settings/drinkType">{chev}</Row>
      <Row title="Flavour notes" sub={String(count('flavourTag'))} to="/settings/flavourTag">{chev}</Row>
      <Row title="Milk" sub={String(count('milk'))} to="/settings/milk">{chev}</Row>
    </Section>
  );
}

/** Sync, backup and the owner's lists. */
export function Settings() {
  return (
    <>
      <div className="bar">
        <span>Espresso Journal</span>
        <span>{APP_VERSION && `v${APP_VERSION}`}</span>
      </div>
      <h1>Settings</h1>
      <DriveSection />
      <BackupSection />
      <ListsSection />
    </>
  );
}
