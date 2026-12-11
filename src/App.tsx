import { useEffect } from 'react';
import { CameraView } from './components/nook/CameraView';
import { LeaderboardView } from './components/nook/LeaderboardView';
import { NookShell } from './components/nook/NookShell';
import { PassportView } from './components/nook/PassportView';
import { RadarView } from './components/nook/RadarView';
import { TrailsView } from './components/nook/TrailsView';
import { useNookGame } from './hooks/useNookGame';

export function App() {
  const game = useNookGame();

  // Each tab is a fresh screen: start it at the top instead of inheriting the
  // previous tab's scroll offset (e.g. Camera opening mid-form after Radar).
  useEffect(() => {
    if (/jsdom/i.test(navigator.userAgent)) return; // jsdom: scrollTo not implemented
    try {
      window.scrollTo({ top: 0 });
    } catch {
      /* ignore */
    }
  }, [game.activeTab]);

  return (
    <NookShell game={game}>
      {game.activeTab === 'radar' && <RadarView game={game} />}
      {game.activeTab === 'trails' && <TrailsView game={game} />}
      {game.activeTab === 'camera' && <CameraView game={game} />}
      {game.activeTab === 'passport' && <PassportView game={game} />}
      {game.activeTab === 'board' && <LeaderboardView game={game} />}
    </NookShell>
  );
}

export default App;
