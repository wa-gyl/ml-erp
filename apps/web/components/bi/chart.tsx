"use client"
import { useState } from "react"
import { fmt } from "@/lib/bi"

const blue = "#3175ff"
export function Spark({ points }: { points: number[] }) {
  const peak = Math.max(1, ...points)
  const d = points
    .map((v, i) => (i ? "L" : "M") + (i * 64) / (points.length - 1) + " " + (21 - (v / peak) * 19))
    .join(" ")
  return (
    <svg width="64" height="22" aria-hidden>
      <path d={d + " L64 22 L0 22Z"} fill="#e1edff" />
      <path d={d} stroke={blue} strokeWidth="1.3" fill="none" />
    </svg>
  )
}
type Line = { color: string; name: string; points: number[]; dash?: boolean }
export function Chart({ lines, labels, amount }: { lines: Line[]; labels: string[]; amount: boolean }) {
  const [pos, hover] = useState<number>()
  const [off, hide] = useState<string[]>([])
  const max = Math.max(1, ...lines.flatMap((l) => l.points))
  const magnitude = 10 ** Math.floor(Math.log10(max / 4))
  const top = Math.ceil(max / 4 / magnitude) * 4 * magnitude
  const left = 60,
    right = 1028,
    bottom = 161
  const x = (i: number) => (labels.length === 1 ? 540 : left + ((right - left) * i) / (labels.length - 1))
  const y = (v: number) => bottom - ((bottom - 12) * v) / top
  return (
    <>
      <div className="biLegend">
        {lines.map((l) => (
          <button
            key={l.name}
            aria-pressed={!off.includes(l.name)}
            onClick={() => hide(off.includes(l.name) ? off.filter((s) => s !== l.name) : [...off, l.name])}
          >
            <i style={{ color: l.color, borderTopStyle: l.dash ? "dashed" : "solid" }} />
            {l.name}
          </button>
        ))}
      </div>
      <div
        className="biPlot"
        onMouseLeave={() => hover(undefined)}
        onMouseMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect()
          hover(
            Math.max(
              0,
              Math.min(
                labels.length - 1,
                Math.round(
                  ((((e.clientX - box.left) * 1054) / box.width - left) / (right - left)) *
                    (labels.length - 1),
                ),
              ),
            ),
          )
        }}
      >
        <svg
          viewBox="0 0 1054 189"
          preserveAspectRatio="none"
          role="img"
          aria-label={lines.map((l) => l.name).join("、") + "趋势"}
        >
          <defs>
            <linearGradient id="biFill" x1="0" y1="0" x2="0" y2="1">
              <stop stopColor={blue} stopOpacity=".22" />
              <stop offset="1" stopColor={blue} stopOpacity=".025" />
            </linearGradient>
          </defs>
          {[0, 1, 2, 3, 4].map((i) => (
            <g key={i}>
              <line
                x1={left}
                x2={right}
                y1={y((i * top) / 4)}
                y2={y((i * top) / 4)}
                stroke="#e5eaf2"
                strokeDasharray={i ? "4 4" : ""}
              />
              <text x={left - 10} y={y((i * top) / 4) + 4} textAnchor="end">
                {((i * top) / 4).toLocaleString("en-US")}
              </text>
            </g>
          ))}
          {labels.map(
            (s, i) =>
              (i % Math.ceil(labels.length / 24) === 0 || i === labels.length - 1) && (
                <text key={i} x={x(i)} y={182} textAnchor="middle">
                  {s}
                </text>
              ),
          )}
          {lines.map(({ name, color, points, dash }, k) => {
            if (off.includes(name)) return null
            const path = points.map((p, i) => (i ? "L" : "M") + x(i) + " " + y(p)).join(" ")
            return (
              <g key={name}>
                {!k && <path d={path + " L" + right + " " + bottom + "H" + left + "Z"} fill="url(#biFill)" />}
                {labels.length === 1 ? (
                  <rect
                    x={x(0) - 83 + 58 * k}
                    width={46}
                    y={y(points[0])}
                    height={bottom - y(points[0])}
                    fill={color}
                    rx="2"
                  />
                ) : (
                  <>
                    <path
                      d={path}
                      stroke={color}
                      fill="none"
                      strokeWidth={k ? 2 : 2.4}
                      strokeLinejoin="round"
                      strokeDasharray={dash ? "6 4" : ""}
                    />
                    {points.map((p, i) => (
                      <circle
                        key={i}
                        cx={x(i)}
                        cy={y(p)}
                        r={pos === i ? 4 : points.length > 32 ? 0 : 2.5}
                        fill="white"
                        stroke={color}
                        strokeWidth="1.6"
                      />
                    ))}
                  </>
                )}
              </g>
            )
          })}
          {pos !== undefined && (
            <line x1={x(pos)} x2={x(pos)} y1={10} y2={bottom} stroke="#a1afc6" strokeDasharray="3 4" />
          )}
        </svg>
        {pos !== undefined && pos < labels.length && (
          <div className="biTip" style={{ left: Math.min(68, x(pos) / 10.54 + 1) + "%" }}>
            <b>{labels[pos]}</b>
            {lines
              .filter((l) => !off.includes(l.name))
              .map((l) => (
                <div key={l.name} style={{ color: l.color }}>
                  {l.name}　{fmt(l.points[pos], amount)}
                </div>
              ))}
          </div>
        )}
      </div>
    </>
  )
}
