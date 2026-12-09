import { HashRouter, Link, Route, Routes } from 'react-router-dom';
import { SyncProvider } from './sync/SyncProvider';
import { SyncBanner } from './ui/components/SyncBanner';

function Home() {
  return (
    <main>
      <h1>Espresso Journal</h1>
      <Link to="/log">Log a drink</Link>
    </main>
  );
}

const screen = (title: string) => () => (
  <main>
    <h1>{title}</h1>
  </main>
);

const Log = screen('Log a drink');
const Beans = screen('Beans');
const Rebuy = screen('Rebuy');
const Profile = screen('Profile');
const Settings = screen('Settings');

export default function App() {
  return (
    <SyncProvider>
      <HashRouter>
        <SyncBanner />
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/log" element={<Log />} />
          <Route path="/beans" element={<Beans />} />
          <Route path="/rebuy" element={<Rebuy />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/settings" element={<Settings />} />
        </Routes>
      </HashRouter>
    </SyncProvider>
  );
}
