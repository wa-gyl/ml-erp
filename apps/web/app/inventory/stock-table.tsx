import { useState } from "react"
import { Empty } from "@/components/panel"
import { SearchBox, Select } from "@/components/ops"
import { product, readMock } from "@/lib/adapter"
import { dateAt } from "@/lib/bi"
const stock = readMock("stock")
const warehouses = Array.from(new Set(stock.map((x) => x.warehouse)))
const sampleCounts = [0, -2, 3, 0, 0, -1, 0, 2, 0, 0]
export default function StockTable({ count }: { count: boolean }) {
  const [warehouse, select] = useState(""),
    [status, filter] = useState(""),
    [query, search] = useState("")
  const types = count ? ["账实相符", "盘盈", "盘亏"] : ["采购入库", "销售出库"]
  const rows = stock
    .map((x, i) => {
      const delta = count ? sampleCounts[i] : i % 2 || !x.onHand ? -3 - i : 10 + i
      const before = count ? x.onHand : x.onHand - delta
      const state = count ? types[delta === 0 ? 0 : delta > 0 ? 1 : 2] : types[delta > 0 ? 0 : 1]
      return {
        ...x,
        delta,
        before,
        state,
        id: (count ? "PD" : "LS") + "-2612" + (100 + i),
        date: dateAt(-Math.floor(i / 3)),
        name: product(x.sku).name,
      }
    })
    .filter(
      (x) =>
        (!warehouse || x.warehouse === warehouse) &&
        (!status || x.state === status) &&
        [x.id, x.sku, x.name].join(" ").toLowerCase().includes(query.trim().toLowerCase()),
    )
  return (
    <section className="panel stockRecords">
      <div className="rowTools p-4">
        <SearchBox value={query} set={search} label="搜索单号、SKU 或商品" />
        <Select label="全部仓库" items={warehouses} value={warehouse} set={select} />
        <Select label={count ? "盘点结果" : "流水类型"} items={types} value={status} set={filter} />
        <small className="ml-auto text-slate-500">共 {rows.length} 条 · 模拟数据</small>
      </div>
      <table className="gridtable">
        <thead>
          <tr>
            {[
              count ? "盘点单号" : "流水单号",
              "日期",
              "仓库",
              "商品 / SKU",
              count ? "账面库存" : "变动前",
              count ? "实盘库存" : "变动后",
              count ? "差异" : "变动量",
              count ? "结果" : "业务类型",
            ].map((t) => (
              <th key={t}>{t}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td>{r.id}</td>
              <td>{r.date}</td>
              <td>{r.warehouse}</td>
              <td>
                {r.name}
                <small>{r.sku}</small>
              </td>
              <td>{r.before}</td>
              <td>{r.before + r.delta}</td>
              <td>
                {r.delta > 0 ? "+" : ""}
                {r.delta}
              </td>
              <td>
                <span className={"badge " + (r.delta < 0 ? "amber" : "")}>{r.state}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!rows.length && <Empty label="无匹配记录" />}
    </section>
  )
}
