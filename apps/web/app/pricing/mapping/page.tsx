"use client"
import { useOperations } from "@/components/local-operations"
import LocalMapping from "./local-mapping"
import { useState } from "react"
import Image from "next/image"
import { Link2 } from "lucide-react"
import { Page, Empty } from "@/components/panel"
import { SearchBox, Select, Modal } from "@/components/ops"
import { product, readMock } from "@/lib/adapter"
import { useLocal } from "@/lib/local"
import { pairState } from "@/lib/operations"

const pairs = readMock("mapping"),
  stock = readMock("stock").filter((s) => s.warehouse !== "圣保罗自有仓")
export default function Mapping() {
  return useOperations() ? <LocalMapping /> : <DemoMapping />
}

function DemoMapping() {
  const [links, save] = useLocal("p2.mapping", pairs)
  const [query, search] = useState(""),
    [status, filter] = useState(""),
    [selected, edit] = useState<(typeof pairs)[number]>(),
    [unit, choose] = useState("")
  const rows = links.map((p) => ({ ...p, state: pairState(p, links) }))
  const visible = rows.filter(
    (r) =>
      (!status || status === r.state) &&
      [r.sku, r.unit, r.listing, product(r.sku).name]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  )
  const chosen = stock.find((s) => s.unit === unit)
  return (
    <Page title="配对管理">
      <section className="panel">
        <div className="tools">
          <SearchBox label="搜索平台 SKU、链接或仓库 SKU" value={query} set={search} />
          <Select label="全部状态" value={status} set={filter} items={["已配对", "未映射", "冲突"]} />
          <span className="muted ml-auto">
            共 {visible.length} 条 · 未映射 {rows.filter((r) => !r.unit).length} 条
          </span>
        </div>
        <table className="gridtable mapping">
          <thead>
            <tr>
              {["平台 SKU", "平台链接 / 变体", "仓库 SKU", "仓库来源", "状态", "最近同步时间", "操作"].map(
                (s) => (
                  <th key={s}>{s}</th>
                ),
              )}
            </tr>
          </thead>
          <tbody>
            {visible.map((r) => (
              <tr key={r.sku} className={r.unit ? "" : "unmapped"}>
                <td>
                  <div className="flex items-center gap-3">
                    <Image
                      unoptimized
                      alt=""
                      width={36}
                      height={36}
                      src={"/products/" + product(r.sku).photo + ".jpg"}
                    />
                    <b>{r.sku}</b>
                  </div>
                </td>
                <td>
                  {r.listing}
                  <small>{r.variant}</small>
                </td>
                <td>{r.unit || "—"}</td>
                <td>{r.source}</td>
                <td>
                  <span className={"badge " + (r.state === "冲突" ? "red" : r.unit ? "" : "amber")}>
                    {r.state}
                  </span>
                </td>
                <td>今天 {r.time}</td>
                <td>
                  <button
                    className={r.unit ? "textLink" : "pairBtn"}
                    onClick={() => {
                      edit(r)
                      choose("")
                    }}
                  >
                    {!r.unit ? "去配对" : r.state === "冲突" ? "处理冲突" : "修改"}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!visible.length && <Empty label="未找到匹配的配对记录" />}
      </section>
      {selected && (
        <Modal title="配对仓库 SKU" close={() => edit(undefined)}>
          <div className="formBody">
            <b>
              {selected.sku} · {product(selected.sku).name}
            </b>
            <p>
              {selected.listing} / {selected.variant}
            </p>
            <Select
              label="请选择仓库 SKU"
              items={stock
                .filter(
                  (s) =>
                    !links.some(
                      (r) => r.sku !== selected.sku && r.unit === s.unit && r.source === s.warehouse,
                    ),
                )
                .map((s) => s.unit)}
              value={unit}
              set={choose}
            />
            {chosen && (
              <p>
                {chosen.warehouse} · {product(chosen.sku).name}
              </p>
            )}
            <footer>
              <button className="outlineBtn" onClick={() => edit(undefined)}>
                取消
              </button>
              <button
                className="primary"
                disabled={!chosen}
                onClick={() => {
                  if (chosen) {
                    save(
                      links.map((r) =>
                        r.sku === selected.sku ? { ...r, unit: chosen.unit, source: chosen.warehouse } : r,
                      ),
                    )
                    edit(undefined)
                  }
                }}
              >
                <Link2 size={16} />
                确认配对
              </button>
            </footer>
          </div>
        </Modal>
      )}
    </Page>
  )
}
