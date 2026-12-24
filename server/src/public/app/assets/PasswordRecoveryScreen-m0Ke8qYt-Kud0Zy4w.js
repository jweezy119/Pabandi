import{r as a,j as e}from"./react-Box1sH94.js";import{F as T}from"./ShieldCheckIcon-CDHNaRYX.js";import{C as _,g as h,f as E}from"./PrivyProvider-DfPCVm4a.js";import{dx as F,d6 as I,d4 as U,ea as W,dW as H}from"./useWallets-CWNYAw7o-C6Ay2Cpa.js";import{b as N}from"./ModalFooter-W9Sd_7dV-BbE4GRNw.js";import{l as O}from"./Layouts-CaU-iybi-Bp4KxiOz.js";import{g as V,h as z,y as M,w as B,k as D}from"./shared-DHGjyjF2-DCZZsdDE.js";import{w as s}from"./Screen-BqYCWWp8-3tXhdNf-.js";import"./index-C1A-h0qr.js";import"./router-C4_Cl9MZ.js";import"./motion-CdFFQ9Lb.js";import"./http-CGGAVFcv.js";import"./walletconnect-registry-DLO3PACH-Cq7fylMW.js";import"./hmac-BvgOPjNh.js";import"./ArrowLeftIcon-DKl9bqEm.js";import"./index-CWARkn2w-Ca9GdGvp.js";const ce={component:()=>{let[o,m]=a.useState(!0),{authenticated:y,user:j}=F(),{walletProxy:i,closePrivyModal:x,createAnalyticsEvent:v,client:b}=I(),{navigate:C,data:k,onUserCloseViaDialogOrKeybindRef:A}=U(),[n,S]=a.useState(void 0),[f,d]=a.useState(""),[c,w]=a.useState(!1),{entropyId:p,entropyIdVerifier:P,onCompleteNavigateTo:g,onSuccess:u,onFailure:R}=k.recoverWallet,l=(r="User exited before their wallet could be recovered")=>{x({shouldCallAuthOnSuccess:!1}),R(typeof r=="string"?new H(r):r)};return A.current=l,a.useEffect(()=>{if(!y)return l("User must be authenticated and have a Privy wallet before it can be recovered")},[y]),e.jsxs(s,{children:[e.jsx(s.Header,{icon:T,title:"Enter your password",subtitle:"Please provision your account on this new device. To continue, enter your recovery password.",showClose:!0,onClose:l}),e.jsx(s.Body,{children:e.jsx(Y,{children:e.jsxs("div",{children:[e.jsxs(V,{children:[e.jsx(z,{type:o?"password":"text",onChange:r=>(t=>{t&&S(t)})(r.target.value),disabled:c,style:{paddingRight:"2.3rem"}}),e.jsx(M,{style:{right:"0.75rem"},children:o?e.jsx(B,{onClick:()=>m(!1)}):e.jsx(D,{onClick:()=>m(!0)})})]}),!!f&&e.jsx(q,{children:f})]})})}),e.jsxs(s.Footer,{children:[e.jsx(s.HelpText,{children:e.jsxs(O,{children:[e.jsx("h4",{children:"Why is this necessary?"}),e.jsx("p",{children:"You previously set a password for this wallet. This helps ensure only you can access it"})]})}),e.jsx(s.Actions,{children:e.jsx(G,{loading:c||!i,disabled:!n,onClick:async()=>{w(!0);let r=await b.getAccessToken(),t=W(j,p);if(!r||!t||n===null)return l("User must be authenticated and have a Privy wallet before it can be recovered");try{v({eventName:"embedded_wallet_recovery_started",payload:{walletAddress:t.address}}),await(i==null?void 0:i.recover({accessToken:r,entropyId:p,entropyIdVerifier:P,recoveryPassword:n})),d(""),g?C(g):x({shouldCallAuthOnSuccess:!1}),u==null||u(t),v({eventName:"embedded_wallet_recovery_completed",payload:{walletAddress:t.address}})}catch($){_($)?d("Invalid recovery password, please try again."):d("An error has occurred, please try again.")}finally{w(!1)}},$hideAnimations:!p&&c,children:"Recover your account"})}),e.jsx(s.Watermark,{})]})]})}};let Y=h.div`
  display: flex;
  flex-direction: column;
  gap: 1.5rem;
`,q=h.div`
  line-height: 20px;
  height: 20px;
  font-size: 13px;
  color: var(--privy-color-error);
  text-align: left;
  margin-top: 0.5rem;
`,G=h(N)`
  ${({$hideAnimations:o})=>o&&E`
      && {
        /* Remove animations because the recoverWallet task on the iframe partially
           blocks the renderer, so the animation stutters and doesn't look good */
        transition: none;
      }
    `}
`;export{ce as PasswordRecoveryScreen,ce as default};
