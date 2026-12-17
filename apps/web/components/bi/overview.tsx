import { fmt, sum } from "@/lib/bi"
import { useOperations } from "@/components/local-operations"
import { Stats, missing, shift, usePeriod } from "./period"
import { Fact, useFacts, cents } from "./facts"

const labels = ["销售额 (BRL)", "支付订单", "成交买家", "实际销量", "退款笔数", "客单价 (BRL)"]
function summary(facts: Fact[]) {
  const sales = facts.length ? cents(facts) / 100 : null
  const buyers = facts.flatMap((x) => x.buyers || [])
  const paid = facts.length && facts.every((x) => x.buyers) ? buyers.length : null
  const refunds =
    facts.length && facts.every((x) => x.refunds != null) ? sum(facts.map((x) => x.refunds!)) : null
  return [
    sales,
    paid,
    paid == null ? null : new Set(buyers).size,
    refunds == null ? null : sum(facts.map((x) => x.qty)) - refunds,
    refunds,
    paid && sales != null ? sales / paid : null,
  ]
}
function Trend({ dates, series }: { dates: string[]; series: (number | null)[][] }) {
  const max = Math.max(1, ...series.flat().map((n) => n ?? 0))
  const step = Math.ceil(max / 400) * 100
  const x = (i: number) => 76 + (i * 880) / Math.max(1, dates.length - 1)
  const y = (n: number) => 139 - (n * 30) / step
  return (
    <section className="box6 cap6">
      <h2>
        销售额趋势 <small>BRL</small>
        <span className="push6 text-xs text-blue-600">● 本期</span>
        <span className="text-xs text-orange-500">┄ 对比期</span>
      </h2>
      {series.flat().every((v) => v == null) ? (
        <p className="empty6">{missing}</p>
      ) : (
        <svg className="whPlot" viewBox="0 0 1000 166" aria-label="销售额趋势">
          {[0, 1, 2, 3, 4].map((i) => (
            <g key={i}>
              <text x="60" y={y(step * i) + 4} textAnchor="end">
                {fmt(step * i)}
              </text>
              <path d={"M76 " + y(step * i) + "H962"} stroke="#e8edf5" strokeDasharray="4 3" />
            </g>
          ))}
          {dates.map(
            (d, i) =>
              i % Math.ceil(dates.length / 10) === 0 && (
                <text key={d} textAnchor="middle" x={x(i)} y="160">
                  {d.slice(5)}
                </text>
              ),
          )}
          {series.map((line, j) => (
            <g key={j} stroke={j ? "#ed9839" : "#3078fa"}>
              <path
                fill="none"
                strokeWidth="2.4"
                strokeDasharray={j ? "6 5" : ""}
                d={line
                  .map((v, i) => (v == null ? "" : (line[i - 1] == null ? "M" : "L") + x(i) + " " + y(v)))
                  .join(" ")}
              />
              {line.map(
                (v, i) =>
                  v != null && (
                    <circle
                      key={i}
                      cx={x(i)}
                      cy={y(v)}
                      r={line.length > 40 ? 1 : 3}
                      fill="white"
                      strokeWidth="2"
                    >
                      <title>
                        {j ? shift(dates[i], -dates.length) : dates[i]} · R$ {fmt(v, true)}
                      </title>
                    </circle>
                  ),
              )}
            </g>
          ))}
        </svg>
      )}
    </section>
  )
}
export function Overview() {
  const period = usePeriod("经营总览")
  const { rows, error } = useFacts(period)
  const api = useOperations()
  const all = rows?.flatMap((r) => r.history) || []
  const daily = period.dates.map((d) => summary(all.filter((f) => f.day === d)))
  const n = period.length
  const current = summary(all.filter((h) => h.day >= period.from))
  const prior = daily.every((row) => row[0] != null)
    ? summary(all.filter((h) => h.day < period.from))
    : labels.map(() => null)
  return (
    <>
      {period.picker}
      {error ? (
        <p role="alert" className="red6">
          {error}
        </p>
      ) : !rows ? (
        <p>读取经营日报…</p>
      ) : (
        <>
          <Stats labels={labels} values={current} previous={prior} money={[0, 5]} />
          <Trend
            dates={period.dates.slice(n)}
            series={[daily.slice(n).map((r) => r[0]), daily.slice(0, n).map((r) => r[0])]}
          />
          <section className="box6">
            <h2 className="cap6">
              经营明细{" "}
              <small>
                {api
                  ? "仅汇总已接入的 SKU 日报，缺失日期不补零"
                  : "按支付日统计 · 成交买家按周期去重 · 实际销量已扣退款件数"}
              </small>
              <a href="#today" className="link6 push6">
                今日行动台 ↓
              </a>
            </h2>
            <div className="whTable scroll6">
              <table className="nums6">
                <thead>
                  <tr>
                    {["日期", "店铺", ...labels].map((l) => (
                      <th key={l}>{l}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {daily
                    .slice(n)
                    .map((r, i) => (
                      <tr key={i}>
                        <td>{period.dates[i + n]}</td>
                        <td>{api?.store ?? "HLSBRASIL"}</td>
                        {r.map((v, j) => (
                          <td key={j}>{v == null ? missing : fmt(v, j === 0 || j === 5)}</td>
                        ))}
                      </tr>
                    ))
                    .reverse()}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </>
  )
}
