import { pct } from "./data";
import { ORANGE, GREEN, SUMMARY, buildList, insightFor } from "./dashboardModel";

export default function Dashboard({ data }) {
  const list = buildList(data);
  const summary = SUMMARY;
  const insight = insightFor;

  return (
    <div className="dash">
      {/* HEADER */}
      <header className="band head">
        <img
          src="/images/telfordlogo.png"
          alt="TELFORD"
          className="brand-logo"
        />

        <div>
          <h1>WEEKLY FACILITY EQUIPMENT UTILIZATION DASHBOARD</h1>
          <p>WEEK ENDING: {data.date}</p>
        </div>

        <div className="date">
          <p>
            DATE: {data.date}
            <br />
            FACILITY DEPARTMENT
          </p>
        </div>
      </header>

      {/* EQUIPMENT CARDS */}
      <div className="cards">
        {list.map((e) => (
          <section className="card" key={e.key}>
            <h2>{e.card}</h2>

            <div>
              <img
                src={e.image}
                alt={e.name}
                className="equipment-image"
              />

              <div className="stat">
                <strong style={{ color: e.color }}>
                  {pct(e.util)}
                </strong>

                <small>UTILIZATION</small>

                <b
                  style={{
                    background:
                      e.remarks === "NORMAL" || e.util == null
                        ? ORANGE
                        : GREEN,
                  }}
                >
                  {e.remarks}
                </b>
              </div>
            </div>
          </section>
        ))}
      </div>

      <div className="two">
        {/* EQUIPMENT OPERATIONAL SUMMARY */}
        <section>
          <h3 className="band">EQUIPMENT OPERATIONAL SUMMARY</h3>

          <table>
            <thead>
              <tr className="crimson">
                <th />

                {list.map((e) => (
                  <th key={e.key}>
                    {e.name}
                    <br />
                    {e.unit}
                  </th>
                ))}
              </tr>
            </thead>

            <tbody>
              {summary.map(({ label, get, Icon }) => (
                <tr key={label}>
                  <th>
                    <span className="summary-label">
                      <Icon size={20} />
                      <span>{label}</span>
                    </span>
                  </th>

                  {list.map((e) => (
                    <td key={e.key}>{get(e)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        {/* UTILIZATION OVERVIEW */}
        <section>
          <h3 className="band">UTILIZATION OVERVIEW</h3>

          <div className="chart">
            <div className="axis">
              {[0, 25, 50, 75, 100].map((n) => (
                <span key={n} style={{ left: `${n}%` }}>
                  {n}%
                </span>
              ))}
            </div>

            {list.map((e) => (
              <div className="row" key={e.key}>
                <label className="chart-label">
                  <img src={e.image} alt="" />
                  <span>{e.name}</span>
                </label>

                <div className="track">
                  <i
                    style={{
                      width: `${Math.min(e.util ?? 0, 1) * 100}%`,
                      background: e.color,
                    }}
                  />

                  <b>{pct(e.util)}</b>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* TREND VS LAST WEEK */}
        <section>
          <h3 className="band">TREND VS LAST WEEK</h3>

          <table>
            <thead>
              <tr>
                <th>EQUIPMENT</th>
                <th>THIS WEEK</th>
                <th>LAST WEEK</th>
                <th>TREND</th>
              </tr>
            </thead>

            <tbody>
              {list.map((e) => (
                <tr key={e.key}>
                  <td>{e.name}</td>
                  <td>{pct(e.util)}</td>
                  <td>{pct(e.last)}</td>
                  <td style={{ color: GREEN }}>
                    ⚐ {pct(e.diff)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        {/* KEY INSIGHTS */}
        <section>
          <h3 className="band">KEY INSIGHTS</h3>

          <ul>
            {list.map((e) => (
              <li key={e.key}>
                <span style={{ color: GREEN }}>⚑</span>
                {insight(e)}
              </li>
            ))}
          </ul>
        </section>
      </div>

      {/* FOOTER */}
      <footer className="band">
        A member of{" "}
        <img
          src="/images/astig.png"
          alt="ASTI"
          className="footer-logo"
        />
      </footer>
    </div>
  );
}