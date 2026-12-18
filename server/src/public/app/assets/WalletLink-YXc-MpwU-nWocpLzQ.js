import{j as t}from"./react-CYcAy0-I.js";import{b as l}from"./PrivyProvider-ClsDM6ha.js";import{l as j,m as a,o as d,c as m}from"./ethers-P5gD0HNb-BD_7zpUe.js";import{r as $}from"./getFormattedUsdFromLamports-De3U9GlO-C446pzMl.js";import{t as g}from"./transaction-BNTP-bFm-CrebgH-D.js";import{bZ as k,dg as y}from"./useWallets-CZJaF_gn-RAJjK8iM.js";const D=({weiQuantities:e,tokenPrice:n,tokenSymbol:o})=>{let i=a(e),r=n?d(i,n):void 0,s=m(i,o);return t.jsx(c,{children:r||s})},F=({weiQuantities:e,tokenPrice:n,tokenSymbol:o})=>{let i=a(e),r=n?d(i,n):void 0,s=m(i,o);return t.jsx(c,{children:r?t.jsxs(t.Fragment,{children:[t.jsx(S,{children:"USD"}),r==="<$0.01"?t.jsxs(h,{children:[t.jsx(p,{children:"<"}),"$0.01"]}):r]}):s})},I=({quantities:e,tokenPrice:n,tokenSymbol:o="SOL",tokenDecimals:i=9})=>{let r=e.reduce(((f,u)=>f+u),0n),s=n&&o==="SOL"&&i===9?$(r,n):void 0,x=o==="SOL"&&i===9?g(r):`${k(r,i)} ${o}`;return t.jsx(c,{children:s?t.jsx(t.Fragment,{children:s==="<$0.01"?t.jsxs(h,{children:[t.jsx(p,{children:"<"}),"$0.01"]}):s}):x})};let c=l.span`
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
`;function b(e,n){return`https://explorer.solana.com/account/${e}?chain=${n}`}const Q=e=>t.jsx(v,{href:e.chainType==="ethereum"?j(e.chainId,e.walletAddress):b(e.walletAddress,e.chainId),target:"_blank",children:y(e.walletAddress)});let v=l.a`
  &:hover {
    text-decoration: underline;
  }
`;export{Q as S,I as f,F as h,D as p};
