import{r as p,j as e}from"./react-CYcAy0-I.js";import{b as t}from"./PrivyProvider-ClsDM6ha.js";import{dg as m}from"./useWallets-CZJaF_gn-RAJjK8iM.js";import{b as d}from"./ModalHeader-Cpr12QDv-BcyMDg_L.js";import{C as x}from"./check-mfTQmJdi.js";import{C as f}from"./copy-Dj4YfIT0.js";const k=({address:r,showCopyIcon:i,url:n,className:a})=>{let[o,c]=p.useState(!1);function l(s){s.stopPropagation(),navigator.clipboard.writeText(r).then((()=>c(!0))).catch(console.error)}return p.useEffect((()=>{if(o){let s=setTimeout((()=>c(!1)),3e3);return()=>clearTimeout(s)}}),[o]),e.jsxs(h,n?{children:[e.jsx(j,{title:r,className:a,href:`${n}/address/${r}`,target:"_blank",children:m(r)}),i&&e.jsx(d,{onClick:l,size:"sm",style:{gap:"0.375rem"},children:e.jsxs(e.Fragment,o?{children:["Copied",e.jsx(x,{size:16})]}:{children:["Copy",e.jsx(f,{size:16})]})})]}:{children:[e.jsx(g,{title:r,className:a,children:m(r)}),i&&e.jsx(d,{onClick:l,size:"sm",style:{gap:"0.375rem",fontSize:"14px"},children:e.jsxs(e.Fragment,o?{children:["Copied",e.jsx(x,{size:14})]}:{children:["Copy",e.jsx(f,{size:14})]})})]})};let h=t.span`
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
`,g=t.span`
  font-size: 14px;
  font-weight: 500;
  color: var(--privy-color-foreground);
`,j=t.a`
  font-size: 14px;
  color: var(--privy-color-foreground);
  text-decoration: none;

  &:hover {
    text-decoration: underline;
  }
`;export{k as p};
