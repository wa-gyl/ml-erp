"use client"
import Image from "next/image"
import { useState } from "react"
import { Drawer } from "@/components/panel"
import { Propose } from "@/components/operation-form"
import { useOperations } from "@/components/local-operations"
import { Spark } from "./chart"
import { sum } from "@/lib/bi"
import { Stats, usePeriod, missing } from "./period"
import { Product, Fact, cents, useFacts } from "./facts"

const fields = {
  price: "均价 R$",
  qty: "销量",
  sales: "销售额 R$",
  visits: "访问数",
  state: "销售状态",
  ncm: "NCM",
}
type Field = keyof typeof fields
const metrics = Object.keys(fields) as Field[]
const groups = ["按变体", "按父体", "按familyID"]
function total(facts: Fact[]) {
  const qty = facts.length ? sum(facts.map((h) => h.qty)) : null
  const money = cents(facts)
  return {
    qty,
    price: qty ? (money / qty / 100).toFixed(2) : null,
    sales: facts.length ? (money / 100).toFixed(2) : null,
    visits: facts.length && facts.every((h) => h.visits != null) ? sum(facts.map((h) => h.visits!)) : null,
  }
}
type Result = { rows: (Product & ReturnType<typeof total>)[]; day: string }
function download(result: Result, visible: Field[]) {
  const lines = [
    ["日期", "SKU", "商品名称", "平台链接", "变体", ...visible.map((k) => fields[k])],
    ...result.rows.map((r) => [result.day, r.sku, r.name, r.item, r.variant, ...visible.map((k) => r[k])]),
  ]
  const csv = lines
    .map((row) =>
      row
        .map((x) => {
          const text = String(x ?? missing).replace(/"/g, '""')
          return '"' + (/^[=+@-]/.test(text) ? "'" : "") + text + '"'
        })
        .join(","),
    )
    .join("\r\n")
  const link = document.createElement("a")
  link.href = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }))
  link.download = "商品分析-" + result.day + ".csv"
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}

