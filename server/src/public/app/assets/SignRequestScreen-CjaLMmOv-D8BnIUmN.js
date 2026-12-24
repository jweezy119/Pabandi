import{r as n,j as a}from"./react-Box1sH94.js";import{dx as A,d6 as M,d4 as I,f4 as k,dA as E,eo as C,ep as T,du as z,dR as q,f5 as F,ch as P,ce as H,f6 as V}from"./useWallets-CWNYAw7o-C6Ay2Cpa.js";import{g as p}from"./PrivyProvider-DfPCVm4a.js";import{h as $}from"./CopyToClipboard-i_OQSBJr-DVuVDGzd.js";import{d as J}from"./Layouts-CaU-iybi-Bp4KxiOz.js";import{a as G,i as K}from"./JsonTree-BHzNC-ic-Dq-Ajc4r.js";import{n as Q}from"./ScreenLayout-B5KIshKq-DPEN1apO.js";import{c as W}from"./createLucideIcon-CVSIgLJh.js";import"./index-C1A-h0qr.js";import"./router-C4_Cl9MZ.js";import"./motion-CdFFQ9Lb.js";import"./http-CGGAVFcv.js";import"./hmac-BvgOPjNh.js";import"./walletconnect-registry-DLO3PACH-Cq7fylMW.js";import"./ModalFooter-W9Sd_7dV-BbE4GRNw.js";import"./ArrowLeftIcon-DKl9bqEm.js";import"./Screen-BqYCWWp8-3tXhdNf-.js";import"./index-CWARkn2w-Ca9GdGvp.js";/**
 * @license lucide-react v0.554.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const B=[["path",{d:"M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7",key:"1m0v6g"}],["path",{d:"M18.375 2.625a1 1 0 0 1 3 3l-9.013 9.014a2 2 0 0 1-.853.505l-2.873.84a.5.5 0 0 1-.62-.62l.84-2.873a2 2 0 0 1 .506-.852z",key:"ohrbg2"}]],X=W("square-pen",B),Y=p.img`
  && {
    height: ${e=>e.size==="sm"?"65px":"140px"};
    width: ${e=>e.size==="sm"?"65px":"140px"};
    border-radius: 16px;
    margin-bottom: 12px;
  }
`;let Z=e=>{if(!P(e))return e;try{let i=H(e);return i.includes("�")?e:i}catch{return e}},O=e=>{try{let i=V.decode(e),r=new TextDecoder().decode(i);return r.includes("�")?e:r}catch{return e}},ee=e=>{let{types:i,primaryType:r,...l}=e.typedData;return a.jsxs(a.Fragment,{children:[a.jsx(ie,{data:l}),a.jsx($,{text:(o=e.typedData,JSON.stringify(o,null,2)),itemName:"full payload to clipboard"})," "]});var o};const te=({method:e,messageData:i,copy:r,iconUrl:l,isLoading:o,success:u,walletProxyIsLoading:m,errorMessage:g,isCancellable:x,onSign:c,onCancel:f,onClose:d})=>a.jsx(Q,{title:r.title,subtitle:r.description,showClose:!0,onClose:d,icon:X,iconVariant:"subtle",helpText:g?a.jsx(se,{children:g}):void 0,primaryCta:{label:r.buttonText,onClick:c,disabled:o||u||m,loading:o},secondaryCta:x?{label:"Not now",onClick:f,disabled:o||u||m}:void 0,watermark:!0,children:a.jsxs(J,{children:[l?a.jsx(Y,{style:{alignSelf:"center"},size:"sm",src:l,alt:"app image"}):null,a.jsxs(ae,{children:[e==="personal_sign"&&a.jsx(j,{children:Z(i)}),e==="eth_signTypedData_v4"&&a.jsx(ee,{typedData:i}),e==="solana_signMessage"&&a.jsx(j,{children:O(i)})]})]})}),_e={component:()=>{let{authenticated:e}=A(),{initializeWalletProxy:i,closePrivyModal:r}=M(),{navigate:l,data:o,onUserCloseViaDialogOrKeybindRef:u}=I(),[m,g]=n.useState(!0),[x,c]=n.useState(""),[f,d]=n.useState(),[y,_]=n.useState(null),[w,S]=n.useState(!1);n.useEffect(()=>{e||l("LandingScreen")},[e]),n.useEffect(()=>{i(k).then(s=>{g(!1),s||(c("An error has occurred, please try again."),d(new E(new C(x,T.E32603_DEFAULT_INTERNAL_ERROR.eipCode))))})},[]);let{method:R,data:v,confirmAndSign:L,onSuccess:D,onFailure:N,uiOptions:t}=o.signMessage,U={title:(t==null?void 0:t.title)||"Sign message",description:(t==null?void 0:t.description)||"Signing this message will not cost you any fees.",buttonText:(t==null?void 0:t.buttonText)||"Sign and continue"},h=s=>{s?D(s):N(f||new E(new C("The user rejected the request.",T.E4001_USER_REJECTED_REQUEST.eipCode))),r({shouldCallAuthOnSuccess:!1}),setTimeout(()=>{_(null),c(""),d(void 0)},200)};return u.current=()=>{h(y)},a.jsx(te,{method:R,messageData:v,copy:U,iconUrl:t!=null&&t.iconUrl&&typeof t.iconUrl=="string"?t.iconUrl:void 0,isLoading:w,success:y!==null,walletProxyIsLoading:m,errorMessage:x,isCancellable:t==null?void 0:t.isCancellable,onSign:async()=>{S(!0),c("");try{let s=await L();_(s),S(!1),setTimeout(()=>{h(s)},z)}catch(s){console.error(s);let b=s instanceof q&&s.code===F.MISSING_MFA_ENROLLMENT?s.message:"An error has occurred, please try again.";c(b),d(new E(new C(b,T.E32603_DEFAULT_INTERNAL_ERROR.eipCode))),S(!1)}},onCancel:()=>h(null),onClose:()=>h(y)})}};let ae=p.div`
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
`,j=p(K)`
  margin-top: 0;
`;export{_e as SignRequestScreen,te as SignRequestView,_e as default};
