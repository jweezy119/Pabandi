import{r as n,j as a}from"./react-CYcAy0-I.js";import{d6 as U,d7 as A,d4 as I,dV as z,dx as E,en as b,eo as w,ds as k,dP as P,f6 as q,ci as F,cf as V,f7 as H}from"./useWallets-CZJaF_gn-RAJjK8iM.js";import{b as p}from"./PrivyProvider-ClsDM6ha.js";import{h as J}from"./CopyToClipboard-i_OQSBJr-CcsEJoln.js";import{d as G}from"./Layouts-CaU-iybi-BXMbIBWn.js";import{a as K,i as Q}from"./JsonTree-BHzNC-ic-KNFW6GNS.js";import{a as W}from"./ScreenLayout-ClU-PHsQ-DujYRatQ.js";import{c as B}from"./createLucideIcon-DiEH5rf9.js";import"./index-Cgj8ax36.js";import"./router-Ba7Up_Kh.js";import"./http-dRDNrHTx.js";import"./motion-YL6sJwt_.js";import"./hmac-BhgPGOEP.js";import"./walletconnect-registry-DLO3PACH-CcQ9LSD_.js";import"./ModalHeader-Cpr12QDv-BcyMDg_L.js";import"./ArrowLeftIcon-D2FIZ8qX.js";import"./Screen-BeICRa3l-CHNd9Djs.js";import"./index-CWARkn2w-CX3kLAV9.js";/**
 * @license lucide-react v0.554.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const O=[["path",{d:"M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7",key:"1m0v6g"}],["path",{d:"M18.375 2.625a1 1 0 0 1 3 3l-9.013 9.014a2 2 0 0 1-.853.505l-2.873.84a.5.5 0 0 1-.62-.62l.84-2.873a2 2 0 0 1 .506-.852z",key:"ohrbg2"}]],X=B("square-pen",O),Y=p.img`
  && {
    height: ${e=>e.size==="sm"?"65px":"140px"};
    width: ${e=>e.size==="sm"?"65px":"140px"};
    border-radius: 16px;
    margin-bottom: 12px;
  }
`;let Z=e=>{if(!F(e))return e;try{let i=V(e);return i.includes("�")?e:i}catch{return e}},$=e=>{try{let i=H.decode(e),o=new TextDecoder().decode(i);return o.includes("�")?e:o}catch{return e}},ee=e=>{let{types:i,primaryType:o,...l}=e.typedData;return a.jsxs(a.Fragment,{children:[a.jsx(ie,{data:l}),a.jsx(J,{text:(r=e.typedData,JSON.stringify(r,null,2)),itemName:"full payload to clipboard"})," "]});var r};const te=({method:e,messageData:i,copy:o,iconUrl:l,isLoading:r,success:u,walletProxyIsLoading:m,errorMessage:g,isCancellable:x,onSign:c,onCancel:f,onClose:d})=>a.jsx(W,{title:o.title,subtitle:o.description,showClose:!0,onClose:d,icon:X,iconVariant:"subtle",helpText:g?a.jsx(se,{children:g}):void 0,primaryCta:{label:o.buttonText,onClick:c,disabled:r||u||m,loading:r},secondaryCta:x?{label:"Not now",onClick:f,disabled:r||u||m}:void 0,watermark:!0,children:a.jsxs(G,{children:[l?a.jsx(Y,{style:{alignSelf:"center"},size:"sm",src:l,alt:"app image"}):null,a.jsxs(ae,{children:[e==="personal_sign"&&a.jsx(T,{children:Z(i)}),e==="eth_signTypedData_v4"&&a.jsx(ee,{typedData:i}),e==="solana_signMessage"&&a.jsx(T,{children:$(i)})]})]})}),Ce={component:()=>{let{authenticated:e}=U(),{initializeWalletProxy:i,closePrivyModal:o}=A(),{navigate:l,data:r,onUserCloseViaDialogOrKeybindRef:u}=I(),[m,g]=n.useState(!0),[x,c]=n.useState(""),[f,d]=n.useState(),[y,C]=n.useState(null),[j,S]=n.useState(!1);n.useEffect((()=>{e||l("LandingScreen")}),[e]),n.useEffect((()=>{i(z).then((s=>{g(!1),s||(c("An error has occurred, please try again."),d(new E(new b(x,w.E32603_DEFAULT_INTERNAL_ERROR.eipCode))))}))}),[]);let{method:R,data:v,confirmAndSign:D,onSuccess:L,onFailure:N,uiOptions:t}=r.signMessage,M={title:(t==null?void 0:t.title)||"Sign message",description:(t==null?void 0:t.description)||"Signing this message will not cost you any fees.",buttonText:(t==null?void 0:t.buttonText)||"Sign and continue"},h=s=>{s?L(s):N(f||new E(new b("The user rejected the request.",w.E4001_USER_REJECTED_REQUEST.eipCode))),o({shouldCallAuthOnSuccess:!1}),setTimeout((()=>{C(null),c(""),d(void 0)}),200)};return u.current=()=>{h(y)},a.jsx(te,{method:R,messageData:v,copy:M,iconUrl:t!=null&&t.iconUrl&&typeof t.iconUrl=="string"?t.iconUrl:void 0,isLoading:j,success:y!==null,walletProxyIsLoading:m,errorMessage:x,isCancellable:t==null?void 0:t.isCancellable,onSign:async()=>{S(!0),c("");try{let s=await D();C(s),S(!1),setTimeout((()=>{h(s)}),k)}catch(s){console.error(s);let _=s instanceof P&&s.code===q.MISSING_MFA_ENROLLMENT?s.message:"An error has occurred, please try again.";c(_),d(new E(new b(_,w.E32603_DEFAULT_INTERNAL_ERROR.eipCode))),S(!1)}},onCancel:()=>h(null),onClose:()=>h(y)})}};let ae=p.div`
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
`,ie=p(K)`
  margin-top: 0;
`,T=p(Q)`
  margin-top: 0;
`;export{Ce as SignRequestScreen,te as SignRequestView,Ce as default};
