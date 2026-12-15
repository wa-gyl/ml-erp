export const hint = "本地模拟，不会提交平台"
export const brt = (ms: number) => new Date(ms - 10800000).toISOString().slice(0, 16).replace("T", " ")
