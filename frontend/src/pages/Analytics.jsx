import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { fmtDate, label, useLoad } from '../lib/hooks.js';
import { Avatar, CountUp, Empty, ErrorBanner, PriorityBadge, Skeleton } from '../components/ui.jsx';
import { SlaBadge, Stars, fmtDuration } from '../components/Sla.jsx';
import Icon from '../components/Icon.jsx';

const RANGES = [7, 30, 90];
const PRIO_COLOR = { URGENT: '#c0412b', HIGH: '#c98a1b', MEDIUM: '#2f7ea1', LOW: '#a8a29e' };

export default function Analytics() {
  const { isManager } = useAuth();
  const [days, setDays] = useState(30);
  const { data, error, loading } = useLoad(() => api('/analytics', { query: { days } }), [days]);

  if (!data && loading) return <Skeleton kpis />;
  if (!data) return <ErrorBanner error={error} />;
  const t = data.totals;

  return (
    <>
      <header className="page-head">
        <div>
          <div className="eyebrow"><Icon name="chart" size={14} /> Insights</div>
          <h1>Performance analytics</h1>
          <p className="muted">{isManager ? 'Throughput, service levels and customer satisfaction across the team.' : 'How your own work is tracking.'}</p>
        </div>
        <div className="segmented" role="group" aria-label="Time range">
          {RANGES.map((d) => (
            <button key={d} className={d === days ? 'on' : ''} onClick={() => setDays(d)} aria-pressed={d === days}>{d} days</button>
          ))}
        </div>
      </header>
      <ErrorBanner error={error} />

      <section className={`kpis stagger ${loading ? 'is-loading' : ''}`} key={days}>
        <Stat icon="check" color="#1f8a5b" label="Resolved" value={<CountUp value={t.resolved} />} sub={`${t.created} logged`} />
        <Stat icon="clock" color="#2f7ea1" label="Avg. time to resolve" value={t.avgResolutionHours == null ? '—' : fmtDuration(t.avgResolutionHours)}
          sub={t.medianResolutionHours == null ? 'no resolved work yet' : `median ${fmtDuration(t.medianResolutionHours)}`} />
        <div className="kpi">
          <div className="kpi-top"><span className="muted small strong">SLA compliance</span></div>
          <Ring value={t.slaCompliance} />
        </div>
        <Stat icon="star" color="#b8893a" label="Customer rating" value={t.avgRating == null ? '—' : <>{t.avgRating}<small>/5</small></>}
          sub={<Stars value={Math.round(t.avgRating || 0)} size={13} />} />
        <Stat icon="target" color="#c0412b" label="Open past SLA" value={<CountUp value={t.openBreached} />} sub={`${t.openAtRisk} at risk`} to="/requests?status=OPEN,ASSIGNED,IN_PROGRESS&sort=-priority" />
      </section>

      <section className="card">
        <div className="card-head">
          <h2>Logged vs resolved</h2>
          <span className="legend-inline"><i style={{ background: 'var(--s-open)' }} /> Logged <i style={{ background: 'var(--s-resolved)' }} /> Resolved</span>
        </div>
        <TrendChart points={data.trend} key={days} />
      </section>

      <section className="grid-2 align-start">
        <div className="col-stack">
        <div className="card">
          <div className="card-head"><h2>Resolution time vs target</h2><span className="muted small">bar = average · line = SLA</span></div>
          <PriorityTargets rows={data.byPriority} />
        </div>
        <div className="card">
          <div className="card-head"><h2>Needs attention</h2><span className="muted small">open work at risk or past SLA</span></div>
          {data.attention.length === 0 ? (
            <Empty icon="check">Everything open is on track.</Empty>
          ) : (
            <ul className="attention">
              {data.attention.map((r) => (
                <li key={r.id}>
                  <Link to={`/requests/${r.id}`}>
                    <span className="ref">{r.reference}</span>
                    <span className="attention-title">{r.title}<span className="muted small">{r.assignee || 'Unassigned'} · {label(r.status)}</span></span>
                    <SlaBadge sla={r.sla} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
        </div>
        <div className="card">
          <div className="card-head"><h2>Customer satisfaction</h2><span className="muted small">{t.ratings} ratings</span></div>
          <Satisfaction distribution={data.satisfaction.distribution} total={t.ratings} />
          {data.recentFeedback.length > 0 && (
            <ul className="quotes">
              {data.recentFeedback.map((f) => (
                <li key={f.id}>
                  <Stars value={f.rating} size={12} />
                  <p>“{f.comment}”</p>
                  <span className="muted small">{f.customer} · <Link to={`/requests/${f.id}`} className="ref">{f.reference}</Link>{f.assignee && ` · ${f.assignee}`}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <section className="grid-2 align-start">
        <div className="card">
          <div className="card-head"><h2>Logged by category</h2><span className="muted small">last {days} days</span></div>
          <Categories rows={data.byCategory} />
        </div>
        <div className="card">
          <div className="card-head"><h2>SLA targets</h2><span className="muted small">from logging to resolution</span></div>
          <ul className="sla-legend">
            {data.byPriority.slice().reverse().map((p) => (
              <li key={p.priority}><PriorityBadge priority={p.priority} /><strong>{fmtDuration(p.targetHours)}</strong><span className="muted small">at risk in the last {fmtDuration(p.targetHours / 4)}</span></li>
            ))}
          </ul>
        </div>
      </section>

      {data.team && (
        <section className="card">
          <div className="card-head"><h2>Team performance</h2><span className="muted small">last {days} days</span></div>
          <div className="table-wrap">
            <table className="table team-table">
              <thead><tr><th>Technician</th><th className="num">Open</th><th className="num">Resolved</th><th>Avg. time</th><th>SLA met</th><th>Rating</th></tr></thead>
              <tbody>
                {data.team.map((m) => (
                  <tr key={m.id}>
                    <td><span className="person"><Avatar name={m.name} size={30} /><strong>{m.name}</strong></span></td>
                    <td className="num">{m.open}</td>
                    <td className="num">{m.resolved}</td>
                    <td>{m.avgHours == null ? '—' : fmtDuration(m.avgHours)}</td>
                    <td>{m.compliance == null ? <span className="muted">—</span> : <Meter value={m.compliance} />}</td>
                    <td>{m.avgRating == null ? <span className="muted small">No ratings</span> : <span className="row"><Stars value={Math.round(m.avgRating)} size={13} /><span className="small strong">{m.avgRating}</span></span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}

function Stat({ icon, color, label: text, value, sub, to }) {
  const body = (
    <>
      <div className="kpi-top"><span className="kpi-icon" style={{ '--kpi-color': color }}><Icon name={icon} size={18} /></span>{to && <Icon name="arrowRight" size={16} className="kpi-go" />}</div>
      <div className="kpi-value">{value}</div>
      <div className="kpi-label">{text}</div>
      {sub && <div className="kpi-sub">{sub}</div>}
    </>
  );
  return to ? <Link to={to} className="kpi" style={{ '--kpi-color': color }}>{body}</Link> : <div className="kpi" style={{ '--kpi-color': color }}>{body}</div>;
}

function Ring({ value }) {
  const r = 34;
  const c = 2 * Math.PI * r;
  const v = value ?? 0;
  const color = value == null ? 'var(--border-strong)' : v >= 90 ? 'var(--s-resolved)' : v >= 70 ? 'var(--s-progress)' : 'var(--danger)';
  return (
    <div className="ring">
      <svg viewBox="0 0 80 80" width="84" height="84">
        <circle cx="40" cy="40" r={r} className="ring-track" />
        <circle cx="40" cy="40" r={r} className="ring-fill" stroke={color} strokeDasharray={c} strokeDashoffset={c * (1 - v / 100)} />
      </svg>
      <strong>{value == null ? '—' : <><CountUp value={v} />%</>}</strong>
    </div>
  );
}

function Meter({ value }) {
  const color = value >= 90 ? 'var(--s-resolved)' : value >= 70 ? 'var(--s-progress)' : 'var(--danger)';
  return (
    <span className="meter"><span className="meter-track"><span style={{ width: `${value}%`, background: color }} /></span><span className="small strong">{value}%</span></span>
  );
}

function TrendChart({ points }) {
  const [hot, setHot] = useState(null);
  const box = useRef(null);
  const [W, setW] = useState(760);
  // Draw at the real width so text and strokes never stretch.
  useEffect(() => {
    const el = box.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(([e]) => setW(Math.max(260, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const H = 220;
  const pad = { l: 28, r: 12, t: 14, b: 26 };
  const max = Math.max(2, ...points.map((p) => Math.max(p.created, p.resolved)));
  const x = (i) => pad.l + (i * (W - pad.l - pad.r)) / Math.max(1, points.length - 1);
  const y = (v) => H - pad.b - (v / max) * (H - pad.t - pad.b);
  const line = (key) =>
    points.map((p, i) => {
      if (!i) return `M${x(0).toFixed(1)},${y(p[key]).toFixed(1)}`;
      const mx = ((x(i - 1) + x(i)) / 2).toFixed(1);
      return `C${mx},${y(points[i - 1][key]).toFixed(1)} ${mx},${y(p[key]).toFixed(1)} ${x(i).toFixed(1)},${y(p[key]).toFixed(1)}`;
    }).join(' ');
  const area = (key) => `${line(key)} L${x(points.length - 1)},${H - pad.b} L${x(0)},${H - pad.b} Z`;
  const ticks = [0, Math.ceil(max / 2), max];
  const every = Math.ceil(points.length / Math.max(3, Math.floor(W / 120)));
  if (points.every((p) => !p.created && !p.resolved)) return <Empty icon="chart">No activity in this period.</Empty>;
  return (
    <div className="trend" ref={box} onMouseLeave={() => setHot(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="trend-svg" role="img" aria-label="Requests logged and resolved per day">
        <defs>
          <linearGradient id="g-created" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="var(--s-open)" stopOpacity="0.28" /><stop offset="1" stopColor="var(--s-open)" stopOpacity="0" /></linearGradient>
          <linearGradient id="g-resolved" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="var(--s-resolved)" stopOpacity="0.3" /><stop offset="1" stopColor="var(--s-resolved)" stopOpacity="0" /></linearGradient>
        </defs>
        {ticks.map((v) => (
          <g key={v}><line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} className="grid-line" /><text x={pad.l - 8} y={y(v) + 4} className="axis" textAnchor="end">{v}</text></g>
        ))}
        <path d={area('created')} fill="url(#g-created)" className="trend-area" />
        <path d={area('resolved')} fill="url(#g-resolved)" className="trend-area" />
        <path d={line('created')} className="trend-line" stroke="var(--s-open)" />
        <path d={line('resolved')} className="trend-line" stroke="var(--s-resolved)" />
        {points.map((p, i) => i % every === 0 && (
          <text key={p.date} x={x(i)} y={H - 6} className="axis" textAnchor="middle">{fmtDate(p.date).replace(/, \d{4}$/, '')}</text>
        ))}
        {hot != null && (
          <g>
            <line x1={x(hot)} x2={x(hot)} y1={pad.t} y2={H - pad.b} className="hover-line" />
            <circle cx={x(hot)} cy={y(points[hot].created)} r="4.5" fill="var(--s-open)" className="hover-dot" />
            <circle cx={x(hot)} cy={y(points[hot].resolved)} r="4.5" fill="var(--s-resolved)" className="hover-dot" />
          </g>
        )}
        {points.map((p, i) => (
          <rect key={p.date} x={x(i) - (W / points.length) / 2} y={0} width={W / points.length} height={H} fill="transparent" onMouseEnter={() => setHot(i)} />
        ))}
      </svg>
      {hot != null && (
        <div className="trend-tip" style={{ left: `${(x(hot) / W) * 100}%` }}>
          <strong>{fmtDate(points[hot].date)}</strong>
          <span><i style={{ background: 'var(--s-open)' }} />{points[hot].created} logged</span>
          <span><i style={{ background: 'var(--s-resolved)' }} />{points[hot].resolved} resolved</span>
        </div>
      )}
    </div>
  );
}

function PriorityTargets({ rows }) {
  const max = Math.max(...rows.map((r) => Math.max(r.targetHours, r.avgHours || 0)));
  return (
    <div className="targets">
      {[...rows].reverse().map((r) => {
        const over = r.avgHours != null && r.avgHours > r.targetHours;
        return (
          <div key={r.priority} className="target-row">
            <PriorityBadge priority={r.priority} />
            <div className="target-track">
              {r.avgHours != null && <span className={`target-bar ${over ? 'over' : ''}`} style={{ width: `${(r.avgHours / max) * 100}%`, '--c': PRIO_COLOR[r.priority] }} />}
              <span className="target-line" style={{ left: `${(r.targetHours / max) * 100}%` }} title={`Target ${r.targetHours}h`} />
            </div>
            <span className="target-val">
              {r.avgHours == null ? <span className="muted small">—</span> : <strong>{fmtDuration(r.avgHours)}</strong>}
              <span className="muted small">{r.compliance == null ? `target ${r.targetHours}h` : `${r.compliance}% met`}</span>
            </span>
          </div>
        );
      })}
    </div>
  );
}

function Satisfaction({ distribution, total }) {
  if (!total) return <Empty icon="star">No customer feedback recorded in this period.</Empty>;
  const max = Math.max(...Object.values(distribution));
  return (
    <div className="dist">
      {[5, 4, 3, 2, 1].map((n) => (
        <div key={n} className="dist-row">
          <span className="dist-label">{n} <Icon name="star" size={12} /></span>
          <span className="dist-track"><span style={{ width: `${max ? (distribution[n] / max) * 100 : 0}%` }} className={`dist-${n}`} /></span>
          <span className="small strong">{distribution[n]}</span>
        </div>
      ))}
    </div>
  );
}

function Categories({ rows }) {
  if (!rows.length) return <Empty icon="inbox">Nothing logged in this period.</Empty>;
  const max = Math.max(...rows.map((r) => r.created));
  return (
    <div className="cats">
      {rows.map((c, i) => (
        <div key={c.name} className="cat-row" style={{ animationDelay: `${i * 60}ms` }}>
          <span className="cat-name">{c.name}</span>
          <span className="cat-track">
            <span className="cat-all" style={{ width: `${(c.created / max) * 100}%` }} />
            <span className="cat-done" style={{ width: `${(c.resolved / max) * 100}%` }} />
          </span>
          <span className="small"><strong>{c.created}</strong> <span className="muted">· {c.resolved} done</span></span>
        </div>
      ))}
    </div>
  );
}
