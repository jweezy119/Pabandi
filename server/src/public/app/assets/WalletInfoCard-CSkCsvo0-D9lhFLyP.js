import{r as m,j as e}from"./react-CYcAy0-I.js";import{b as r}from"./PrivyProvider-ClsDM6ha.js";import{b as d}from"./ModalHeader-Cpr12QDv-BcyMDg_L.js";import{e as f}from"./ErrorMessage-D8VaAP5m-51AI-kDB.js";import{r as x}from"./LabelXs-oqZNqbm_-DNHvYq27.js";import{p as h}from"./Address-D5tC5qEI-BGE5g2aO.js";import{d as j}from"./shared-FM0rljBt-CMBmfpzl.js";import{C as g}from"./check-mfTQmJdi.js";import{C as u}from"./copy-Dj4YfIT0.js";let v=r(j)`
  && {
    padding: 0.75rem;
    height: 56px;
  }
`,y=r.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
`,C=r.div`
  display: flex;
  flex-direction: column;
  gap: 0;
`,b=r.div`
  font-size: 12px;
  line-height: 1rem;
  color: var(--privy-color-foreground-3);
`,w=r(x)`
  text-align: left;
  margin-bottom: 0.5rem;
`,z=r(f)`
  margin-top: 0.25rem;
`,E=r(d)`
  && {
    gap: 0.375rem;
    font-size: 14px;
  }
`;const S=({errMsg:t,balance:s,address:n,className:c,title:a,showCopyButton:p=!1})=>{let[o,l]=m.useState(!1);return m.useEffect((()=>{if(o){let i=setTimeout((()=>l(!1)),3e3);return()=>clearTimeout(i)}}),[o]),e.jsxs("div",{children:[a&&e.jsx(w,{children:a}),e.jsx(v,{className:c,$state:t?"error":void 0,children:e.jsxs(y,{children:[e.jsxs(C,{children:[e.jsx(h,{address:n,showCopyIcon:!1}),s!==void 0&&e.jsx(b,{children:s})]}),p&&e.jsx(E,{onClick:function(i){i.stopPropagation(),navigator.clipboard.writeText(n).then((()=>l(!0))).catch(console.error)},size:"sm",children:e.jsxs(e.Fragment,o?{children:["Copied",e.jsx(g,{size:14})]}:{children:["Copy",e.jsx(u,{size:14})]})})]})}),t&&e.jsx(z,{children:t})]})};export{S as j};
