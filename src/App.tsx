import { useEffect } from 'react';
import { HashRouter, Outlet, Route, Routes } from 'react-router-dom';
import { db } from './db/db';
import { ensureSeeds } from './db/seeds';
import './styles/fonts';
import './styles/tokens.css';
import './styles/app.css';
import { SyncProvider } from './sync/SyncProvider';
import { BottomNav } from './ui/components/BottomNav';
import { Journal } from './ui/screens/Journal';
import { LogDrink } from './ui/screens/LogDrink';

/** One phone-width column with the fixed bottom bar. */
function Shell() {
  return (
    <>
      <main className="phone">
        <Outlet />
      </main>
      <BottomNav />
    </>
  );
}

/** Full-screen pages (Log a drink): the same column, no bottom bar. */
function FullScreen() {
  return (
    <main className="phone phone--full">
      <Outlet />
    </main>
  );
}

/** Stand-in until the screen's own task builds it. */
const placeholder = (title: string) => () => (
  <>
    <div className="bar" />
    <h1>{title}</h1>
  </>
);

const Cupboard = placeholder('Cupboard');
const Fame = placeholder('Hall of Fame');
const Profile = placeholder('Profile');
const Settings = placeholder('Settings');

export default function App() {
  useEffect(() => {
    ensureSeeds(db).catch((e: unknown) => console.error('Could not seed the journal', e));
  }, []);
  return (
    <SyncProvider>
      <HashRouter>
        <Routes>
          <Route element={<Shell />}>
            <Route path="/" element={<Journal />} />
            <Route path="/cupboard" element={<Cupboard />} />
            <Route path="/fame" element={<Fame />} />
            <Route path="/profile" element={<Profile />} />
            <Route path="/settings" element={<Settings />} />
          </Route>
          <Route element={<FullScreen />}>
            <Route path="/log" element={<LogDrink />} />
            <Route path="/log/:id" element={<LogDrink />} />
          </Route>
        </Routes>
      </HashRouter>
    </SyncProvider>
  );
}
