"use client"
import { useEffect, useState, useRef } from "react"
import Image from "next/image"
import {
  Clock3,
  Languages,
  Paperclip,
  Send,
  Headphones,
  Handshake,
  MessageSquareText,
  FileText,
  ChevronRight,
  BadgeAlert,
  Pencil,
  Plus,
  X,
} from "lucide-react"
import support from "@/mocks/support.json"
import products from "@/mocks/products.json"
import { detect, translate } from "@/lib/translation_adapter"
import "./support.css"

const { cases, categories, phrases, templates } = support
const tabs = ["全部", "未读", "待回复", "处理中", "已关闭"]
const labels = ["", "售前咨询", "投诉", "退货/退款", "评价/差评", "其他"]
const time = () =>
  new Date().toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "America/Sao_Paulo",
  })
type Message = { seller: boolean; text: string; at: string; translation?: string; file?: string }
const initial = cases.map((c, i) => ({
  ...c,
  log: [
    { at: "09:00", text: "平台登记 · " + c.type },
    { at: "09:05", text: "会话分配至 HLSBRASIL 客服" },
    { at: "09:10", text: "平台状态 · " + c.status },
  ],
  chat: c.messages.map(
    (m, j): Message => ({
      seller: m === 1 || m === 9,
      text: phrases[m][0],
      at: "09:" + String(56 - i * 6 + j),
    }),
  ),
  draft: "",
  file: "",
}))
type Ticket = (typeof initial)[number]
const done = (c: Ticket) => ["Resolved", "Closed"].includes(c.status)
function countdown(c: Ticket, elapsed: number) {
  if (done(c)) return "已结束"
  const n = c.minutes * 60 - elapsed
  return n <= 0
    ? "已超时"
    : [Math.floor(n / 3600), Math.floor(n / 60) % 60, n % 60].map((x) => String(x).padStart(2, "0")).join(":")
}
function Bubble({ msg, name }: { msg: Message; name: string }) {
  const [show, toggle] = useState(true)
  const lang = detect(msg.text)
  const [result, set] = useState(
    () => msg.translation || translate(msg.text, lang, lang === "pt-BR" ? "zh-CN" : "pt-BR"),
  )
  return (
    <div className={msg.seller ? "spMsg mine" : "spMsg"}>
      <span className="spAvatar">{msg.seller ? <Headphones size={17} /> : name[0]}</span>
      <div>
        <small>
          {msg.seller ? "HLSBRASIL" : name}　{msg.at}
        </small>
        <div className="spBubble">
          {msg.text && (
            <>
              <div className="spFlex">
                {msg.text}
                <button title="切换译文" onClick={() => toggle(!show)}>
                  {lang} · 译
                </button>
              </div>
              {show &&
                (result ? (
                  <div className="spTranslated">
                    {result}
                    <small>{lang === "pt-BR" ? "zh-CN" : "pt-BR"}</small>
                  </div>
                ) : (
                  <div className="spError">
                    翻译失败 · 离线词库未收录{" "}
                    <button
                      onClick={() => set(translate(msg.text, lang, lang === "pt-BR" ? "zh-CN" : "pt-BR"))}
                    >
                      重试
                    </button>
                  </div>
                ))}
            </>
          )}
          {msg.file && <div>📎 {msg.file}</div>}
        </div>
      </div>
    </div>
  )
}
export default function Support() {
  const [list, setList] = useState(initial)
  const [selected, select] = useState(initial[0].id)
  const [tab, setTab] = useState(0),
    [cat, setCat] = useState(0)
  const [claim, detail] = useState(false),
    [modal, open] = useState("")
  const [seconds, tick] = useState(0)
  const [library, save] = useState(templates)
  const [index, edit] = useState(0)
  const [auto, autoSet] = useState(true),
    [manual, setManual] = useState(false),
    [preview, show] = useState(true)
  const [attempt, retry] = useState(0)
  const log = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const start = Date.now()
    const timer = setInterval(() => tick(Math.floor((Date.now() - start) / 1000)), 1000)
    return () => clearInterval(timer)
  }, [])
  const matches = (item: Ticket, t: number, k = cat) =>
    (!k || item.category === k) &&
    [true, item.unread > 0, item.status === "Pending", item.status === "In Review", done(item)][t]
  const visible = list.filter((item) => matches(item, tab))
  const c = list.find((item) => item.id === selected)!
  const product = products[c.product]
  const last = c.chat.length
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight
  }, [selected, last, claim])
  function update(change: Partial<Ticket>) {
    setList(list.map((item) => (item === c ? { ...item, ...change } : item)))
  }
  function resetPreview() {
    setManual(false)
    show(true)
    retry(0)
  }
  function choose(item: Ticket) {
    if (tab === 1) setTab(0)
    select(item.id)
    detail(false)
    resetPreview()
    setList(list.map((x) => (x === item ? { ...x, unread: 0 } : x)))
  }
  function filter(t: number, k: number) {
    setTab(t)
    setCat(k)
    detail(false)
    resetPreview()
    const first = list.find((x) => matches(x, t, k))
    if (first) select(first.id)
  }
  const input = c.draft.trim()
  const needs = input && detect(input) === "zh-CN" && (auto || manual)
  const output = needs ? translate(input, "zh-CN", "pt-BR") : input
  function send() {
    if ((!output && !c.file) || output === null || done(c)) return
    update({
      chat: [
        ...c.chat,
        { text: output, seller: true, file: c.file, at: time(), translation: needs ? input : undefined },
      ],
      draft: "",
      file: "",
      status: "In Review",
      unread: 0,
    })
    resetPreview()
    setTab(0)
  }
  const photo = (
    <Image src={"/products/" + product.photo + ".jpg"} width={54} height={54} alt={product.name} />
  )
  const amount = "R$ " + c.price
  const actions = (more: boolean) => (
    <>
      {(more ? ["发起申诉", "退款", "拒绝"] : ["退款", "发起申诉"]).map((a) => (
        <button disabled={done(c)} key={a} onClick={() => open(a)}>
          {a}
        </button>
      ))}
    </>
  )
  return (
    <main className="sp">
      <div className="spBar spFlex">
        <strong>售后消息</strong>
        {tabs.map((t, i) => (
          <button key={t} aria-pressed={tab === i} onClick={() => filter(i, cat)}>
            {t} <span>{list.filter((x) => matches(x, i)).length}</span>
          </button>
        ))}
        <select aria-label="分类" value={cat} onChange={(e) => filter(tab, +e.target.value)}>
          {categories.map((v, i) => (
            <option key={v} value={i}>
              {v}
            </option>
          ))}
        </select>
        <small>巴西时间 UTC−3　·　模拟数据</small>
      </div>
      <div className="spLayout">
        <aside>
          <div className="spFlex spCap">
            <b>会话列表</b>
            <small>{visible.length} 个会话</small>
            <Handshake size={16} /> Mercado Livre
          </div>
          {visible.map((x) => {
            const msg = x.chat[x.chat.length - 1]
            return (
              <button className="spRow" key={x.id} aria-current={x === c} onClick={() => choose(x)}>
                <span
                  className="spAvatar"
                  style={{
                    background: ["#dceaff", "#e6e1fa", "#cef1eb", "#ffeada"][
                      cases.findIndex((y) => y.id === x.id) % 4
                    ],
                  }}
                >
                  {x.name
                    .split(" ")
                    .map((s) => s[0])
                    .join("")}
                  <Handshake aria-label="Mercado Livre" size={17} />
                </span>
                <div>
                  <div className="spFlex">
                    <b>{x.name}</b>
                    <small>{msg.at}</small>
                  </div>
                  <small>
                    {products[x.product].sku} · #{x.id}
                  </small>
                  <div className="spFlex">
                    <span className="spSummary">{msg.text || msg.file}</span>
                    {x.unread > 0 && <em>{x.unread}</em>}
                  </div>
                  <div className="spFlex">
                    <span className="spTag">{labels[x.category]}</span>
                    <span className={x.minutes * 60 - seconds < 7200 && !done(x) ? "spUrgent" : "spDue"}>
                      {!done(x) && (x.minutes * 60 - seconds < 7200 ? "紧急" : "常规")} <Clock3 size={12} />{" "}
                      {countdown(x, seconds)}
                    </span>
                  </div>
                </div>
              </button>
            )
          })}
          {!visible.length && <p>暂无符合条件的会话</p>}
        </aside>
        {visible.length === 0 ? (
          <section className="spEmpty">暂无消息</section>
        ) : (
          <section className="spThread">
            <div className="spFlex spHead">
              <b>{c.name}</b>
              <span className="spTag">{categories[c.category]}</span>
              <div className="spSwitch">
                <button aria-pressed={!claim} onClick={() => detail(false)}>
                  <MessageSquareText size={14} /> 消息对话
                </button>
                <button aria-pressed={claim} onClick={() => detail(true)}>
                  <FileText size={14} /> 投诉详情
                </button>
              </div>
            </div>
            <div className="spOrder spFlex">
              {photo}
              <div>
                <b>{product.name}</b>
                <small>
                  {product.sku}　售价 {amount}
                </small>
              </div>
              <div>
                <span>#{c.id}</span>
                <small>
                  {c.shipping} · 订单金额 {amount}
                </small>
              </div>
              <button onClick={() => open("查看订单")}>查看订单</button>
              {actions(false)}
            </div>
            {claim ? (
              <div className="spClaim">
                <div className="spFlex spNotice">
                  <BadgeAlert size={19} />
                  <b>{c.type}</b>
                  <span className="spTag">{c.status}</span>
                  <span>
                    平台处理时限　<strong>{countdown(c, seconds)}</strong>
                  </span>
                </div>
                <div className="spColumns">
                  <div>
                    <h3>买家诉求</h3>
                    <dl>
                      {[
                        ["投诉类型", c.type],
                        ["买家主张", c.request],
                        ["诉求金额", [2, 3].includes(c.category) ? amount : "无"],
                        ["愿意退货", c.returns],
                      ].map(([k, v]) => (
                        <div key={k}>
                          <dt>{k}</dt>
                          <dd>{v}</dd>
                        </div>
                      ))}
                    </dl>
                    <h3>证据图片</h3>
                    {c.product === 0 && c.category === 2 ? (
                      <button className="spEvidence" onClick={() => open("证据图片")}>
                        {photo} 买家上传 · fone.jpg <ChevronRight size={14} />
                      </button>
                    ) : (
                      "暂无附件"
                    )}
                  </div>
                  <div>
                    <h3>历史处理记录</h3>
                    {[...c.log].reverse().map((entry, i) => (
                      <div className="spEvent" key={i}>
                        <small>{entry.at} · BRT</small>
                        {entry.text}
                      </div>
                    ))}
                  </div>
                </div>
                <div className="spActions spFlex">
                  {actions(true)}
                  <small>模拟处理 · 仅提交审批，不执行实际操作</small>
                </div>
              </div>
            ) : (
              <>
                <div className="spChat" key={c.id} ref={log}>
                  {c.chat.map((msg, i) => (
                    <Bubble key={i} msg={msg} name={c.name} />
                  ))}
                </div>
                {done(c) ? (
                  <p>会话已结束</p>
                ) : (
                  <div className="spComposer">
                    <div className="spFlex">
                      <b>快捷回复</b>
                      {library.map(([title, text], i) => (
                        <span className="spTemplate" key={i}>
                          <button
                            onClick={() => {
                              update({ draft: text })
                              resetPreview()
                              setManual(true)
                            }}
                          >
                            {title}
                          </button>
                          <button
                            aria-label={"编辑" + title}
                            onClick={() => {
                              edit(i)
                              open("编辑模板")
                            }}
                          >
                            <Pencil size={12} />
                          </button>
                        </span>
                      ))}
                      <button
                        onClick={() => {
                          edit(library.length)
                          open("新建模板")
                        }}
                      >
                        <Plus size={14} />
                        新建模板
                      </button>
                    </div>
                    <textarea
                      aria-label="回复内容"
                      placeholder="输入中文或葡语回复…"
                      value={c.draft}
                      onChange={(e) => {
                        update({ draft: e.target.value })
                        resetPreview()
                      }}
                    />
                    {input && (
                      <div className="spPreview">
                        {detect(input)}{" "}
                        {needs && output && (
                          <>
                            <button onClick={() => show(!preview)}>
                              {preview ? "→ pt-BR · 查看原文" : "查看译文"}
                            </button>
                            　{preview ? output : input}
                          </>
                        )}
                        {needs && !output && (
                          <span className="spError">
                            翻译失败 · 词库未收录，请修改或输入葡语{" "}
                            <button onClick={() => retry(attempt + 1)}>重试 {attempt || ""}</button>
                          </span>
                        )}
                      </div>
                    )}
                    <div className="spFlex spFoot">
                      <label>
                        <Paperclip size={16} />
                        附件
                        <input
                          hidden
                          type="file"
                          onChange={(e) => {
                            update({ file: e.target.files?.[0]?.name || "" })
                            e.target.value = ""
                          }}
                        />
                      </label>
                      {c.file && <button onClick={() => update({ file: "" })}>{c.file} ×</button>}
                      <label>
                        <input
                          type="checkbox"
                          checked={auto}
                          onChange={() => {
                            autoSet(!auto)
                            resetPreview()
                          }}
                        />
                        自动翻译成葡语
                      </label>
                      <button
                        onClick={() => {
                          setManual(true)
                          show(true)
                          retry(attempt + 1)
                        }}
                        disabled={!input || detect(input) === "pt-BR"}
                      >
                        <Languages size={15} />
                        译成葡语
                      </button>
                      <button
                        className="spPrimary"
                        onClick={send}
                        disabled={output === null || (!output && !c.file)}
                      >
                        <Send size={14} />
                        发送
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </section>
        )}
      </div>
      {modal && (
        <dialog
          ref={(node) => {
            if (node && !node.open) node.showModal()
          }}
          onCancel={() => open("")}
        >
          <div className="spFlex">
            <b>{modal}</b>
            <button aria-label="关闭" onClick={() => open("")}>
              <X size={18} />
            </button>
          </div>
          {modal.endsWith("模板") ? (
            <form
              onSubmit={(event) => {
                event.preventDefault()
                const data = new FormData(event.currentTarget)
                const copy = [...library]
                copy[index] = ["title", "body"].map((key) => String(data.get(key)).trim())
                save(copy)
                open("")
              }}
            >
              <input
                required
                name="title"
                pattern=".*\S.*"
                maxLength={12}
                placeholder="模板名称"
                defaultValue={library[index]?.[0]}
              />
              <textarea
                required
                name="body"
                placeholder="中文或葡语内容"
                defaultValue={library[index]?.[1]}
                onChange={(e) => e.target.setCustomValidity(e.target.value.trim() ? "" : "请输入内容")}
              />
              <button className="spPrimary">保存模板</button>
            </form>
          ) : modal === "查看订单" ? (
            <div>
              {photo}
              {product.name} · {product.sku}
              <p>
                #{c.id} · {c.name} · {c.shipping} · {amount}
              </p>
            </div>
          ) : modal === "证据图片" ? (
            <Image alt="商品证据" src={"/products/" + product.photo + ".jpg"} width={300} height={300} />
          ) : (
            <>
              <p>
                将为 {c.name} 的订单 #{c.id} 提交{modal}审批（模拟）。
              </p>
              <button
                className="spPrimary"
                onClick={() => {
                  update({
                    status: "In Review",
                    log: [...c.log, { at: time(), text: modal + " · 已提交审批（模拟）" }],
                    unread: 0,
                  })
                  setTab(0)
                  detail(true)
                  open("")
                }}
              >
                确认提交审批
              </button>
            </>
          )}
        </dialog>
      )}
    </main>
  )
}
