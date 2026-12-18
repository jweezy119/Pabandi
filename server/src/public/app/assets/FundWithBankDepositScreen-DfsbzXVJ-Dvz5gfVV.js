import{r as y,j as t}from"./react-CYcAy0-I.js";import{d6 as z,d4 as M,e$ as P,dL as E,d0 as H}from"./useWallets-CZJaF_gn-RAJjK8iM.js";import{b as x}from"./PrivyProvider-ClsDM6ha.js";import{h as V}from"./CopyableText-CQapvaMr-8sH_7aJW.js";import{H as R,e as Y,M as q,d as K}from"./SelectSourceAsset-uAAUJfYl-CzGNhY4m.js";import{a as C}from"./ScreenLayout-ClU-PHsQ-DujYRatQ.js";import{t as N}from"./InfoBanner-Cb3p1z12-CnWL2P52.js";import{c as O}from"./createLucideIcon-DiEH5rf9.js";import{H as X}from"./hourglass-CYKUAwaN.js";import{C as Z}from"./check-mfTQmJdi.js";import{C as U}from"./circle-x-0Hr45Xs3.js";import"./index-Cgj8ax36.js";import"./router-Ba7Up_Kh.js";import"./http-dRDNrHTx.js";import"./motion-YL6sJwt_.js";import"./hmac-BhgPGOEP.js";import"./walletconnect-registry-DLO3PACH-CcQ9LSD_.js";import"./copy-Dj4YfIT0.js";import"./sanitize-amount-input-DE8xlD-I-BIlzqZA5.js";import"./chevron-down-DIolqINj.js";import"./ModalHeader-Cpr12QDv-BcyMDg_L.js";import"./ArrowLeftIcon-D2FIZ8qX.js";import"./Screen-BeICRa3l-CHNd9Djs.js";import"./index-CWARkn2w-CX3kLAV9.js";/**
 * @license lucide-react v0.554.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const G=[["path",{d:"m16 11 2 2 4-4",key:"9rsbq5"}],["path",{d:"M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2",key:"1yyitq"}],["circle",{cx:"9",cy:"7",r:"4",key:"nufk8"}]],J=O("user-check",G),Q=e=>{try{return e.location.origin}catch{return}},ee=({data:e,onClose:a})=>t.jsx(C,{showClose:!0,onClose:a,title:"Initiate bank transfer",subtitle:"Use the details below to complete a bank transfer from your bank.",primaryCta:{label:"Done",onClick:a},watermark:!1,footerText:"Exchange rates and fees are set when you authorize and determine the amount you receive. You'll see the applicable rates and fees for your transaction separately",children:t.jsx(te,{children:(K[e.deposit_instructions.asset]||[]).map((([l,h],k)=>{let p=e.deposit_instructions[l];if(!p||Array.isArray(p))return null;let d=l==="asset"?p.toUpperCase():p,n=d.length>100?`${d.slice(0,9)}...${d.slice(-9)}`:d;return t.jsxs(se,{children:[t.jsx(re,{children:h}),t.jsx(V,{value:d,includeChildren:H.isMobile,children:t.jsx(oe,{children:n})})]},k)}))})});let te=x.ol`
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
`;const ae=({onClose:e})=>t.jsx(C,{showClose:!0,onClose:e,icon:U,iconVariant:"error",title:"Something went wrong",subtitle:"We couldn't complete account setup. This isn't caused by anything you did.",primaryCta:{label:"Close",onClick:e},watermark:!0}),ie=({onClose:e,reason:a})=>{let l=a?a.charAt(0).toLowerCase()+a.slice(1):void 0;return t.jsx(C,{showClose:!0,onClose:e,icon:U,iconVariant:"error",title:"Identity verification failed",subtitle:l?`We can't complete identity verification because ${l}. Please try again or contact support for assistance.`:"We couldn't verify your identity. Please try again or contact support for assistance.",primaryCta:{label:"Close",onClick:e},watermark:!0})},ne=({onClose:e,email:a})=>t.jsx(C,{showClose:!0,onClose:e,icon:X,title:"Identity verification in progress",subtitle:"We're waiting for Persona to approve your identity verification. This usually takes a few minutes, but may take up to 24 hours.",primaryCta:{label:"Done",onClick:e},watermark:!0,children:t.jsxs(N,{theme:"light",children:["You'll receive an email at ",a," once approved with instructions for completing your deposit."]})}),le=({onClose:e,onAcceptTerms:a,isLoading:l})=>t.jsx(C,{showClose:!0,onClose:e,icon:J,title:"Verify your identity to continue",subtitle:"Finish verification with Persona — it takes just a few minutes and requires a government ID.",helpText:t.jsxs(t.Fragment,{children:[`This app uses Bridge to securely connect accounts and move funds. By clicking "Accept," you agree to Bridge's`," ",t.jsx("a",{href:"https://www.bridge.xyz/legal",target:"_blank",rel:"noopener noreferrer",children:"Terms of Service"})," ","and"," ",t.jsx("a",{href:"https://www.bridge.xyz/legal/row-privacy-policy/bridge-building-limited",target:"_blank",rel:"noopener noreferrer",children:"Privacy Policy"}),"."]}),primaryCta:{label:"Accept and continue",onClick:a,loading:l},watermark:!0}),ce=({onClose:e})=>t.jsx(C,{showClose:!0,onClose:e,icon:Z,iconVariant:"success",title:"Identity verified successfully",subtitle:"We've successfully verified your identity. Now initiate a bank transfer to view instructions.",primaryCta:{label:"Initiate bank transfer",onClick:()=>{},loading:!0},watermark:!0}),ue=({opts:e,onClose:a,onBack:l,onEditSourceAsset:h,onSelectAmount:k,isLoading:p})=>t.jsxs(C,{showClose:!0,onClose:a,showBack:!!l,onBack:l,headerTitle:`Buy ${e.destination.asset.toLocaleUpperCase()}`,primaryCta:{label:"Continue",onClick:k,loading:p},watermark:!0,children:[t.jsx(Y,{currency:e.source.selectedAsset,inputMode:"decimal",autoFocus:!0}),t.jsx(q,{selectedAsset:e.source.selectedAsset,onEditSourceAsset:h})]}),de=({onClose:e,onBack:a,onAcceptTerms:l,onSelectAmount:h,onSelectSource:k,onEditSourceAsset:p,opts:d,state:n,email:w,isLoading:i})=>n.status==="select-amount"?t.jsx(ue,{onClose:e,onBack:a,onSelectAmount:h,onEditSourceAsset:p,opts:d,isLoading:i}):n.status==="select-source-asset"?t.jsx(R,{onSelectSource:k,opts:d,isLoading:i}):n.status==="kyc-prompt"?t.jsx(le,{onClose:e,onAcceptTerms:l,opts:d,isLoading:i}):n.status==="kyc-incomplete"?t.jsx(ne,{onClose:e,email:w}):n.status==="kyc-success"?t.jsx(ce,{onClose:e}):n.status==="kyc-error"?t.jsx(ie,{onClose:e,reason:n.reason}):n.status==="account-details"?t.jsx(ee,{onClose:e,data:n.data}):n.status==="create-customer-error"||n.status==="get-customer-error"?t.jsx(ae,{onClose:e}):null,De={component:()=>{let{user:e}=z(),a=M().data;if(!(a!=null&&a.FundWithBankDepositScreen))throw Error("Missing data");let{onSuccess:l,onFailure:h,onBack:k,opts:p,createOrUpdateCustomer:d,getCustomer:n,getOrCreateVirtualAccount:w}=a.FundWithBankDepositScreen,[i,S]=y.useState(p),[g,r]=y.useState({status:"select-amount"}),[j,c]=y.useState(null),[L,o]=y.useState(!1),b=y.useRef(null),T=y.useCallback((async()=>{var v,f;let s;o(!0),c(null);try{s=await n({kycRedirectUrl:window.location.origin})}catch(u){if(!u||typeof u!="object"||!("status"in u)||u.status!==404)return r({status:"get-customer-error"}),c(u),void o(!1)}if(!s)try{s=await d({hasAcceptedTerms:!1,kycRedirectUrl:window.location.origin})}catch(u){return r({status:"create-customer-error"}),c(u),void o(!1)}if(!s)return r({status:"create-customer-error"}),c(Error("Unable to create customer")),void o(!1);if(s.status==="not_started"&&s.kyc_url)return r({status:"kyc-prompt",kycUrl:s.kyc_url}),void o(!1);if(s.status==="not_started")return r({status:"get-customer-error"}),c(Error("Unexpected user state")),void o(!1);if(s.status==="rejected")return r({status:"kyc-error",reason:(f=(v=s.rejection_reasons)==null?void 0:v[0])==null?void 0:f.reason}),c(Error("User KYC rejected.")),void o(!1);if(s.status==="incomplete")return r({status:"kyc-incomplete"}),void o(!1);if(s.status!=="active")return r({status:"get-customer-error"}),c(Error("Unexpected user state")),void o(!1);s.status;try{let u=await w({destination:i.destination,provider:i.provider,source:{asset:i.source.selectedAsset}});r({status:"account-details",data:u})}catch(u){return r({status:"create-customer-error"}),c(u),void o(!1)}}),[i]),_=y.useCallback((async()=>{var u,B;if(c(null),o(!0),g.status!=="kyc-prompt")return c(Error("Unexpected state")),void o(!1);let s=P({location:g.kycUrl});try{await d({hasAcceptedTerms:!0})}catch(m){return s&&!s.closed&&s.close(),r({status:"create-customer-error"}),c(m),void o(!1)}if(!s)return c(Error("Unable to begin kyc flow.")),o(!1),void r({status:"create-customer-error"});b.current=new AbortController;let v=await(async(m,$)=>{let A=await E({operation:async()=>({done:Q(m)===window.location.origin,closed:m.closed}),until:({done:D,closed:F})=>D||F,delay:0,interval:500,attempts:360,signal:$});return A.status==="aborted"?(m.close(),{status:"aborted"}):A.status==="max_attempts"?{status:"timeout"}:A.result.done?(m.close(),{status:"redirected"}):{status:"closed"}})(s,b.current.signal);if(v.status==="aborted")return;if(v.status==="closed")return void o(!1);v.status;let f=await E({operation:()=>n({}),until:m=>m.status==="active"||m.status==="rejected",delay:0,interval:2e3,attempts:60,signal:b.current.signal});if(f.status!=="aborted"){if(f.status==="max_attempts")return r({status:"kyc-incomplete"}),void o(!1);if(f.status,f.result.status==="rejected")return r({status:"kyc-error",reason:(B=(u=f.result.rejection_reasons)==null?void 0:u[0])==null?void 0:B.reason}),c(Error("User KYC rejected.")),void o(!1);if(f.result.status!=="active")return r({status:"kyc-incomplete"}),void o(!1);s.closed||s.close(),f.result.status;try{r({status:"kyc-success"});let m=await w({destination:i.destination,provider:i.provider,source:{asset:i.source.selectedAsset}});r({status:"account-details",data:m})}catch(m){r({status:"create-customer-error"}),c(m)}finally{o(!1)}}}),[r,c,o,d,w,g,i,b]),W=y.useCallback((s=>{r({status:"select-amount"}),S({...i,source:{...i.source,selectedAsset:s}})}),[r,S]),I=y.useCallback((()=>{r({status:"select-source-asset"})}),[r]);return t.jsx(de,{onClose:y.useCallback((async()=>{var s;(s=b.current)==null||s.abort(),!i.showBackButton||g.status!=="select-amount"&&g.status!=="select-source-asset"?j?h(j):await l():h(Error("User cancelled funding"))}),[j,b,h,l,i.showBackButton,g.status]),onBack:k,opts:i,state:g,isLoading:L,email:e.email.address,onAcceptTerms:_,onSelectAmount:T,onSelectSource:W,onEditSourceAsset:I})}};export{De as FundWithBankDepositScreen,De as default};