const blank = { search: "", minimum: "", maximum: "" }
export default function Products() {
  const period = usePeriod("商品分析")
  const api = useOperations()
  const [filter, apply] = useState(blank)
  const [group, choose] = useState(0)
  const [custom, toggle] = useState(false)
  const [hidden, hide] = useState<Field[]>(["ncm"])
  const [selected, open] = useState<Product>()
  const [index, go] = useState(0)
  const { search, minimum, maximum } = filter
  const invalid =
    maximum && Number(minimum) > Number(maximum) ? "&minimum=" + minimum + "&maximum=" + maximum : ""
  const { rows, error } = useFacts(period, invalid)
  const buckets = new Map<string, Product[]>()
  for (const r of rows ?? []) {
    if (![r.sku, r.item, r.name, r.family].some((v) => v?.toLowerCase().includes(search.toLowerCase())))
      continue
    const key = [r.sku, r.item, r.family][group] || r.sku
    buckets.set(key, [...(buckets.get(key) || []), r])
  }
  const data = Array.from(buckets, ([key, items]) => {
    const r = items[0],
      history = items.flatMap((x) => x.history)
    const now = history.filter((x) => x.day >= period.from)
    return {
      ...r,
      history,
      ...total(now),
      now,
      items,
      key,
      sku: items.map((x) => x.sku).join(" / "),
      variant: group ? ([r.sku, r.item, r.family][group] ?? missing) : r.variant,
      state: items.every((x) => x.state === r.state) ? r.state : null,
      ncm: items.length === 1 ? r.ncm : null,
    }
  }).filter(
    (r) =>
      (!minimum || (r.qty != null && r.qty >= +minimum)) &&
      (!maximum || (r.qty != null && r.qty <= +maximum)),
  )
  function stats(prev: boolean) {
    const facts = data.flatMap((r) => (prev ? r.history.filter((h) => h.day < period.from) : r.now))
    if (prev && new Set(data.flatMap((r) => r.history.map((h) => h.day))).size < period.dates.length)
      return Array(6).fill(null)
    const t = total(facts)
    return [
      prev ? null : data.length,
      prev || data.some((r) => !r.state) ? null : data.filter((r) => r.state === "在售").length,
      t.price ? +t.price : null,
      t.qty,
      t.sales ? +t.sales : null,
      t.visits,
    ]
  }
  const bands = [0, 50, 100, 150, 200].map(
    (min, i) =>
      data.filter((r) => r.price != null && +r.price >= min && (i === 4 || +r.price < min + 50)).length,
  )
  const visible = metrics.filter((k) => !hidden.includes(k))
  const page = Math.min(index, Math.max(0, Math.ceil(data.length / 10) - 1))
  return (
    <main className="desk">
      {period.picker}
      {error && (
        <p className="red6 cap6" role="alert">
          {error}
        </p>
      )}
      {rows && (
        <>
          <Stats
            labels={["商品组数", "当前在售组", "成交均价 (BRL)", "销量", "销售额 (BRL)", "访问数"]}
            values={stats(false)}
            previous={stats(true)}
            money={[2, 4]}
          />
          <section className="box6 cap6">
            <h2>
              成交价分布 <small>按组成交均价 · BRL　仅计有成交的分组</small>
              <small className="push6">
                日报覆盖 {data.reduce((n, r) => n + r.now.length, 0)} /{" "}
                {data.reduce((n, r) => n + r.items.length, 0) * period.length} SKU 日
              </small>
            </h2>
            {bands.some(Boolean) ? (
              <div className="whBands">
                {bands.map((n, i) => (
                  <div key={i}>
                    {n}
                    <i style={{ height: (90 * n) / Math.max(...bands) }} />
                    {["低于 50", "50 – 99.99", "100 – 149.99", "150 – 199.99", "200 及以上"][i]}
                  </div>
                ))}
              </div>
            ) : (
              <p className="empty6">{data.length ? missing : "暂无匹配商品"}</p>
            )}
          </section>
        </>
      )}
      <section className="box6 scroll6">
        <div className="row6 cap6">
          <h2>商品明细</h2>
          {groups.map((g, i) => (
            <button
              key={g}
              className="btn6"
              disabled={i === 2 && !!api}
              aria-pressed={i === group}
              onClick={() => {
                choose(i)
                go(0)
              }}
            >
              {g}
              {api && i === 2 ? " · " + missing : ""}
            </button>
          ))}
          <button className="link6 push6" onClick={() => toggle(!custom)}>
            自定义指标
          </button>
          <button
            className="btn6"
            disabled={!data.length}
            onClick={() => download({ day: period.from + "至" + period.to, rows: data }, visible)}
          >
            导出明细
          </button>
        </div>
        <form
          className="row6 cap6"
          onReset={() => {
            apply(blank)
            go(0)
          }}
          onSubmit={(e) => {
            e.preventDefault()
            apply(Object.fromEntries(new FormData(e.currentTarget)) as typeof blank)
            go(0)
          }}
        >
          销量 <input className="w-20" name="minimum" aria-label="最低销量" type="number" min="0" /> 至
          <input className="w-20" name="maximum" aria-label="最高销量" type="number" min="0" />
          <input className="w-60" name="search" placeholder="SKU、商品名称、平台链接" />
          <button className="btn6 blue6">查询</button>
          <button type="reset" className="btn6">
            重置
          </button>
        </form>
        {custom && (
          <div className="row6 cap6">
            {metrics.map((k) => (
              <label key={k}>
                <input
                  type="checkbox"
                  checked={!hidden.includes(k)}
                  onChange={() => hide(hidden.includes(k) ? hidden.filter((i) => i !== k) : [...hidden, k])}
                />{" "}
                {fields[k]}
              </label>
            ))}
          </div>
        )}
        <table>
          <thead>
            <tr>
              <th>商品名称 / SKU</th>
              <th>平台链接 / 变体</th>
              {visible.map((k) => (
                <th key={k}>{fields[k]}</th>
              ))}
              <th>销量趋势</th>
              {api && <th>操作</th>}
            </tr>
          </thead>
          <tbody>
            {data.slice(page * 10, page * 10 + 10).map((r) => {
              const points = period.dates
                .slice(period.length)
                .map((d) => total(r.now.filter((h) => h.day === d)).qty)
              return (
                <tr key={r.key}>
                  <td>
                    <div className="row6">
                      {r.photo != null && (
                        <Image
                          unoptimized
                          alt=""
                          width={32}
                          height={32}
                          src={"/products/" + r.photo + ".jpg"}
                        />
                      )}
                      <div>
                        {r.name}
                        <small>{r.sku}</small>
                      </div>
                    </div>
                  </td>
                  <td>
                    {r.item ?? missing}
                    <small>{r.variant}</small>
                  </td>
                  {visible.map((k) => (
                    <td key={k}>{r[k] ?? missing}</td>
                  ))}
                  <td>
                    {points.length > 1 && points.every((n) => n != null) ? (
                      <Spark points={points as number[]} />
                    ) : (
                      missing
                    )}
                  </td>
                  {api && (
                    <td>
                      {r.items.map((item) => (
                        <button key={item.id} className="link6" onClick={() => open(item)}>
                          {r.items.length > 1 ? item.sku : ""}编辑 / 历史
                        </button>
                      ))}
                    </td>
                  )}
                </tr>
              )
            })}
          </tbody>
        </table>
        {!data.length ? (
          <p className="empty6">{error ? "请修正条件后重试" : rows ? "暂无匹配商品" : "正在读取日报…"}</p>
        ) : (
          <div className="cap6 row6 justify-end">
            <button className="btn6" disabled={!page} onClick={() => go(page - 1)}>
              上一页
            </button>
            {page + 1} / {Math.ceil(data.length / 10)}
            <button className="btn6" disabled={(page + 1) * 10 >= data.length} onClick={() => go(page + 1)}>
              下一页
            </button>
          </div>
        )}
      </section>
      {selected && <Editor product={selected} close={() => open(undefined)} />}
    </main>
  )
}
function Editor({ product: r, close }: { product: Product; close: () => void }) {
  const [name, edit] = useState(r.name)
  const [id] = useState(() => crypto.randomUUID())
  return (
    <Drawer title={"商品历史 · " + r.sku} close={close}>
      <div className="cap6 space-y-3">
        <h2>内部商品名称</h2>
        <input className="w-full" aria-label="商品名称" value={name} onChange={(e) => edit(e.target.value)} />
        <Propose
          path={"ops/products/" + r.id}
          method="PATCH"
          body={{ name, request_id: id }}
          label="提交名称审批"
        />
        <h2>近 7 日明细</h2>
        <table>
          <thead>
            <tr>
              <th>日期</th>
              <th>销量</th>
              <th>销售额 R$</th>
              <th>访问数</th>
            </tr>
          </thead>
          <tbody>
            {r.history.slice(0, 7).map((d) => (
              <tr key={d.day}>
                <td>{d.day}</td>
                <td>{d.qty}</td>
                <td>{d.sales}</td>
                <td>{d.visits}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!r.history.length && <p>{missing}</p>}
      </div>
    </Drawer>
  )
}
