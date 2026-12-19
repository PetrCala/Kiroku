export const configA = {  alpha:"one",beta : 'two',
    gamma: [1,2,3,],  nested:{deep:true,   value :  null}
}
export function addA(a:number,b:number){return a+b}
function someLongFunctionName(...args: unknown[]) { return args }
export const longCall = someLongFunctionName("argument number one","argument number two","argument number three",4)
export const mapped = [1,2,3].map((n) => n+1)
export const typed = [1,2,3].map((n: number) => n*2)
