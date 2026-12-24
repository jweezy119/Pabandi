import{j as t}from"./react-Box1sH94.js";import{g as l}from"./PrivyProvider-DfPCVm4a.js";import{l as j,m as c,o as d,i as m}from"./ethers-CxEgrq2M-_HFcJAXe.js";import{r as g}from"./getFormattedUsdFromLamports-BmYfYx64-CRfFfAIv.js";import{t as $}from"./transaction-oglazAWT-CWh7X8Ll.js";import{bY as k,df as y}from"./useWallets-CWNYAw7o-C6Ay2Cpa.js";const D=({weiQuantities:e,tokenPrice:n,tokenSymbol:o})=>{let i=c(e),r=n?d(i,n):void 0,s=m(i,o);return t.jsx(a,{children:r||s})},F=({weiQuantities:e,tokenPrice:n,tokenSymbol:o})=>{let i=c(e),r=n?d(i,n):void 0,s=m(i,o);return t.jsx(a,{children:r?t.jsxs(t.Fragment,{children:[t.jsx(S,{children:"USD"}),r==="<$0.01"?t.jsxs(h,{children:[t.jsx(p,{children:"<"}),"$0.01"]}):r]}):s})},I=({quantities:e,tokenPrice:n,tokenSymbol:o="SOL",tokenDecimals:i=9})=>{let r=e.reduce((f,u)=>f+u,0n),s=n&&o==="SOL"&&i===9?g(r,n):void 0,x=o==="SOL"&&i===9?$(r):`${k(r,i)} ${o}`;return t.jsx(a,{children:s?t.jsx(t.Fragment,{children:s==="<$0.01"?t.jsxs(h,{children:[t.jsx(p,{children:"<"}),"$0.01"]}):s}):x})};let a=l.span`
  font-size: 14px;
  line-height: 140%;
  display: flex;
  gap: 4px;
  align-items: center;
`,S=l.span`
  font-size: 12px;
  line-height: 12px;
  color: var(--privy-color-foreground-3);
`,p=l.span`
  font-size: 10px;
`,h=l.span`
  display: flex;
  align-items: center;
`;function v(e,n){return`https://explorer.solana.com/account/${e}?chain=${n}`}const Q=e=>t.jsx(b,{href:e.chainType==="ethereum"?j(e.chainId,e.walletAddress):v(e.walletAddress,e.chainId),target:"_blank",children:y(e.walletAddress)});let b=l.a`
  &:hover {
    text-decoration: underline;
  }
`;export{Q as S,I as f,F as h,D as p};
