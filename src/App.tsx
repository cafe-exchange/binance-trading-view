import { createSignal } from 'solid-js';
import { ChartCard } from '@/components/ChartCard';
import { Footer } from '@/components/Footer';
import { OrderBook } from '@/components/OrderBook';
import { Seg } from '@/components/Seg';
import { TopBar } from '@/components/TopBar';
import { Trades } from '@/components/Trades';

type SideTab = 'book' | 'trades';

export function App() {
  // Phones show the order book and trades one at a time; wider screens show both.
  const [sideTab, setSideTab] = createSignal<SideTab>('book');
  return (
    <div class="app">
      <TopBar />
      <main class="frame">
        <div class="workspace">
          <ChartCard />
          <aside class="side" classList={{ [`show-${sideTab()}`]: true }}>
            <Seg<SideTab>
              class="side-tabs"
              value={sideTab()}
              onChange={setSideTab}
              options={[
                { value: 'book', label: 'Order Book' },
                { value: 'trades', label: 'Trades' },
              ]}
            />
            <OrderBook />
            <Trades />
          </aside>
        </div>
        <Footer />
      </main>
    </div>
  );
}
