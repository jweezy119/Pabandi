import{r as y,j as t}from"./react-Box1sH94.js";import{dx as P,d4 as V,eZ as z,dO as U,c$ as H}from"./useWallets-CWNYAw7o-DLFEMFiH.js";import{V as M,g as x}from"./PrivyProvider-BU0c5Pb7.js";import{h as R}from"./CopyableText-CQapvaMr-BsCo2XGp.js";import{n as C}from"./ScreenLayout-B5KIshKq-CpEHuYnT.js";import{t as Y}from"./InfoBanner-Cb3p1z12-CVPD_0JL.js";import{w as q,c as O,p as K}from"./SelectSourceAsset-BSYldHRK-CHXbiM46.js";import{c as N}from"./createLucideIcon-CVSIgLJh.js";import{H as Z}from"./hourglass-CnkYspTQ.js";import{C as X}from"./check-DOyRWnl2.js";import{C as E}from"./circle-x-_1Z93C1u.js";import"./index-D269D_Pz.js";import"./router-C4_Cl9MZ.js";import"./motion-CdFFQ9Lb.js";import"./http-CGGAVFcv.js";import"./hmac-BvgOPjNh.js";import"./walletconnect-registry-DLO3PACH-DfFvBEr1.js";import"./copy-Aesjo5GK.js";import"./ModalFooter-W9Sd_7dV-BikutTtP.js";import"./ArrowLeftIcon-DKl9bqEm.js";import"./Screen-BqYCWWp8-CRrjfVaN.js";import"./index-CWARkn2w-BvC_rsCU.js";import"./chevron-down-DjZj3CXP.js";/**
 * @license lucide-react v0.554.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const G=[["path",{d:"m16 11 2 2 4-4",key:"9rsbq5"}],["path",{d:"M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2",key:"1yyitq"}],["circle",{cx:"9",cy:"7",r:"4",key:"nufk8"}]],J=N("user-check",G),Q=e=>{try{return e.location.origin}catch{return}},ee=({data:e,onClose:a})=>t.jsx(C,{showClose:!0,onClose:a,title:"Initiate bank transfer",subtitle:"Use the details below to complete a bank transfer from your bank.",primaryCta:{label:"Done",onClick:a},watermark:!1,footerText:"Exchange rates and fees are set when you authorize and determine the amount you receive. You'll see the applicable rates and fees for your transaction separately",children:t.jsx(te,{children:(M[e.deposit_instructions.asset]||[]).map(([l,h],g)=>{let p=e.deposit_instructions[l];if(!p||Array.isArray(p))return null;let d=l==="asset"?p.toUpperCase():p,i=d.length>100?`${d.slice(0,9)}...${d.slice(-9)}`:d;return t.jsxs(se,{children:[t.jsx(re,{children:h}),t.jsx(R,{value:d,includeChildren:H,children:t.jsx(oe,{children:i})})]},g)})})});let te=x.ol`
  border-color: var(--privy-color-border-default);
  border-width: 1px;
  border-radius: var(--privy-border-radius-mdlg);
  border-style: solid;
  display: flex;
  flex-direction: column;

  && {
    padding: 0 1rem;
  }
`,se=x.li`
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 1rem 0;

  &:not(:first-of-type) {
    border-top: 1px solid var(--privy-color-border-default);
  }

  & > {
    :nth-child(1) {
      flex-basis: 30%;
    }

    :nth-child(2) {
      flex-basis: 60%;
    }
  }
`,re=x.span`
  color: var(--privy-color-foreground);
  font-kerning: none;
  font-variant-numeric: lining-nums proportional-nums;
  font-feature-settings: 'calt' off;

  /* text-xs/font-regular */
  font-size: 0.75rem;
  font-style: normal;
  font-weight: 400;
  line-height: 1.125rem; /* 150% */

  text-align: left;
  flex-shrink: 0;
`,oe=x.span`
  color: var(--privy-color-foreground);
  font-kerning: none;
  font-feature-settings: 'calt' off;

  /* text-sm/font-medium */
  font-size: 0.875rem;
  font-style: normal;
  font-weight: 500;
  line-height: 1.375rem; /* 157.143% */

  text-align: right;
  word-break: break-all;
