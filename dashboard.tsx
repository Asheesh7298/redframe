import { useState } from "react";
import { createRoot } from "react-dom/client";

declare global {
  interface Window {
    desktop?: { setTitle(title: string): void };
  }
}

const periods = {
  Week: { total: "$12,480", orders: "284", change: "+8.4%", bars: [36, 62, 48, 78, 59, 91, 74] },
  Month: { total: "$48,960", orders: "1,128", change: "+12.1%", bars: [42, 52, 63, 57, 82, 76, 96] },
};

function Dashboard() {
  const [period, setPeriod] = useState<keyof typeof periods>("Week");
  const data = periods[period];

  return (
    <main data-dashboard={period}>
      <header>
        <p className="brand">Ledger</p>
        <p className="context">Sales workspace</p>
      </header>
      <section className="heading">
        <div>
          <p className="context">Performance</p>
          <h1>Sales overview</h1>
        </div>
        <div className="periods" aria-label="Reporting period">
          {(Object.keys(periods) as (keyof typeof periods)[]).map((option) => (
            <button key={option} aria-pressed={period === option} onClick={() => {
              setPeriod(option);
              window.desktop?.setTitle(`Ledger | ${option}`);
            }}>{option}</button>
          ))}
        </div>
      </section>
      <section className="metrics" aria-label="Key metrics">
        <article><p>Net revenue</p><strong>{data.total}</strong></article>
        <article><p>Orders</p><strong>{data.orders}</strong></article>
        <article><p>Period growth</p><strong className="growth">{data.change}</strong></article>
      </section>
      <section className="chart" aria-label="Revenue trend">
        <h2>Revenue trend</h2>
        <div className="bars" aria-hidden="true">
          {data.bars.map((height, index) => (
            <div className="bar" key={index} style={{ height: `${height}%` }} />
          ))}
        </div>
        <div className="labels"><span>Period start</span><span>Period end</span></div>
      </section>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Dashboard />);
