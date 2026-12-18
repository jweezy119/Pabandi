import{r as u,j as e}from"./react-CYcAy0-I.js";import{F as D}from"./ExclamationTriangleIcon-Dl99rBN0.js";import{F as W}from"./WalletIcon-t2uVQ3At.js";import{p as $,n as E,b as B,h as R}from"./ModalHeader-Cpr12QDv-BcyMDg_L.js";import{b as i}from"./PrivyProvider-ClsDM6ha.js";import{i as N}from"./StackedContainer-B2vaEl56-CxMZmJ0F.js";import{p as M}from"./Address-D5tC5qEI-BGE5g2aO.js";import{d7 as V,d4 as H,d5 as P}from"./useWallets-CZJaF_gn-RAJjK8iM.js";import{e as U}from"./capitalizeFirstLetter-DmLYqXsO-tV1Idewc.js";import{E as _}from"./index-Cgj8ax36.js";import"./ArrowLeftIcon-D2FIZ8qX.js";import"./walletconnect-registry-DLO3PACH-CcQ9LSD_.js";import"./check-mfTQmJdi.js";import"./createLucideIcon-DiEH5rf9.js";import"./copy-Dj4YfIT0.js";import"./hmac-BhgPGOEP.js";import"./router-Ba7Up_Kh.js";import"./http-dRDNrHTx.js";import"./motion-YL6sJwt_.js";function q({title:o,titleId:s,...r},l){return u.createElement("svg",Object.assign({xmlns:"http://www.w3.org/2000/svg",fill:"none",viewBox:"0 0 24 24",strokeWidth:1.5,stroke:"currentColor","aria-hidden":"true","data-slot":"icon",ref:l,"aria-labelledby":s},r),o?u.createElement("title",{id:s},o):null,u.createElement("path",{strokeLinecap:"round",strokeLinejoin:"round",d:"M16.5 8.25V6a2.25 2.25 0 0 0-2.25-2.25H6A2.25 2.25 0 0 0 3.75 6v8.25A2.25 2.25 0 0 0 6 16.5h2.25m8.25-8.25H18a2.25 2.25 0 0 1 2.25 2.25V18A2.25 2.25 0 0 1 18 20.25h-7.5A2.25 2.25 0 0 1 8.25 18v-1.5m8.25-8.25h-6a2.25 2.25 0 0 0-2.25 2.25v6"}))}const O=u.forwardRef(q),G=i.span`
  && {
    width: 82px;
    height: 82px;
    border-width: 4px;
    border-style: solid;
    border-color: ${o=>o.color??"var(--privy-color-accent)"};
    border-radius: 50%;
    display: inline-block;
    box-sizing: border-box;
    animation: rotation 1.2s linear infinite;
    transition: border-color 800ms;
  }
`;function J(o){return e.jsxs("svg",{xmlns:"http://www.w3.org/2000/svg",width:"24",height:"24",viewBox:"0 0 24 24",fill:"none",stroke:"currentColor","stroke-width":"2","stroke-linecap":"round","stroke-linejoin":"round",...o,children:[e.jsx("circle",{cx:"12",cy:"12",r:"10"}),e.jsx("line",{x1:"12",x2:"12",y1:"8",y2:"12"}),e.jsx("line",{x1:"12",x2:"12.01",y1:"16",y2:"16"})]})}const z=({onTransfer:o,isTransferring:s,transferSuccess:r})=>e.jsx(E,{...r?{success:!0,children:"Success!"}:{warn:!0,loading:s,onClick:o,children:"Transfer and delete account"}}),F=i.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  width: 100%;
  padding-bottom: 16px;
`,y=i.div`
  display: flex;
  flex-direction: column;
  && p {
    font-size: 14px;
  }
  width: 100%;
  gap: 16px;
`,I=i.div`
  display: flex;
  cursor: pointer;
  align-items: center;
  width: 100%;
  border: 1px solid var(--privy-color-foreground-4) !important;
  border-radius: var(--privy-border-radius-md);
  padding: 8px 10px;
  font-size: 14px;
  font-weight: 500;
  gap: 8px;
