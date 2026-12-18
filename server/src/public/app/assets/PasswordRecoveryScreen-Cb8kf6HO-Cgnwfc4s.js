import{r as o,j as e}from"./react-CYcAy0-I.js";import{F as E}from"./ShieldCheckIcon-BuzU0AMp.js";import{O as T,b as h,c as _}from"./PrivyProvider-ClsDM6ha.js";import{d6 as I,d7 as O,d4 as U,e9 as W,dU as N}from"./useWallets-CZJaF_gn-RAJjK8iM.js";import{n as V}from"./ModalHeader-Cpr12QDv-BcyMDg_L.js";import{l as F}from"./Layouts-CaU-iybi-BXMbIBWn.js";import{g as H,h as z,y as B,w as D,k as K}from"./shared-DHCXBpBN-BGokQr4V.js";import{w as s}from"./Screen-BeICRa3l-CHNd9Djs.js";import"./index-Cgj8ax36.js";import"./router-Ba7Up_Kh.js";import"./http-dRDNrHTx.js";import"./motion-YL6sJwt_.js";import"./walletconnect-registry-DLO3PACH-CcQ9LSD_.js";import"./hmac-BhgPGOEP.js";import"./ArrowLeftIcon-D2FIZ8qX.js";import"./index-CWARkn2w-CX3kLAV9.js";const ce={component:()=>{let[a,m]=o.useState(!0),{authenticated:y,user:j}=I(),{walletProxy:i,closePrivyModal:v,createAnalyticsEvent:x,client:b}=O(),{navigate:k,data:A,onUserCloseViaDialogOrKeybindRef:C}=U(),[n,S]=o.useState(void 0),[f,d]=o.useState(""),[c,w]=o.useState(!1),{entropyId:p,entropyIdVerifier:P,onCompleteNavigateTo:g,onSuccess:u,onFailure:R}=A.recoverWallet,l=(r="User exited before their wallet could be recovered")=>{v({shouldCallAuthOnSuccess:!1}),R(typeof r=="string"?new N(r):r)};return C.current=l,o.useEffect((()=>{if(!y)return l("User must be authenticated and have a Privy wallet before it can be recovered")}),[y]),e.jsxs(s,{children:[e.jsx(s.Header,{icon:E,title:"Enter your password",subtitle:"Please provision your account on this new device. To continue, enter your recovery password.",showClose:!0,onClose:l}),e.jsx(s.Body,{children:e.jsx(M,{children:e.jsxs("div",{children:[e.jsxs(H,{children:[e.jsx(z,{type:a?"password":"text",onChange:r=>(t=>{t&&S(t)})(r.target.value),disabled:c,style:{paddingRight:"2.3rem"}}),e.jsx(B,{style:{right:"0.75rem"},children:a?e.jsx(D,{onClick:()=>m(!1)}):e.jsx(K,{onClick:()=>m(!0)})})]}),!!f&&e.jsx(Y,{children:f})]})})}),e.jsxs(s.Footer,{children:[e.jsx(s.HelpText,{children:e.jsxs(F,{children:[e.jsx("h4",{children:"Why is this necessary?"}),e.jsx("p",{children:"You previously set a password for this wallet. This helps ensure only you can access it"})]})}),e.jsx(s.Actions,{children:e.jsx(q,{loading:c||!i,disabled:!n,onClick:async()=>{w(!0);let r=await b.getAccessToken(),t=W(j,p);if(!r||!t||n===null)return l("User must be authenticated and have a Privy wallet before it can be recovered");try{x({eventName:"embedded_wallet_recovery_started",payload:{walletAddress:t.address}}),await(i==null?void 0:i.recover({accessToken:r,entropyId:p,entropyIdVerifier:P,recoveryPassword:n})),d(""),g?k(g):v({shouldCallAuthOnSuccess:!1}),u==null||u(t),x({eventName:"embedded_wallet_recovery_completed",payload:{walletAddress:t.address}})}catch($){T($)?d("Invalid recovery password, please try again."):d("An error has occurred, please try again.")}finally{w(!1)}},$hideAnimations:!p&&c,children:"Recover your account"})}),e.jsx(s.Watermark,{})]})]})}};let M=h.div`
  display: flex;
  flex-direction: column;
  gap: 1.5rem;
`,Y=h.div`
  line-height: 20px;
  height: 20px;
  font-size: 13px;
  color: var(--privy-color-error);
  text-align: left;
  margin-top: 0.5rem;
`,q=h(V)`
  ${({$hideAnimations:a})=>a&&_`
      && {
        /* Remove animations because the recoverWallet task on the iframe partially
           blocks the renderer, so the animation stutters and doesn't look good */
        transition: none;
      }
    `}
`;export{ce as PasswordRecoveryScreen,ce as default};
