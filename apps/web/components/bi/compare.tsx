import { missing } from "./period"

type Point = { date: string; value: number | null }
export default function Compare({ series, format }: { series: Point[][]; format: (n: number) => string }) {
  const values = series.flatMap((line) => line.flatMap((p) => (p.value == null ? [] : [p.value])))
  if (!values.length) return <div className="empty6">{missing}</div>
  const min = Math.min(0, ...values),
    max = Math.max(0, ...values)
  const x = (i: number) => (series[0].length === 1 ? 525 : 92 + (876 * i) / (series[0].length - 1))
  const y = (v: number) => 149 - (130 * (v - min)) / (max - min || 1)
  const step = Math.ceil(series[0].length / 10)
  return (
    <svg
      className="whPlot"
      style={{ height: 184 }}
      viewBox="0 0 1000 178"
      role="img"
      aria-label="本期与上一周期趋势"
    >
      {[0, 1, 2, 3, 4].map((i) => {
        const v = min + ((max - min) * i) / 4
        return (
          <g key={i}>
            <text x={79} y={y(v) + 4} textAnchor="end">
              {format(v)}
            </text>
            <path d={"M92 " + y(v) + "H968"} stroke="#e1e7f1" strokeDasharray="4 4" />
          </g>
        )
      })}
      {series[0].map(
        ({ date }, i) =>
          i % step === 0 && (
            <text key={date} x={x(i)} y="171" textAnchor="middle">
              {date.slice(5)}
            </text>
          ),
      )}
      {series.map((line, j) => (
        <g key={j} stroke={j ? "#ef983b" : "#3175fa"} strokeWidth="2">
          <path
            fill="none"
            strokeDasharray={j ? "5 4" : ""}
            d={line
              .map(({ value: v }, i) =>
                v == null ? "" : (line[i - 1]?.value == null ? "M" : "L") + x(i) + " " + y(v),
              )
              .join(" ")}
          />
          {line.map(
            ({ date, value: v }, i) =>
              v != null && (
                <circle key={date} r={line.length > 50 ? 1 : 2.8} cx={x(i)} cy={y(v)} fill="white">
                  <title>
                    {date} · {format(v)}
                  </title>
                </circle>
              ),
          )}
        </g>
      ))}
    </svg>
  )
}
