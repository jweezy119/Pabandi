import{r as n,j as a}from"./react-CYcAy0-I.js";import{d4 as U,d5 as A,d2 as I,d$ as z,dB as w,eu as E,ev as b,dw as k,dV as F,f4 as q,dF as P,f5 as V,f6 as H}from"./useWallets-CZJaF_gn-CJeYFYp8.js";import{b as p}from"./PrivyProvider-Crt3zKav.js";import{h as J}from"./CopyToClipboard-i_OQSBJr-B2b0avCE.js";import{d as B}from"./Layouts-CaU-iybi-BxNLXY4G.js";import{a as G,i as K}from"./JsonTree-BHzNC-ic-D93y7bDp.js";import{a as Q}from"./ScreenLayout-ClU-PHsQ-DMDFT2rC.js";import{c as W}from"./createLucideIcon-DiEH5rf9.js";import"./index-BoQ8gYxk.js";import"./router-Ba7Up_Kh.js";import"./motion-iHNp0vKW.js";import"./http-dRDNrHTx.js";import"./hmac-BhgPGOEP.js";import"./walletconnect-registry-DLO3PACH-CbCo8QD7.js";import"./ModalHeader-Cpr12QDv-OXHYep5Y.js";import"./ArrowLeftIcon-D2FIZ8qX.js";import"./Screen-BeICRa3l-vj3txTUF.js";import"./index-CWARkn2w-CYasaNlo.js";/**
 * @license lucide-react v0.554.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const O=[["path",{d:"M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7",key:"1m0v6g"}],["path",{d:"M18.375 2.625a1 1 0 0 1 3 3l-9.013 9.014a2 2 0 0 1-.853.505l-2.873.84a.5.5 0 0 1-.62-.62l.84-2.873a2 2 0 0 1 .506-.852z",key:"ohrbg2"}]],X=W("square-pen",O),Y=p.img`
  && {
    height: ${e=>e.size==="sm"?"65px":"140px"};
    width: ${e=>e.size==="sm"?"65px":"140px"};
    border-radius: 16px;
    margin-bottom: 12px;
  }
`;let Z=e=>{if(!P(e))return e;try{let i=V(e);return i.includes("�")?e:i}catch{return e}},$=e=>{try{let i=H.decode(e),r=new TextDecoder().decode(i);return r.includes("�")?e:r}catch{return e}},ee=e=>{let{types:i,primaryType:r,...l}=e.typedData;return a.jsxs(a.Fragment,{children:[a.jsx(ie,{data:l}),a.jsx(J,{text:(o=e.typedData,JSON.stringify(o,null,2)),itemName:"full payload to clipboard"})," "]});var o};const te=({method:e,messageData:i,copy:r,iconUrl:l,isLoading:o,success:u,walletProxyIsLoading:m,errorMessage:g,isCancellable:x,onSign:c,onCancel:f,onClose:d})=>a.jsx(Q,{title:r.title,subtitle:r.description,showClose:!0,onClose:d,icon:X,iconVariant:"subtle",helpText:g?a.jsx(se,{children:g}):void 0,primaryCta:{label:r.buttonText,onClick:c,disabled:o||u||m,loading:o},secondaryCta:x?{label:"Not now",onClick:f,disabled:o||u||m}:void 0,watermark:!0,children:a.jsxs(B,{children:[l?a.jsx(Y,{style:{alignSelf:"center"},size:"sm",src:l,alt:"app image"}):null,a.jsxs(ae,{children:[e==="personal_sign"&&a.jsx(T,{children:Z(i)}),e==="eth_signTypedData_v4"&&a.jsx(ee,{typedData:i}),e==="solana_signMessage"&&a.jsx(T,{children:$(i)})]})]})}),Ce={component:()=>{let{authenticated:e}=U(),{initializeWalletProxy:i,closePrivyModal:r}=A(),{navigate:l,data:o,onUserCloseViaDialogOrKeybindRef:u}=I(),[m,g]=n.useState(!0),[x,c]=n.useState(""),[f,d]=n.useState(),[y,C]=n.useState(null),[j,S]=n.useState(!1);n.useEffect((()=>{e||l("LandingScreen")}),[e]),n.useEffect((()=>{i(z).then((s=>{g(!1),s||(c("An error has occurred, please try again."),d(new w(new E(x,b.E32603_DEFAULT_INTERNAL_ERROR.eipCode))))}))}),[]);let{method:v,data:R,confirmAndSign:D,onSuccess:L,onFailure:N,uiOptions:t}=o.signMessage,M={title:(t==null?void 0:t.title)||"Sign message",description:(t==null?void 0:t.description)||"Signing this message will not cost you any fees.",buttonText:(t==null?void 0:t.buttonText)||"Sign and continue"},h=s=>{s?L(s):N(f||new w(new E("The user rejected the request.",b.E4001_USER_REJECTED_REQUEST.eipCode))),r({shouldCallAuthOnSuccess:!1}),setTimeout((()=>{C(null),c(""),d(void 0)}),200)};return u.current=()=>{h(y)},a.jsx(te,{method:v,messageData:R,copy:M,iconUrl:t!=null&&t.iconUrl&&typeof t.iconUrl=="string"?t.iconUrl:void 0,isLoading:j,success:y!==null,walletProxyIsLoading:m,errorMessage:x,isCancellable:t==null?void 0:t.isCancellable,onSign:async()=>{S(!0),c("");try{let s=await D();C(s),S(!1),setTimeout((()=>{h(s)}),k)}catch(s){console.error(s);let _=s instanceof F&&s.code===q.MISSING_MFA_ENROLLMENT?s.message:"An error has occurred, please try again.";c(_),d(new w(new E(_,b.E32603_DEFAULT_INTERNAL_ERROR.eipCode))),S(!1)}},onCancel:()=>h(null),onClose:()=>h(y)})}};let ae=p.div`
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 16px;
`,se=p.p`
  && {
    margin: 0;
    width: 100%;
    text-align: center;
    color: var(--privy-color-error-dark);
    font-size: 14px;
    line-height: 22px;
  }
`,ie=p(G)`
  margin-top: 0;
`,T=p(K)`
  margin-top: 0;
`;export{Ce as SignRequestScreen,te as SignRequestView,Ce as default};