`,K=i(_)`
  position: relative;
  width: ${({$iconSize:o})=>`${o}px`};
  height: ${({$iconSize:o})=>`${o}px`};
  color: var(--privy-color-foreground-3);
  margin-left: auto;
`,Q=i(O)`
  position: relative;
  width: 15px;
  height: 15px;
  color: var(--privy-color-foreground-3);
  margin-left: auto;
`,X=i.ol`
  display: flex;
  flex-direction: column;
  font-size: 14px;
  width: 100%;
  text-align: left;
`,S=i.li`
  font-size: 14px;
  list-style-type: auto;
  list-style-position: outside;
  margin-left: 1rem;
  margin-bottom: 0.5rem; /* Adjust the margin as needed */

  &:last-child {
    margin-bottom: 0; /* Remove margin from the last item */
  }
`,Y=i.div`
  position: relative;
  width: 60px;
  height: 60px;
  margin: 10px;
  display: flex;
  justify-content: center;
  align-items: center;
`;let Z=()=>e.jsx(Y,{children:e.jsx(K,{$iconSize:60})});const ee=({address:o,onClose:s,onRetry:r,onTransfer:l,isTransferring:f,transferSuccess:h})=>{var c;let{defaultChain:n}=P(),a=((c=n.blockExplorers)==null?void 0:c.default.url)??"https://etherscan.io";return e.jsxs(e.Fragment,{children:[e.jsx($,{onClose:s,backFn:r}),e.jsxs(F,{children:[e.jsx(Z,{}),e.jsxs(y,{children:[e.jsx("h3",{children:"Check account assets before transferring"}),e.jsx("p",{children:"Before transferring, ensure there are no assets in the other account. Assets in that account will not transfer automatically and may be lost."}),e.jsxs(X,{children:[e.jsx("p",{children:" To check your balance, you can:"}),e.jsx(S,{children:"Log out and log back into the other account, or "}),e.jsxs(S,{children:["Copy your wallet address and use a"," ",e.jsx("u",{children:e.jsx("a",{target:"_blank",href:a,children:"block explorer"})})," ","to see if the account holds any assets."]})]}),e.jsxs(I,{onClick:()=>navigator.clipboard.writeText(o).catch(console.error),children:[e.jsx(W,{color:"var(--privy-color-foreground)",strokeWidth:2,height:"28px",width:"28px"}),e.jsx(M,{address:o,showCopyIcon:!1}),e.jsx(Q,{})]}),e.jsx(z,{onTransfer:l,isTransferring:f,transferSuccess:h})]})]}),e.jsx(R,{})]})},be={component:()=>{let{initiateAccountTransfer:o,closePrivyModal:s}=V(),{data:r,navigate:l,lastScreen:f,setModalData:h}=H(),[n,a]=u.useState(void 0),[c,j]=u.useState(!1),[p,x]=u.useState(!1),g=async()=>{var t,m,d,w,v,b,T,k,C,A;try{if(!((t=r==null?void 0:r.accountTransfer)!=null&&t.nonce)||!((m=r==null?void 0:r.accountTransfer)!=null&&m.account))throw Error("missing account transfer inputs");x(!0),await o({nonce:(d=r==null?void 0:r.accountTransfer)==null?void 0:d.nonce,account:(w=r==null?void 0:r.accountTransfer)==null?void 0:w.account,accountType:(v=r==null?void 0:r.accountTransfer)==null?void 0:v.linkMethod,externalWalletMetadata:(b=r==null?void 0:r.accountTransfer)==null?void 0:b.externalWalletMetadata,telegramWebAppData:(T=r==null?void 0:r.accountTransfer)==null?void 0:T.telegramWebAppData,telegramAuthResult:(k=r==null?void 0:r.accountTransfer)==null?void 0:k.telegramAuthResult,farcasterEmbeddedAddress:(C=r==null?void 0:r.accountTransfer)==null?void 0:C.farcasterEmbeddedAddress,oAuthUserInfo:(A=r==null?void 0:r.accountTransfer)==null?void 0:A.oAuthUserInfo}),j(!0),x(!1),setTimeout(s,1e3)}catch(L){h({errorModalData:{error:L,previousScreen:f||"LinkConflictScreen"}}),l("ErrorScreen",!0)}};return n?e.jsx(ee,{address:n,onClose:s,onRetry:()=>a(void 0),onTransfer:g,isTransferring:p,transferSuccess:c}):e.jsx(re,{onClose:s,onInfo:()=>{var t;return a((t=r==null?void 0:r.accountTransfer)==null?void 0:t.embeddedWalletAddress)},onContinue:()=>{var t;return a((t=r==null?void 0:r.accountTransfer)==null?void 0:t.embeddedWalletAddress)},onTransfer:g,isTransferring:p,transferSuccess:c,data:r})}},re=({onClose:o,onContinue:s,onInfo:r,onTransfer:l,transferSuccess:f,isTransferring:h,data:n})=>{var c,j,p,x,g,t,m;if(!((c=n==null?void 0:n.accountTransfer)!=null&&c.linkMethod)||!((j=n==null?void 0:n.accountTransfer)!=null&&j.displayName))return;let a={method:(p=n==null?void 0:n.accountTransfer)==null?void 0:p.linkMethod,handle:(x=n==null?void 0:n.accountTransfer)==null?void 0:x.displayName,disclosedAccount:(g=n==null?void 0:n.accountTransfer)!=null&&g.embeddedWalletAddress?{type:"wallet",handle:(t=n==null?void 0:n.accountTransfer)==null?void 0:t.embeddedWalletAddress}:void 0};return e.jsxs(e.Fragment,{children:[e.jsx($,{closeable:!0}),e.jsxs(F,{children:[e.jsx(N,{children:e.jsxs("div",{children:[e.jsx(G,{color:"var(--privy-color-error)"}),e.jsx(D,{height:38,width:38,stroke:"var(--privy-color-error)"})]})}),e.jsxs(y,{children:[e.jsxs("h3",{children:[(function(d){switch(d){case"sms":return"Phone number";case"email":return"Email address";case"siwe":return"Wallet address";case"siws":return"Solana wallet address";case"linkedin":return"LinkedIn profile";case"google":case"apple":case"discord":case"github":case"instagram":case"spotify":case"tiktok":case"line":case"twitch":case"twitter":case"telegram":case"farcaster":return`${U(d.replace("_oauth",""))} profile`;default:return d.startsWith("privy:")?"Cross-app account":d}})(a.method)," is associated with another account"]}),e.jsxs("p",{children:["Do you want to transfer",e.jsx("b",{children:a.handle?` ${a.handle}`:""})," to this account instead? This will delete your other account."]}),e.jsx(ne,{onClick:r,disclosedAccount:a.disclosedAccount})]}),e.jsxs(y,{style:{gap:12,marginTop:12},children:[(m=n==null?void 0:n.accountTransfer)!=null&&m.embeddedWalletAddress?e.jsx(E,{onClick:s,children:"Continue"}):e.jsx(z,{onTransfer:l,transferSuccess:f,isTransferring:h}),e.jsx(B,{onClick:o,children:"No thanks"})]})]}),e.jsx(R,{})]})};function ne({disclosedAccount:o,onClick:s}){return o?e.jsxs(I,{onClick:s,children:[e.jsx(W,{color:"var(--privy-color-foreground)",strokeWidth:2,height:"28px",width:"28px"}),e.jsx(M,{address:o.handle,showCopyIcon:!1}),e.jsx(J,{width:15,height:15,color:"var(--privy-color-foreground-3)",style:{marginLeft:"auto"}})]}):null}export{be as LinkConflictScreen,re as LinkConflictScreenView,be as default};
