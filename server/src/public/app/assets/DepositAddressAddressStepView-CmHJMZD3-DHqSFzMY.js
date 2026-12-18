import{r as u,j as e}from"./react-CYcAy0-I.js";import{b as t}from"./PrivyProvider-ClsDM6ha.js";import{v as U,f as v,u as b,b as j,h as k,a as S,y as g,x as y,w as x,t as D}from"./styles-Cf6S6F_Z-DUcLKZgX.js";import{a as _}from"./ScreenLayout-ClU-PHsQ-DujYRatQ.js";import{n as I}from"./ModalHeader-Cpr12QDv-BcyMDg_L.js";import{$ as O}from"./QrCode-C3Q67rD4-CEUUT0xA.js";import{u as R,a as F,s as A,b as M,c as z,d as L,e as P,f as $,g as B,F as q,h as W,o as H,i as V,j as Y}from"./floating-ui.react-ZI5fBH6N.js";import{dM as K,dg as E}from"./useWallets-CZJaF_gn-RAJjK8iM.js";import{p as Q}from"./CopyableText-CQapvaMr-8sH_7aJW.js";import{H as X}from"./hourglass-CYKUAwaN.js";import{C as T}from"./check-mfTQmJdi.js";import{C as G}from"./chevron-up-Bf0WUEDN.js";import{C as J}from"./chevron-down-DIolqINj.js";import{T as Z}from"./triangle-alert-oxRKk1zd.js";import{c as N}from"./createLucideIcon-DiEH5rf9.js";/**
 * @license lucide-react v0.554.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const ee=[["circle",{cx:"12",cy:"12",r:"10",key:"1mglay"}],["path",{d:"M12 16v-4",key:"1dtifu"}],["path",{d:"M12 8h.01",key:"e9boi3"}]],re=N("info",ee);/**
 * @license lucide-react v0.554.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const oe=[["rect",{width:"5",height:"5",x:"3",y:"3",rx:"1",key:"1tu5fj"}],["rect",{width:"5",height:"5",x:"16",y:"3",rx:"1",key:"1v8r4q"}],["rect",{width:"5",height:"5",x:"3",y:"16",rx:"1",key:"1x03jg"}],["path",{d:"M21 16h-3a2 2 0 0 0-2 2v3",key:"177gqh"}],["path",{d:"M21 21v.01",key:"ents32"}],["path",{d:"M12 7v3a2 2 0 0 1-2 2H7",key:"8crl2c"}],["path",{d:"M3 12h.01",key:"nlz23k"}],["path",{d:"M12 3h.01",key:"n36tog"}],["path",{d:"M12 16v.01",key:"133mhm"}],["path",{d:"M16 12h1",key:"1slzba"}],["path",{d:"M21 12v.01",key:"1lwtk9"}],["path",{d:"M12 21v-1",key:"1880an"}]],ne=N("qr-code",oe);class Ye extends u.Component{static getDerivedStateFromError(){return{hasError:!0}}componentDidCatch(n,o){this.props.onError(n)}componentDidUpdate(n){n.resetKey!==this.props.resetKey&&this.state.hasError&&this.setState({hasError:!1})}render(){return this.state.hasError?null:this.props.children}constructor(...n){super(...n),this.state={hasError:!1}}}function Ke(r,n){let o=Number(r);if(!Number.isFinite(o)||o===0)return r;let i=n!=null?o/10**n:o;return i>=1e3?new Intl.NumberFormat("en-US",{maximumFractionDigits:2}).format(i):i>=1?new Intl.NumberFormat("en-US",{maximumFractionDigits:4}).format(i):i>=1e-4?new Intl.NumberFormat("en-US",{maximumFractionDigits:6}).format(i):new Intl.NumberFormat("en-US",{maximumSignificantDigits:4}).format(i)}function Qe({address:r,caip2:n,config:o}){for(let i of o.currencies){let a=i.chains.find((s=>s.caip2===n&&s.address.toLowerCase()===r.toLowerCase()));if(a)return{symbol:i.symbol.toUpperCase(),decimals:a.decimals}}return{symbol:r,decimals:void 0}}function Xe(r,n){let o=n[r];return(o==null?void 0:o.displayName)??(o==null?void 0:o.display_name)??r}function Ge(r,n){return r.chains.filter((o=>o.can_be_relay_deposit_source===!0)).map((o=>{let i=n.chains[o.caip2];return i?{caip2:o.caip2,displayName:i.displayName,iconUrl:i.iconUrl,vmType:i.vmType,currencyAddress:o.address,currencyDecimals:o.decimals}:null})).filter((o=>o!==null))}function Je(r,n){if(!r.chains[n.destinationChain])return`Unsupported destination chain: "${n.destinationChain}". Check that the chain is in CAIP-2 format (e.g. "eip155:8453") and is supported for deposit addresses.`;let o=n.destinationCurrency.toLowerCase();return r.currencies.some((i=>i.chains.some((a=>a.caip2===n.destinationChain&&a.address.toLowerCase()===o))))?null:`Unsupported destination currency "${n.destinationCurrency}" on chain "${n.destinationChain}". Check that this token address is supported on the specified chain.`}let ie=new Set(["ROUTE_UNAVAILABLE","UNEXPECTED_STATE","TIMEOUT_WAITING_FOR_NEXT_ORDER","TIMEOUT_ORDER_COMPLETION","DEPOSIT_FAILED","DEPOSIT_REFUNDED","USER_EXITED","AMOUNT_TOO_LOW","INSUFFICIENT_LIQUIDITY","UNSUPPORTED_CHAIN","UNSUPPORTED_CURRENCY","UNSUPPORTED_ROUTE","NO_SWAP_ROUTES_FOUND","NO_INTERNAL_SWAP_ROUTES_FOUND","NO_QUOTES","SANCTIONED_WALLET_ADDRESS","REFUND_WALLET_CREATION_FAILED","DEPOSIT_ADDRESSES_NOT_ENABLED","NOT_AUTHENTICATED"]);function te(r){return ie.has(r)}function Ze(r){return te(r)?r:"UNKNOWN_ERROR"}const er=({trackingUrl:r,onViewBlockExplorer:n,onClose:o})=>{let i=r&&n?()=>{n(),window.open(r,"_blank","noopener,noreferrer")}:void 0;return e.jsx(_,{icon:X,iconVariant:"subtle",title:"Transfer in progress",subtitle:"Your deposit was received and the transfer is now processing.",showClose:!0,onClose:o,secondaryCta:i?{label:"View on block explorer ↗",onClick:i}:void 0,watermark:!1,children:e.jsxs(U,{children:[e.jsxs(v,{children:[e.jsx(b,{$status:"done",children:e.jsx(T,{size:14,color:"var(--privy-color-icon-success)",strokeWidth:2})}),e.jsx(j,{children:"Deposit received"})]}),e.jsx(k,{}),e.jsxs(v,{children:[e.jsx(b,{$status:"active",children:e.jsx(se,{})}),e.jsx(j,{children:"Bridging"})]}),e.jsx(k,{}),e.jsxs(v,{children:[e.jsx(b,{$status:"pending"}),e.jsx(j,{children:"Funds arrived"})]})]})})};let se=t.span`
  width: 0.75rem;
  height: 0.75rem;
  border: 2px solid var(--privy-color-foreground-3);
  border-bottom-color: transparent;
  border-radius: 50%;
  display: inline-block;
  animation: spin 1s linear infinite;

  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }
`;function ae({address:r,onClick:n}){let[o,i]=u.useState(!1);return e.jsx(e.Fragment,{children:o?e.jsx(de,{onClick:()=>i(!1),style:{marginTop:"1.5rem"},children:e.jsx(O,{url:r,size:312,hideLogo:!0})}):e.jsxs(le,{title:"Click to copy address",onClick:n,style:{marginTop:"1.5rem"},children:[e.jsxs(ce,{children:[e.jsx(me,{children:"Deposit address"}),e.jsx(ue,{children:r})]}),e.jsx(pe,{children:e.jsx(he,{type:"button",onClick:a=>{a.stopPropagation(),i(!0)},children:e.jsx(ne,{size:16,color:"var(--privy-color-icon-muted)"})})})]})})}let de=t.div`
  display: flex;
  justify-content: center;
  align-items: center;
  cursor: pointer;
  overflow: hidden;
`,le=t.div`
  display: flex;
  border-radius: var(--privy-border-radius-md);
  background: var(--privy-color-background-clicked);
  padding: 1rem;
  cursor: pointer;
  gap: 0.5rem;
`,ce=t.div`
  flex: 1;
  min-width: 0;
  text-align: left;
`,me=t.div`
  font-size: 0.75rem;
  color: var(--privy-color-icon-muted);
  line-height: 1rem;
  margin-bottom: 0.25rem;
`,ue=t.div`
  word-break: break-all;
  font-size: 0.875rem;
  font-family: ui-monospace, monospace;
  font-weight: 500;
  line-height: 1.375rem;
  color: var(--privy-color-foreground);
`,pe=t.div`
  width: 1.5rem;
  flex-shrink: 0;
  display: flex;
  justify-content: center;
  padding-top: 0.25rem;
`,he=t.button`
  && {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 1.5rem;
    height: 1.5rem;
    border: none;
    background: transparent;
    cursor: pointer;
    outline: none;
    box-shadow: none;
    border-radius: var(--privy-border-radius-xs);

    &:hover {
      background: var(--privy-color-background);
    }

    &:focus,
    &:focus-visible {
      outline: none;
      box-shadow: none;
    }
  }
`,w=r=>/^0x/i.test(r)||r.length>16;function fe({quote:r,selectedCurrency:n,selectedChain:o,destinationSymbol:i,destinationChainName:a,destinationAsset:s}){let[p,h]=u.useState(!1),d=n.symbol.toUpperCase(),l=o.displayName,c=u.useRef(null);return e.jsxs(ge,{children:[e.jsxs(ye,{onClick:u.useCallback((()=>{let m=document.getElementById("privy-modal-content");m&&(c.current&&clearTimeout(c.current),m.style.transition="none",c.current=setTimeout((()=>{m.style.transition="",c.current=null}),160)),h((f=>!f))}),[]),children:[e.jsxs(xe,{children:[n.logoURI&&e.jsx(S,{src:n.logoURI,alt:d,style:{width:"2rem",height:"2rem"}}),o.iconUrl&&e.jsx(ve,{src:o.iconUrl,alt:l})]}),e.jsxs(be,{children:[e.jsx(je,{children:"You send"}),e.jsxs(Ce,{children:[d," on ",l]})]}),e.jsx(ke,{children:e.jsx(p?G:J,{size:16})})]}),e.jsx(Te,{$expanded:p,children:e.jsx(Ne,{children:e.jsxs(Ee,{children:[r.indicative_rate&&e.jsxs(g,{children:[e.jsx(y,{children:"Conversion rate"}),e.jsxs(x,{style:{display:"flex",alignItems:"center",gap:"0.25rem"},children:[K.formatConversionRate({rate:r.indicative_rate,sourceSymbol:d,destinationSymbol:i.toUpperCase()}),e.jsx(Ue,{content:"Estimated rate based on current market conditions. Final execution price may vary depending on transfer size and routing."})]})]}),e.jsxs(g,{children:[e.jsx(y,{children:"Receive"}),e.jsxs(x,{children:[i&&!w(i)?i.toUpperCase():w(s)?E(s):s.toUpperCase(),a?` on ${a}`:""]})]}),r.slippage_bps!=null&&e.jsxs(g,{children:[e.jsx(y,{children:"Max slippage"}),e.jsxs(x,{children:[(r.slippage_bps/100).toFixed(1),"%"]})]}),r.refund_address&&e.jsxs(g,{children:[e.jsx(y,{children:"Refund address"}),e.jsx(x,{children:e.jsx(Q,{value:r.refund_address,iconOnly:!0,iconSize:11,children:E(r.refund_address,4,4)})})]})]})})}),e.jsxs(we,{children:[e.jsx(Z,{size:16,color:"var(--privy-color-icon-muted)",style:{flexShrink:0}}),e.jsxs(_e,{children:["Only send ",e.jsx("strong",{children:d})," on ",e.jsx("strong",{children:l}),". Other assets may be lost."]})]})]})}let ge=t.div`
  border-radius: var(--privy-border-radius-md);
  border: 1px solid var(--privy-color-foreground-4);
  overflow: hidden;
`,ye=t.button`
  && {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 0.75rem;
    padding: 0.75rem 1rem;
    background: transparent;
    border: none;
    cursor: pointer;
    color: var(--privy-color-foreground);
    outline: none;
    box-shadow: none;

    &:focus,
    &:focus-visible {
      outline: none;
      box-shadow: none;
    }
  }
`,xe=t.span`
  position: relative;
  width: 2rem;
  height: 2rem;
  flex-shrink: 0;
`,ve=t(D)`
  && {
    position: absolute;
    top: -0.125rem;
    right: -0.25rem;
    width: 0.75rem;
    height: 0.75rem;
    box-sizing: content-box;
    border: 1.5px solid var(--privy-color-background);
    background-color: var(--privy-color-background);
  }
`,be=t.div`
  display: flex;
  flex-direction: column;
  align-items: flex-start;
`,je=t.span`
  font-size: 0.75rem;
  color: var(--privy-color-foreground-3);
  line-height: 1rem;
`,Ce=t.span`
  font-size: 0.875rem;
  font-weight: 500;
  line-height: 1.25rem;
`,ke=t.span`
  margin-left: auto;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 1.5rem;
  height: 1.5rem;
  border-radius: var(--privy-border-radius-full);
  background-color: var(--privy-color-background-clicked);
  color: var(--privy-color-foreground-3);
`,Ee=t.div`
  display: flex;
  flex-direction: column;
  padding: 0 1rem 0.75rem;

  & > * {
    padding: 0.5rem 0;
    border-bottom: 1px solid var(--privy-color-foreground-4);
  }

  & > *:last-child {
    border-bottom: none;
  }
`,we=t.div`
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin: 0 0.75rem 0.75rem;
  padding: 0.625rem 0.75rem;
  border-radius: var(--privy-border-radius-sm);
  background: var(--privy-color-background-2);
`,_e=t.span`
  font-size: 0.8125rem;
  line-height: 1.25rem;
  color: var(--privy-color-icon-muted);
  text-align: left;
`,Te=t.div`
  display: grid;
  grid-template-rows: ${({$expanded:r})=>r?"1fr":"0fr"};
  transition: grid-template-rows 150ms ease-out;
`,Ne=t.div`
  overflow: hidden;
`;function Ue({content:r}){let[n,o]=u.useState(!1),{refs:i,floatingStyles:a,context:s}=R({open:n,onOpenChange:o,placement:"top",whileElementsMounted:W,middleware:[H(6),V(),Y({padding:8})]}),p=F(s,{move:!1,handleClose:A()}),h=M(s),{getReferenceProps:d,getFloatingProps:l}=z([p,h,L(s),P(s),$(s,{role:"tooltip"})]),{isMounted:c,styles:m}=B(s,{duration:150});return e.jsxs(e.Fragment,{children:[e.jsx("button",{ref:i.setReference,type:"button","aria-label":"More information about conversion rate",style:{display:"inline-flex",alignItems:"center",justifyContent:"center",padding:0,border:"none",background:"none",color:"var(--privy-color-icon-muted)",cursor:"pointer"},...d(),children:e.jsx(re,{size:14})}),c&&e.jsx(q,{root:document.getElementById("privy-modal-content")??void 0,children:e.jsx(Se,{ref:i.setFloating,style:{...a,...m},...l(),children:r})})]})}let Se=t.div`
  max-width: 13rem;
  padding: 0.5rem 0.625rem;
  border-radius: var(--privy-border-radius-sm, 0.375rem);
  background: var(--privy-color-foreground);
  color: var(--privy-color-background);
  font-size: 0.6875rem;
  line-height: 1rem;
  font-weight: 400;
  text-align: left;
  z-index: 10;
`;const rr=({quote:r,selectedCurrency:n,selectedChain:o,destinationSymbol:i,destinationChainName:a,destinationAsset:s,onBack:p,onClose:h})=>{var C;let[d,l]=u.useState(!1),c=((C=n==null?void 0:n.symbol)==null?void 0:C.toUpperCase())??"funds",m=(o==null?void 0:o.displayName)??"",f=async()=>{d||(await navigator.clipboard.writeText(r.deposit_address),l(!0),setTimeout((()=>l(!1)),2e3))};return e.jsxs(_,{title:`Send ${c}${m?` on ${m}`:""}`,subtitle:"Send funds to the address below. Conversion and routing handled by Relay.",showBack:!0,onBack:p,showClose:!0,onClose:h,watermark:!1,children:[e.jsx(fe,{quote:r,selectedCurrency:n,selectedChain:o,destinationSymbol:i,destinationChainName:a,destinationAsset:s}),e.jsx(ae,{address:r.deposit_address,onClick:f}),e.jsx(I,{style:{marginTop:"1rem",marginBottom:"0.5rem",...d?{backgroundColor:"var(--privy-color-icon-success)",borderColor:"var(--privy-color-icon-success)"}:{}},onClick:f,children:d?e.jsxs(e.Fragment,{children:["Copied ",e.jsx(T,{size:16,style:{marginLeft:"0.25rem"}})]}):"Copy address"}),e.jsx(De,{children:"Routing and bridging are handled by Relay. Privy does not control execution timing, liquidity, or transaction outcomes."})]})};let De=t.p`
  && {
    margin: 0.5rem 0 0;
    font-size: 0.6875rem;
    line-height: 1.125rem;
    color: var(--privy-color-icon-muted);
    text-align: center;
  }
`;export{Je as H,Xe as K,ne as Q,rr as T,Ke as V,Ge as X,Qe as Y,Ze as Z,er as e,Ye as q};
