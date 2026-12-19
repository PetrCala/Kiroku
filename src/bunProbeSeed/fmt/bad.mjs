import path from "node:path"
export const p = path.join("a","b")
export default function(a,b){ return [a,b].map((v) => v+1) }
