import{r as d,j as t}from"./react-CYcAy0-I.js";import{d4 as T,d5 as I,d7 as C,ds as y,d0 as h}from"./useWallets-CZJaF_gn-RAJjK8iM.js";import{a as O,b as n}from"./PrivyProvider-ClsDM6ha.js";import{h as q}from"./CopyToClipboard-i_OQSBJr-CcsEJoln.js";import{n as B}from"./OpenLink-CUpJ1mOr-JZTiC4qo.js";import{$ as E}from"./QrCode-C3Q67rD4-CEUUT0xA.js";import{a as M}from"./ScreenLayout-ClU-PHsQ-DujYRatQ.js";import{l as x}from"./farcaster-DPlSjvF5-DHbFk_CW.js";import"./index-Cgj8ax36.js";import"./router-Ba7Up_Kh.js";import"./http-dRDNrHTx.js";import"./motion-YL6sJwt_.js";import"./hmac-BhgPGOEP.js";import"./walletconnect-registry-DLO3PACH-CcQ9LSD_.js";import"./browser-B3I1E8zN.js";import"./dijkstra-COg3n3zL.js";import"./ModalHeader-Cpr12QDv-BcyMDg_L.js";import"./ArrowLeftIcon-D2FIZ8qX.js";import"./Screen-BeICRa3l-CHNd9Djs.js";import"./index-CWARkn2w-CX3kLAV9.js";let S="#8a63d2";const _=({appName:u,loading:p,success:i,errorMessage:e,connectUri:r,onBack:s,onClose:c,onOpenFarcaster:o})=>t.jsx(M,h.isMobile||p?h.isIOS?{title:e?e.message:"Add a signer to Farcaster",subtitle:e?e.detail:`This will allow ${u} to add casts, likes, follows, and more on your behalf.`,icon:x,iconVariant:"loading",iconLoadingStatus:{success:i,fail:!!e},primaryCta:r&&o?{label:"Open Farcaster app",onClick:o}:void 0,onBack:s,onClose:c,watermark:!0}:{title:e?e.message:"Requesting signer from Farcaster",subtitle:e?e.detail:"This should only take a moment",icon:x,iconVariant:"loading",iconLoadingStatus:{success:i,fail:!!e},onBack:s,onClose:c,watermark:!0,children:r&&h.isMobile&&t.jsx(A,{children:t.jsx(B,{text:"Take me to Farcaster",url:r,color:S})})}:{title:"Add a signer to Farcaster",subtitle:`This will allow ${u} to add casts, likes, follows, and more on your behalf.`,onBack:s,onClose:c,watermark:!0,children:t.jsxs(R,{children:[t.jsx(L,{children:r?t.jsx(E,{url:r,size:275,squareLogoElement:x}):t.jsx(V,{children:t.jsx(O,{})})}),t.jsxs(N,{children:[t.jsx(P,{children:"Or copy this link and paste it into a phone browser to open the Farcaster app."}),r&&t.jsx(q,{text:r,itemName:"link",color:S})]})]})});let A=n.div`
  margin-top: 24px;
`,R=n.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 24px;
`,L=n.div`
  padding: 24px;
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 275px;
`,N=n.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 16px;
`,P=n.div`
  font-size: 0.875rem;
  text-align: center;
  color: var(--privy-color-foreground-2);
`,V=n.div`
  position: relative;
  width: 82px;
  height: 82px;
`;const le={component:()=>{let{lastScreen:u,navigateBack:p,data:i}=T(),e=I(),{requestFarcasterSignerStatus:r,closePrivyModal:s}=C(),[c,o]=d.useState(void 0),[k,v]=d.useState(!1),[b,w]=d.useState(!1),g=d.useRef([]),a=i==null?void 0:i.farcasterSigner;d.useEffect((()=>{let j=Date.now(),l=setInterval((async()=>{if(!(a!=null&&a.public_key))return clearInterval(l),void o({retryable:!0,message:"Connect failed",detail:"Something went wrong. Please try again."});a.status==="approved"&&(clearInterval(l),v(!1),w(!0),g.current.push(setTimeout((()=>s({shouldCallAuthOnSuccess:!1,isSuccess:!0})),y)));let m=await r(a==null?void 0:a.public_key),F=Date.now()-j;m.status==="approved"?(clearInterval(l),v(!1),w(!0),g.current.push(setTimeout((()=>s({shouldCallAuthOnSuccess:!1,isSuccess:!0})),y))):F>3e5?(clearInterval(l),o({retryable:!0,message:"Connect failed",detail:"The request timed out. Try again."})):m.status==="revoked"&&(clearInterval(l),o({retryable:!0,message:"Request rejected",detail:"The request was rejected. Please try again."}))}),2e3);return()=>{clearInterval(l),g.current.forEach((m=>clearTimeout(m)))}}),[]);let f=(a==null?void 0:a.status)==="pending_approval"?a.signer_approval_url:void 0;return t.jsx(_,{appName:e.name,loading:k,success:b,errorMessage:c,connectUri:f,onBack:u?p:void 0,onClose:()=>s(),onOpenFarcaster:()=>{f&&(window.location.href=f)}})}};export{le as FarcasterSignerStatusScreen,_ as FarcasterSignerStatusView,le as default};
