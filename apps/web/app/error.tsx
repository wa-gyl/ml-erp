"use client"
export default function PageError({ reset }: { reset: () => void }) {
  return (
    <div role="alert" className="m-4 rounded border border-red-200 bg-red-50 p-4 text-red-800">
      页面加载失败，请重试。如果问题持续，请联系管理员。
      <button className="ml-4 underline" onClick={reset}>
        重试
      </button>
    </div>
  )
}
