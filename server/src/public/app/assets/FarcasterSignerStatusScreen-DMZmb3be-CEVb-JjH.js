import{r as d,j as t}from"./react-Box1sH94.js";import{d4 as T,d5 as I,d6 as C,du as w,c$ as y,d$ as O}from"./useWallets-CWNYAw7o-C6Ay2Cpa.js";import{a as _,g as n}from"./PrivyProvider-DfPCVm4a.js";import{h as q}from"./CopyToClipboard-i_OQSBJr-DVuVDGzd.js";import{n as B}from"./OpenLink-CUpJ1mOr-BENh8ZA9.js";import{x as E}from"./QrCode-q6VkcfwB-QHsNA7bK.js";import{n as A}from"./ScreenLayout-B5KIshKq-DPEN1apO.js";import{l as h}from"./farcaster-DPlSjvF5-DYzkMpRj.js";import"./index-C1A-h0qr.js";import"./router-C4_Cl9MZ.js";import"./motion-CdFFQ9Lb.js";import"./http-CGGAVFcv.js";import"./hmac-BvgOPjNh.js";import"./walletconnect-registry-DLO3PACH-Cq7fylMW.js";import"./browser-CYAfahY6.js";import"./dijkstra-D_NXgYpA.js";import"./ModalFooter-W9Sd_7dV-BbE4GRNw.js";import"./ArrowLeftIcon-DKl9bqEm.js";import"./Screen-BqYCWWp8-3tXhdNf-.js";import"./index-CWARkn2w-Ca9GdGvp.js";let S="#8a63d2";const M=({appName:u,loading:p,success:i,errorMessage:e,connectUri:r,onBack:s,onClose:c,onOpenFarcaster:o})=>t.jsx(A,y||p?O?{title:e?e.message:"Add a signer to Farcaster",subtitle:e?e.detail:`This will allow ${u} to add casts, likes, follows, and more on your behalf.`,icon:h,iconVariant:"loading",iconLoadingStatus:{success:i,fail:!!e},primaryCta:r&&o?{label:"Open Farcaster app",onClick:o}:void 0,onBack:s,onClose:c,watermark:!0}:{title:e?e.message:"Requesting signer from Farcaster",subtitle:e?e.detail:"This should only take a moment",icon:h,iconVariant:"loading",iconLoadingStatus:{success:i,fail:!!e},onBack:s,onClose:c,watermark:!0,children:r&&y&&t.jsx(R,{children:t.jsx(B,{text:"Take me to Farcaster",url:r,color:S})})}:{title:"Add a signer to Farcaster",subtitle:`This will allow ${u} to add casts, likes, follows, and more on your behalf.`,onBack:s,onClose:c,watermark:!0,children:t.jsxs(D,{children:[t.jsx(L,{children:r?t.jsx(E,{url:r,size:275,squareLogoElement:h}):t.jsx(U,{children:t.jsx(_,{})})}),t.jsxs(N,{children:[t.jsx(P,{children:"Or copy this link and paste it into a phone browser to open the Farcaster app."}),r&&t.jsx(q,{text:r,itemName:"link",color:S})]})]})});let R=n.div`
  margin-top: 24px;
`,D=n.div`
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
`,U=n.div`
  position: relative;
  width: 82px;
  height: 82px;
`;const ne={component:()=>{let{lastScreen:u,navigateBack:p,data:i}=T(),e=I(),{requestFarcasterSignerStatus:r,closePrivyModal:s}=C(),[c,o]=d.useState(void 0),[k,x]=d.useState(!1),[j,v]=d.useState(!1),g=d.useRef([]),a=i==null?void 0:i.farcasterSigner;d.useEffect(()=>{let b=Date.now(),l=setInterval(async()=>{if(!(a!=null&&a.public_key))return clearInterval(l),void o({retryable:!0,message:"Connect failed",detail:"Something went wrong. Please try again."});a.status==="approved"&&(clearInterval(l),x(!1),v(!0),g.current.push(setTimeout(()=>s({shouldCallAuthOnSuccess:!1,isSuccess:!0}),w)));let m=await r(a==null?void 0:a.public_key),F=Date.now()-b;m.status==="approved"?(clearInterval(l),x(!1),v(!0),g.current.push(setTimeout(()=>s({shouldCallAuthOnSuccess:!1,isSuccess:!0}),w))):F>3e5?(clearInterval(l),o({retryable:!0,message:"Connect failed",detail:"The request timed out. Try again."})):m.status==="revoked"&&(clearInterval(l),o({retryable:!0,message:"Request rejected",detail:"The request was rejected. Please try again."}))},2e3);return()=>{clearInterval(l),g.current.forEach(m=>clearTimeout(m))}},[]);let f=(a==null?void 0:a.status)==="pending_approval"?a.signer_approval_url:void 0;return t.jsx(M,{appName:e.name,loading:k,success:j,errorMessage:c,connectUri:f,onBack:u?p:void 0,onClose:s,onOpenFarcaster:()=>{f&&(window.location.href=f)}})}};export{ne as FarcasterSignerStatusScreen,M as FarcasterSignerStatusView,ne as default};
