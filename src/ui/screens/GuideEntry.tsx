import { useLiveQuery } from 'dexie-react-hooks';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { sliderAvg } from '../../db/collections';
import { db as defaultDb, type JournalDB } from '../../db/db';
import { getBeanDetail } from '../../db/repo';
import { DRINK_GUIDE } from '../../guide/drinkGuide';
import { guideTitle, suitsSummary, whySuits } from '../../guide/guideText';
import { useOptionalSync } from '../../sync/SyncProvider';
import { BackButton } from '../components/BackButton';
import { FlavourTag } from '../components/FlavourTag';
import { GuideArt } from '../components/GuideArt';

/**
 * A drink guide entry (/guide/:id): illustration, description, why it suits the bean it was opened
 * for (?bean=), how to make it, and Log this. Full screen, the Log button sticks to the bottom.
 */
export function GuideEntry(props: { db?: JournalDB }) {
  const sync = useOptionalSync();
  const db = props.db ?? sync?.db ?? defaultDb;
  const { id } = useParams();
  const [params] = useSearchParams();
  const beanId = params.get('bean');
  const g = DRINK_GUIDE.find((d) => d.id === id);
  // null: no bean asked for (or it isn't in the journal); undefined: still loading.
  const detail = useLiveQuery(async () => (beanId ? getBeanDetail(db, beanId) : null), [db, beanId]);

  const fallback = beanId ? `/beans/${beanId}` : '/cupboard';
  if (!g) {
    return (
      <div className="guide">
        <div className="bar"><BackButton fallback={fallback} /></div>
        <p className="empty">That drink isn’t in the guide.</p>
      </div>
    );
  }
  if (detail === undefined) return <div className="guide" />;

  const bean = detail?.bean ?? null;
  const why = detail && whySuits(g, {
    bean: detail.bean, myAvg: sliderAvg(detail.drinks), triedTypes: detail.drinks.map((d) => d.drinkType),
  });
  const logTo = `/log?${[bean && `bean=${encodeURIComponent(bean.id)}`, `type=${encodeURIComponent(g.name)}`].filter(Boolean).join('&')}`;
  const title = guideTitle(g.name);

  return (
    <div className="guide">
      <div className="hero hero--guide">
        <div className="pic wide"><GuideArt drink={g} /></div>
        <BackButton fallback={fallback} />
      </div>
      <h1 className="bname">{title}</h1>
      <p className="lede">{g.description}</p>
      {bean && why && (
        <div className="why">
          <small>Why it suits {bean.name}</small>
          {why}
        </div>
      )}
      <section className="sec">
        <div className="lab">How to make it</div>
        <ol className="steps">
          {g.howTo.map((s) => <li key={s}><span>{s}</span></li>)}
        </ol>
      </section>
      <section className="sec">
        <div className="lab">Suits beans that are</div>
        <p className="suits">{suitsSummary(g)}</p>
        <div className="tags">
          {g.suits.families.map((f) => <FlavourTag key={f} tag={f} parent={f} />)}
        </div>
      </section>
      <div className="foot">
        <Link className="save" to={logTo}>{bean ? `Log this with ${bean.name}` : 'Log this'}</Link>
      </div>
    </div>
  );
}
