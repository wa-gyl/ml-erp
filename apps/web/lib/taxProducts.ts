import variants from "@/mocks/ncm-variants.json"
import { readMock } from "./adapter"

const base = readMock("products")
export const taxProducts = [
  ...base,
  ...variants.flatMap((variant, i) =>
    base
      .filter((p) => !p.bom)
      .map((p) => ({
        ...p,
        sku: p.sku + "-" + (i + 1),
        name: p.name.split(" · ")[0] + " · " + variant,
      })),
  ),
].slice(0, 50)