`;const ae=({onClose:e})=>t.jsx(C,{showClose:!0,onClose:e,icon:E,iconVariant:"error",title:"Something went wrong",subtitle:"We couldn't complete account setup. This isn't caused by anything you did.",primaryCta:{label:"Close",onClick:e},watermark:!0}),ne=({onClose:e,reason:a})=>{let l=a?a.charAt(0).toLowerCase()+a.slice(1):void 0;return t.jsx(C,{showClose:!0,onClose:e,icon:E,iconVariant:"error",title:"Identity verification failed",subtitle:l?`We can't complete identity verification because ${l}. Please try again or contact support for assistance.`:"We couldn't verify your identity. Please try again or contact support for assistance.",primaryCta:{label:"Close",onClick:e},watermark:!0})},ie=({onClose:e,email:a})=>t.jsx(C,{showClose:!0,onClose:e,icon:Z,title:"Identity verification in progress",subtitle:"We're waiting for Persona to approve your identity verification. This usually takes a few minutes, but may take up to 24 hours.",primaryCta:{label:"Done",onClick:e},watermark:!0,children:t.jsxs(Y,{theme:"light",children:["You'll receive an email at ",a," once approved with instructions for completing your deposit."]})}),le=({onClose:e,onAcceptTerms:a,isLoading:l})=>t.jsx(C,{showClose:!0,onClose:e,icon:J,title:"Verify your identity to continue",subtitle:"Finish verification with Persona — it takes just a few minutes and requires a government ID.",helpText:t.jsxs(t.Fragment,{children:[`This app uses Bridge to securely connect accounts and move funds. By clicking "Accept," you agree to Bridge's`," ",t.jsx("a",{href:"https://www.bridge.xyz/legal",target:"_blank",rel:"noopener noreferrer",children:"Terms of Service"})," ","and"," ",t.jsx("a",{href:"https://www.bridge.xyz/legal/row-privacy-policy/bridge-building-limited",target:"_blank",rel:"noopener noreferrer",children:"Privacy Policy"}),"."]}),primaryCta:{label:"Accept and continue",onClick:a,loading:l},watermark:!0}),ce=({onClose:e})=>t.jsx(C,{showClose:!0,onClose:e,icon:X,iconVariant:"success",title:"Identity verified successfully",subtitle:"We've successfully verified your identity. Now initiate a bank transfer to view instructions.",primaryCta:{label:"Initiate bank transfer",onClick:()=>{},loading:!0},watermark:!0}),ue=({opts:e,onClose:a,onBack:l,onEditSourceAsset:h,onSelectAmount:g,isLoading:p})=>t.jsxs(C,{showClose:!0,onClose:a,showBack:!!l,onBack:l,headerTitle:`Buy ${e.destination.asset.toLocaleUpperCase()}`,primaryCta:{label:"Continue",onClick:g,loading:p},watermark:!0,children:[t.jsx(O,{currency:e.source.selectedAsset,inputMode:"decimal",autoFocus:!0}),t.jsx(K,{selectedAsset:e.source.selectedAsset,onEditSourceAsset:h})]}),de=({onClose:e,onBack:a,onAcceptTerms:l,onSelectAmount:h,onSelectSource:g,onEditSourceAsset:p,opts:d,state:i,email:v,isLoading:n})=>i.status==="select-amount"?t.jsx(ue,{onClose:e,onBack:a,onSelectAmount:h,onEditSourceAsset:p,opts:d,isLoading:n}):i.status==="select-source-asset"?t.jsx(q,{onSelectSource:g,opts:d,isLoading:n}):i.status==="kyc-prompt"?t.jsx(le,{onClose:e,onAcceptTerms:l,opts:d,isLoading:n}):i.status==="kyc-incomplete"?t.jsx(ie,{onClose:e,email:v}):i.status==="kyc-success"?t.jsx(ce,{onClose:e}):i.status==="kyc-error"?t.jsx(ne,{onClose:e,reason:i.reason}):i.status==="account-details"?t.jsx(ee,{onClose:e,data:i.data}):i.status==="create-customer-error"||i.status==="get-customer-error"?t.jsx(ae,{onClose:e}):null,$e={component:()=>{let{user:e}=P(),a=V().data;if(!(a!=null&&a.FundWithBankDepositScreen))throw Error("Missing data");let{onSuccess:l,onFailure:h,onBack:g,opts:p,createOrUpdateCustomer:d,getCustomer:i,getOrCreateVirtualAccount:v}=a.FundWithBankDepositScreen,[n,S]=y.useState(p),[k,r]=y.useState({status:"select-amount"}),[j,c]=y.useState(null),[_,o]=y.useState(!1),w=y.useRef(null),T=y.useCallback(async()=>{var b,f;let s;o(!0),c(null);try{s=await i({kycRedirectUrl:window.location.origin})}catch(u){if(!u||typeof u!="object"||!("status"in u)||u.status!==404)return r({status:"get-customer-error"}),c(u),void o(!1)}if(!s)try{s=await d({hasAcceptedTerms:!1,kycRedirectUrl:window.location.origin})}catch(u){return r({status:"create-customer-error"}),c(u),void o(!1)}if(!s)return r({status:"create-customer-error"}),c(Error("Unable to create customer")),void o(!1);if(s.status==="not_started"&&s.kyc_url)return r({status:"kyc-prompt",kycUrl:s.kyc_url}),void o(!1);if(s.status==="not_started")return r({status:"get-customer-error"}),c(Error("Unexpected user state")),void o(!1);if(s.status==="rejected")return r({status:"kyc-error",reason:(f=(b=s.rejection_reasons)==null?void 0:b[0])==null?void 0:f.reason}),c(Error("User KYC rejected.")),void o(!1);if(s.status==="incomplete")return r({status:"kyc-incomplete"}),void o(!1);if(s.status!=="active")return r({status:"get-customer-error"}),c(Error("Unexpected user state")),void o(!1);s.status;try{let u=await v({destination:n.destination,provider:n.provider,source:{asset:n.source.selectedAsset}});r({status:"account-details",data:u})}catch(u){return r({status:"create-customer-error"}),c(u),void o(!1)}},[n]),L=y.useCallback(async()=>{var u,B;if(c(null),o(!0),k.status!=="kyc-prompt")return c(Error("Unexpected state")),void o(!1);let s=z({location:k.kycUrl});try{await d({hasAcceptedTerms:!0})}catch(m){return s&&!s.closed&&s.close(),r({status:"create-customer-error"}),c(m),void o(!1)}if(!s)return c(Error("Unable to begin kyc flow.")),o(!1),void r({status:"create-customer-error"});w.current=new AbortController;let b=await(async(m,$)=>{let A=await U({operation:async()=>({done:Q(m)===window.location.origin,closed:m.closed}),until:({done:D,closed:F})=>D||F,delay:0,interval:500,attempts:360,signal:$});return A.status==="aborted"?(m.close(),{status:"aborted"}):A.status==="max_attempts"?{status:"timeout"}:A.result.done?(m.close(),{status:"redirected"}):{status:"closed"}})(s,w.current.signal);if(b.status==="aborted")return;if(b.status==="closed")return void o(!1);b.status;let f=await U({operation:()=>i({}),until:m=>m.status==="active"||m.status==="rejected",delay:0,interval:2e3,attempts:60,signal:w.current.signal});if(f.status!=="aborted"){if(f.status==="max_attempts")return r({status:"kyc-incomplete"}),void o(!1);if(f.status,f.result.status==="rejected")return r({status:"kyc-error",reason:(B=(u=f.result.rejection_reasons)==null?void 0:u[0])==null?void 0:B.reason}),c(Error("User KYC rejected.")),void o(!1);if(f.result.status!=="active")return r({status:"kyc-incomplete"}),void o(!1);s.closed||s.close(),f.result.status;try{r({status:"kyc-success"});let m=await v({destination:n.destination,provider:n.provider,source:{asset:n.source.selectedAsset}});r({status:"account-details",data:m})}catch(m){r({status:"create-customer-error"}),c(m)}finally{o(!1)}}},[r,c,o,d,v,k,n,w]),W=y.useCallback(s=>{r({status:"select-amount"}),S({...n,source:{...n.source,selectedAsset:s}})},[r,S]),I=y.useCallback(()=>{r({status:"select-source-asset"})},[r]);return t.jsx(de,{onClose:y.useCallback(async()=>{var s;(s=w.current)==null||s.abort(),!n.showBackButton||k.status!=="select-amount"&&k.status!=="select-source-asset"?j?h(j):await l():h(Error("User cancelled funding"))},[j,w,h,l,n.showBackButton,k.status]),onBack:g,opts:n,state:k,isLoading:_,email:e.email.address,onAcceptTerms:L,onSelectAmount:T,onSelectSource:W,onEditSourceAsset:I})}};export{$e as FundWithBankDepositScreen,$e as default};
