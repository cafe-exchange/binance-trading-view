import { ChartCard } from '@/components/ChartCard';
import { Footer } from '@/components/Footer';
import { OrderBook } from '@/components/OrderBook';
import { TopBar } from '@/components/TopBar';
import { Trades } from '@/components/Trades';

export function App() {
  return (
    <div class="app">
      <TopBar />
      <main class="frame">
        <div class="workspace">
          <ChartCard />
          <aside class="side">
            <OrderBook />
            <Trades />
          </aside>
        </div>
        <Footer />
      </main>
    </div>
  );
}
