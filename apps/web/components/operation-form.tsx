import { useEffect, useState } from "react"
import Link from "next/link"
import { message, request, useOperations } from "./local-operations"

export function useResource<T>(path: string) {
  const [data, set] = useState<T>()
  const [error, warn] = useState("")
  useEffect(() => {
    const controller = new AbortController()
    request<T>(path, undefined, controller.signal).then(set).catch(e => {
      if (!controller.signal.aborted) warn(message(e))
    })
    return () => controller.abort()
  }, [path])
  return {data, loading: error ? <p className="cap6 red6" role="alert">{error}</p> : <p className="cap6">正在读取…</p>}
}

export function Propose({path, body, method, label="提交审批"}: {
  path:string; body:object; method?:string; label?:string
}) {
  const api = useOperations()!
  const [busy, wait] = useState(false)
  const [result, show] = useState<string>()
  return <div className="row6 flex-wrap">
    <button className="btn6 blue6" disabled={busy} onClick={async () => {
      wait(true)
      show(await api.propose(path,body,method))
      wait(false)
    }}>{label}</button>
    {result && <span className="red6" role="alert">{result}</span>}
    {result === "" && <Link className="link6" href="/approvals">已提交 · 去审批中心</Link>}
  </div>
}
