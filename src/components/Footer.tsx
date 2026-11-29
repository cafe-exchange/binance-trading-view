import { live } from '@/store';

export function Footer() {
  const ms = () => {
    const l = live.latency;
    if (l === null) return '— ms';
    return `${l < 10 ? l.toFixed(2) : Math.round(l)} ms`;
  };
  return (
    <footer class="foot">
      <span class="foot-dot" classList={{ off: live.status !== 'live', err: live.status === 'error' }} />
      <span class="foot-text">Your browser · {live.host || 'binance'}</span>
      <b class="foot-ms" title="REST ping round-trip">{ms()}</b>
      <span class="foot-spacer" />
      <a class="foot-credit" href="https://www.tradingview.com/lightweight-charts/" target="_blank" rel="noreferrer">
        Charts by TradingView Lightweight Charts™
      </a>
    </footer>
  );
}
