import{r as y,j as e}from"./react-CYcAy0-I.js";import{b as m,$ as pe}from"./PrivyProvider-ClsDM6ha.js";import{d7 as Qe,dP as Xe,f6 as fe,d5 as ge,e6 as K,cg as _e}from"./useWallets-CZJaF_gn-RAJjK8iM.js";import{p as W,i as Ye,n as ee,h as ye,a as Ze}from"./ModalHeader-Cpr12QDv-BcyMDg_L.js";import{e as n,t as H,s,i,a as Ge}from"./Value-D-JAYuj8-Db0vlOaJ.js";import{e as z}from"./ErrorMessage-D8VaAP5m-51AI-kDB.js";import{r as F}from"./LabelXs-oqZNqbm_-DNHvYq27.js";import{r as ve}from"./Subtitle-CV-2yKE4-Bq-87iyK.js";import{e as we}from"./Title-BnzYV3Is-OhYVtiCk.js";import{p as d}from"./Address-D5tC5qEI-BGE5g2aO.js";import{j as Ke}from"./WalletInfoCard-CSkCsvo0-D9lhFLyP.js";import{i as be}from"./LoadingSkeleton-BMsgO5PV-BEA3SN12.js";import{d as We}from"./shared-FM0rljBt-CMBmfpzl.js";import{o as er,F as rr}from"./Checkbox-D1EDeo41-C3EDJKOl.js";import{i as sr}from"./ErrorBanner-BcpGRt0h-UEA_9bf5.js";import{t as de}from"./WarningBanner-ZZqCEtZK-CA99O_c0.js";import{i as ke}from"./JsonTree-BHzNC-ic-KNFW6GNS.js";import{E as nr}from"./index-Cgj8ax36.js";import{F as Te}from"./ChevronDownIcon-BkyMRZY_.js";import{a as ir}from"./index.browser-CPYPEadq.js";function tr({title:a,titleId:o,...t},u){return y.createElement("svg",Object.assign({xmlns:"http://www.w3.org/2000/svg",fill:"none",viewBox:"0 0 24 24",strokeWidth:1.5,stroke:"currentColor","aria-hidden":"true","data-slot":"icon",ref:u,"aria-labelledby":o},t),a?y.createElement("title",{id:o},a):null,y.createElement("path",{strokeLinecap:"round",strokeLinejoin:"round",d:"M13.5 4.5 21 12m0 0-7.5 7.5M21 12H3"}))}const or=y.forwardRef(tr);function ar({title:a,titleId:o,...t},u){return y.createElement("svg",Object.assign({xmlns:"http://www.w3.org/2000/svg",fill:"none",viewBox:"0 0 24 24",strokeWidth:1.5,stroke:"currentColor","aria-hidden":"true","data-slot":"icon",ref:u,"aria-labelledby":o},t),a?y.createElement("title",{id:o},a):null,y.createElement("path",{strokeLinecap:"round",strokeLinejoin:"round",d:"m3.75 13.5 10.5-11.25L12 10.5h8.25L9.75 21.75 12 13.5H3.75Z"}))}const Ie=y.forwardRef(ar);function lr({title:a,titleId:o,...t},u){return y.createElement("svg",Object.assign({xmlns:"http://www.w3.org/2000/svg",fill:"none",viewBox:"0 0 24 24",strokeWidth:1.5,stroke:"currentColor","aria-hidden":"true","data-slot":"icon",ref:u,"aria-labelledby":o},t),a?y.createElement("title",{id:o},a):null,y.createElement("path",{strokeLinecap:"round",strokeLinejoin:"round",d:"M8.25 7.5V6.108c0-1.135.845-2.098 1.976-2.192.373-.03.748-.057 1.123-.08M15.75 18H18a2.25 2.25 0 0 0 2.25-2.25V6.108c0-1.135-.845-2.098-1.976-2.192a48.424 48.424 0 0 0-1.123-.08M15.75 18.75v-1.875a3.375 3.375 0 0 0-3.375-3.375h-1.5a1.125 1.125 0 0 1-1.125-1.125v-1.5A3.375 3.375 0 0 0 6.375 7.5H5.25m11.9-3.664A2.251 2.251 0 0 0 15 2.25h-1.5a2.251 2.251 0 0 0-2.15 1.586m5.8 0c.065.21.1.433.1.664v.75h-6V4.5c0-.231.035-.454.1-.664M6.75 7.5H4.875c-.621 0-1.125.504-1.125 1.125v12c0 .621.504 1.125 1.125 1.125h9.75c.621 0 1.125-.504 1.125-1.125V16.5a9 9 0 0 0-9-9Z"}))}const dr=y.forwardRef(lr),q=m(n)`
  cursor: pointer;
  display: inline-flex;
  gap: 8px;
  align-items: center;
  color: var(--privy-color-accent);
  svg {
    fill: var(--privy-color-accent);
  }
`;var ce=({iconUrl:a,value:o,symbol:t,usdValue:u,nftName:M,nftCount:v,decimals:x,$isLoading:l})=>{if(l)return e.jsx(xe,{$isLoading:l});let S=o&&u&&x?(function(w,b,A){let k=parseFloat(w),h=parseFloat(A);if(k===0||h===0||Number.isNaN(k)||Number.isNaN(h))return w;let f=Math.ceil(-Math.log10(.01/(h/k))),p=Math.pow(10,f=Math.max(f=Math.min(f,b),1)),T=+(Math.floor(k*p)/p).toFixed(f).replace(/\.?0+$/,"");return Intl.NumberFormat(void 0,{maximumFractionDigits:b}).format(T)})(o,x,u):o;return e.jsxs("div",{children:[e.jsxs(xe,{$isLoading:l,children:[a&&e.jsx(xr,{src:a,alt:"Token icon"}),v&&v>1?v+"x":void 0," ",M,S," ",t]}),u&&e.jsxs(cr,{$isLoading:l,children:["$",u]})]})};let xe=m.span`
  color: var(--privy-color-foreground);
  font-size: 0.875rem;
  font-weight: 500;
  line-height: 1.375rem;
  word-break: break-all;
  text-align: right;
  display: flex;
  justify-content: flex-end;

  /**
   * @NOTE This is a code smell anti-pattern for styling components.
   * We are mixing JSX definitions with styled-components CSS definitions.
   * This is not ideal and should be refactored in the future to separate concerns.
   * This is also hard to read, as it makes it difficult to understand the structure
   * of the component and its styles by viewing the JSX.
   */

  ${be}
`;const cr=m.span`
  color: var(--privy-color-foreground-2);
  font-size: 12px;
  font-weight: 400;
  line-height: 18px;
  word-break: break-all;
  text-align: right;
  display: flex;
  justify-content: flex-end;

  ${be}
`;let xr=m.img`
  height: 14px;
  width: 14px;
  margin-right: 4px;
  object-fit: contain;
`;const hr=a=>{var l,S,w,b,A,k,h,f;let{chain:o,transactionDetails:t,isTokenContractInfoLoading:u,symbol:M}=a,{action:v,functionName:x}=t;return e.jsx(We,{children:e.jsxs(H,{children:[v!=="transaction"&&e.jsxs(s,{children:[e.jsx(n,{children:"Action"}),e.jsx(i,{children:x})]}),x==="mint"&&"args"in t&&t.args.filter((p=>p)).map(((p,T)=>{var c,I;return e.jsxs(s,{children:[e.jsx(n,{children:`Param ${T}`}),e.jsx(i,{children:typeof p=="string"&&_e(p)?e.jsx(d,{address:p,url:(I=(c=o==null?void 0:o.blockExplorers)==null?void 0:c.default)==null?void 0:I.url,showCopyIcon:!1}):p==null?void 0:p.toString()})]},T)})),x==="setApprovalForAll"&&t.operator&&e.jsxs(s,{children:[e.jsx(n,{children:"Operator"}),e.jsx(i,{children:e.jsx(d,{address:t.operator,url:(S=(l=o==null?void 0:o.blockExplorers)==null?void 0:l.default)==null?void 0:S.url,showCopyIcon:!1})})]}),x==="setApprovalForAll"&&t.approved!==void 0&&e.jsxs(s,{children:[e.jsx(n,{children:"Set approval to"}),e.jsx(i,{children:t.approved?"true":"false"})]}),x==="transfer"||x==="transferWithMemo"||x==="transferFrom"||x==="safeTransferFrom"||x==="approve"?e.jsxs(e.Fragment,{children:["formattedAmount"in t&&t.formattedAmount&&e.jsxs(s,{children:[e.jsx(n,{children:"Amount"}),e.jsxs(i,{$isLoading:u,children:[t.formattedAmount," ",M]})]}),"tokenId"in t&&t.tokenId&&e.jsxs(s,{children:[e.jsx(n,{children:"Token ID"}),e.jsx(i,{children:t.tokenId.toString()})]})]}):null,x==="safeBatchTransferFrom"&&e.jsxs(e.Fragment,{children:["amounts"in t&&t.amounts&&e.jsxs(s,{children:[e.jsx(n,{children:"Amounts"}),e.jsx(i,{children:t.amounts.join(", ")})]}),"tokenIds"in t&&t.tokenIds&&e.jsxs(s,{children:[e.jsx(n,{children:"Token IDs"}),e.jsx(i,{children:t.tokenIds.join(", ")})]})]}),x==="approve"&&t.spender&&e.jsxs(s,{children:[e.jsx(n,{children:"Spender"}),e.jsx(i,{children:e.jsx(d,{address:t.spender,url:(b=(w=o==null?void 0:o.blockExplorers)==null?void 0:w.default)==null?void 0:b.url,showCopyIcon:!1})})]}),(x==="transferFrom"||x==="safeTransferFrom"||x==="safeBatchTransferFrom")&&t.transferFrom&&e.jsxs(s,{children:[e.jsx(n,{children:"Transferring from"}),e.jsx(i,{children:e.jsx(d,{address:t.transferFrom,url:(k=(A=o==null?void 0:o.blockExplorers)==null?void 0:A.default)==null?void 0:k.url,showCopyIcon:!1})})]}),(x==="transferFrom"||x==="safeTransferFrom"||x==="safeBatchTransferFrom")&&t.transferTo&&e.jsxs(s,{children:[e.jsx(n,{children:"Transferring to"}),e.jsx(i,{children:e.jsx(d,{address:t.transferTo,url:(f=(h=o==null?void 0:o.blockExplorers)==null?void 0:h.default)==null?void 0:f.url,showCopyIcon:!1})})]})]})})},mr=({variant:a,setPreventMaliciousTransaction:o,colorScheme:t="light",preventMaliciousTransaction:u})=>a==="warn"?e.jsx(G,{children:e.jsxs(de,{theme:t,children:[e.jsx("span",{style:{fontWeight:"500"},children:"Warning: Suspicious transaction"}),e.jsx("br",{}),"This has been flagged as a potentially deceptive request. Approving could put your assets or funds at risk."]})}):a==="error"?e.jsx(e.Fragment,{children:e.jsxs(G,{children:[e.jsx(sr,{theme:t,children:e.jsxs("div",{children:[e.jsx("strong",{children:"This is a malicious transaction"}),e.jsx("br",{}),"This transaction transfers tokens to a known malicious address. Proceeding may result in the loss of valuable assets."]})}),e.jsxs(jr,{children:[e.jsx(er,{color:"var(--privy-color-error)",checked:!u,readOnly:!0,onClick:()=>o(!u)}),e.jsx("span",{children:"I understand and want to proceed anyways."})]})]})}):a==="unavailable"?e.jsx(G,{children:e.jsxs(de,{theme:t,children:[e.jsx("span",{style:{fontWeight:"500"},children:"Transaction could not be verified"}),e.jsx("br",{}),"Security scanning is unavailable for this transaction. Review the details carefully before approving."]})}):null;let G=m.div`
  margin-top: 1.5rem;
`,jr=m.div`
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin-top: 0.75rem;
`;const ur=({transaction:a})=>e.jsx(pr,{as:"pre","aria-label":"Raw transaction data",tabIndex:0,children:ir().decode(a)});let pr=m(ke)`
  && {
    margin-top: 1rem;
  }

  min-width: 0;
  max-width: 100%;
  overflow: auto;
  overflow-wrap: anywhere;
`;const fr=({transactionRequest:a})=>e.jsx(gr,{as:"pre","aria-label":"Raw transaction data",tabIndex:0,children:JSON.stringify(a,((o,t)=>typeof t=="bigint"?t.toString():t),2)});let gr=m(ke)`
  && {
    margin-top: 1rem;
  }

  min-width: 0;
  max-width: 100%;
  overflow: auto;
  overflow-wrap: anywhere;
`;const yr=({transactionIndex:a,maxIndex:o})=>typeof a!="number"||o===0?"":` (${a+1} / ${o+1})`,Kr=({img:a,submitError:o,prepareError:t,onClose:u,action:M,title:v,subtitle:x,txValue:l,rawTransaction:S,to:w,tokenAddress:b,network:A,missingFunds:k,fee:h,from:f,cta:p,disabled:T,chain:c,isSubmitting:I,isPreparing:$,isTokenPriceLoading:D,isTokenContractInfoLoading:R,isSponsored:P,symbol:B,balance:N,onClick:V,transactionDetails:E,transactionIndex:O,maxIndex:U,onBack:J,chainName:r,validation:g,hasScanDetails:re,setIsScanDetailsOpen:Fe,preventMaliciousTransaction:$e,setPreventMaliciousTransaction:Oe,tokensSent:Q,tokensReceived:X,isScanning:Ne,isCancellable:De,functionName:Le})=>{var se,ne,ie,te,oe,ae;let[_,Re]=y.useState(!1),{showTransactionDetails:Y,setShowTransactionDetails:Pe,hasMoreDetails:Be,isErc20Ish:Ve}=(j=>{let[L,He]=y.useState(!1),Z=!0,le=!1;return(!j||j.isErc20Ish||j.action==="transaction")&&(Z=!1),Z&&(le=Object.entries(j||{}).some((([Ue,Je])=>Je&&!["action","isErc20Ish","isNFTIsh"].includes(Ue)))),{showTransactionDetails:L,setShowTransactionDetails:He,hasMoreDetails:Z&&le,isErc20Ish:j==null?void 0:j.isErc20Ish}})(E),ze=ge(),qe=Ve&&R||$||D||Ne;return e.jsxs(e.Fragment,{children:[e.jsx(W,{onClose:u,backFn:J}),a&&e.jsx(Ce,{children:a}),e.jsxs(we,{style:{marginTop:a?"1.5rem":0},children:[v,e.jsx(yr,{maxIndex:U,transactionIndex:O})]}),e.jsx(ve,{children:x}),_&&S&&e.jsx(fr,{transactionRequest:S}),e.jsxs(H,{style:{marginTop:"1rem",display:_?"none":void 0},children:[l!==void 0&&BigInt(l)!==0n&&e.jsxs(s,{children:[e.jsx(n,{children:"Value"}),e.jsxs(i,{children:[K({amount:BigInt(l),decimals:(c==null?void 0:c.nativeCurrency.decimals)??18})," ",(c==null?void 0:c.nativeCurrency.symbol)??"ETH"]})]}),(!!Q[0]||qe)&&e.jsxs(s,{children:[X.length>0?e.jsx(n,{children:"Send"}):e.jsx(n,{children:M==="approve"?"Approval amount":"Amount"}),e.jsxs("div",{className:"flex flex-col",children:[Q.length===0&&e.jsx(i,{children:"--"}),Q.map(((j,L)=>e.jsx(ce,{iconUrl:j.iconUrl,value:Le==="setApprovalForAll"?"All":j.value,usdValue:j.usdValue,symbol:j.symbol,nftName:j.nftName,nftCount:j.nftCount,decimals:j.decimals},L)))]})]}),X.length>0&&e.jsxs(s,{children:[e.jsx(n,{children:"Receive"}),e.jsx("div",{className:"flex flex-col",children:X.map(((j,L)=>e.jsx(ce,{iconUrl:j.iconUrl,value:j.value,usdValue:j.usdValue,symbol:j.symbol,nftName:j.nftName,nftCount:j.nftCount,decimals:j.decimals},L)))})]}),E&&"spender"in E&&(E!=null&&E.spender)?e.jsxs(s,{children:[e.jsx(n,{children:"Spender"}),e.jsx(i,{children:e.jsx(d,{address:E.spender,url:(ne=(se=c==null?void 0:c.blockExplorers)==null?void 0:se.default)==null?void 0:ne.url})})]}):null,w&&e.jsxs(s,{children:[e.jsx(n,{children:"To"}),e.jsx(i,{children:e.jsx(d,{address:w,url:(te=(ie=c==null?void 0:c.blockExplorers)==null?void 0:ie.default)==null?void 0:te.url,showCopyIcon:!0})})]}),b&&e.jsxs(s,{children:[e.jsx(n,{children:"Token address"}),e.jsx(i,{children:e.jsx(d,{address:b,url:(ae=(oe=c==null?void 0:c.blockExplorers)==null?void 0:oe.default)==null?void 0:ae.url})})]}),e.jsxs(s,{children:[e.jsx(n,{children:"Network"}),e.jsx(i,{children:A})]}),e.jsxs(s,{children:[e.jsx(n,{children:"Estimated fee"}),e.jsx(i,{$isLoading:$||D||P===void 0,children:P?e.jsxs(Me,{children:[e.jsxs(Ee,{children:["Sponsored by ",ze.name]}),e.jsx(Ie,{height:16,width:16})]}):h})]}),Be&&!re&&e.jsxs(e.Fragment,{children:[e.jsx(s,{className:"cursor-pointer",onClick:()=>Pe(!Y),children:e.jsxs(Ge,{className:"flex items-center gap-x-1",children:["Details"," ",e.jsx(Te,{style:{width:"0.75rem",marginLeft:"0.25rem",transform:Y?"rotate(180deg)":void 0}})]})}),Y&&E&&e.jsx(hr,{action:M,chain:c,transactionDetails:E,isTokenContractInfoLoading:R,symbol:B})]}),re&&e.jsx(s,{children:e.jsxs(q,{onClick:()=>Fe(!0),children:[e.jsx("span",{className:"text-color-primary",children:"Details"}),e.jsx(or,{height:"14px",width:"14px",strokeWidth:"2"})]})})]}),S&&e.jsx(s,{style:{marginTop:"0.5rem"},children:e.jsx(q,{as:"button",type:"button",onClick:()=>Re((j=>!j)),children:_?"View formatted":"View raw"})}),e.jsx(pe,{}),o?e.jsx(z,{style:{marginTop:"2rem"},children:o.message}):t&&O===0?e.jsx(z,{style:{marginTop:"2rem"},children:t.shortMessage??Ae}):null,e.jsx(mr,{variant:g,preventMaliciousTransaction:$e,setPreventMaliciousTransaction:Oe}),e.jsx(Se,{$useSmallMargins:!(!t&&!o&&g!=="warn"&&g!=="error"&&g!=="unavailable"),address:f,balance:N,errMsg:$||t||o||!k?void 0:`Add funds on ${(c==null?void 0:c.name)??r} to complete transaction.`}),e.jsx(ee,{style:{marginTop:"1rem"},loading:I,disabled:T||$,onClick:V,children:p}),De&&e.jsx(Ze,{style:{marginTop:"1rem"},onClick:u,isSubmitting:!1,children:"Not now"}),e.jsx(ye,{})]})},Wr=({rawTransaction:a,img:o,title:t,subtitle:u,cta:M,instructions:v,network:x,blockExplorerUrl:l,isMissingFunds:S,submitError:w,parseError:b,total:A,swap:k,transactingWalletAddress:h,fee:f,balance:p,disabled:T,isSubmitting:c,isPreparing:I,isTokenPriceLoading:$,onClick:D,onClose:R,onBack:P,isSponsored:B})=>{let N=I||$,[V,E]=y.useState(!1),[O,U]=y.useState(!1),J=ge();return e.jsxs(e.Fragment,{children:[e.jsx(W,{onClose:R,backFn:P}),o&&e.jsx(Ce,{children:o}),e.jsx(we,{style:{marginTop:o?"1.5rem":0},children:t}),e.jsx(ve,{children:u}),O&&e.jsx(ur,{transaction:a}),e.jsxs(H,{style:{marginTop:"1rem",marginBottom:".5rem",display:O?"none":void 0},children:[(A||N)&&e.jsxs(s,{children:[e.jsx(n,{children:"Amount"}),e.jsx(i,{$isLoading:N,children:A})]}),k&&e.jsxs(s,{children:[e.jsx(n,{children:"Swap"}),e.jsx(i,{children:k})]}),x&&e.jsxs(s,{children:[e.jsx(n,{children:"Network"}),e.jsx(i,{children:x})]}),(f||N||B!==void 0)&&e.jsxs(s,{children:[e.jsx(n,{children:"Estimated fee"}),e.jsx(i,{$isLoading:N,children:B&&!N?e.jsxs(Me,{children:[e.jsxs(Ee,{children:["Sponsored by ",J.name]}),e.jsx(Ie,{height:16,width:16})]}):f})]})]}),e.jsx(s,{style:{display:O?"none":void 0},children:e.jsxs(q,{onClick:()=>E((r=>!r)),children:[e.jsx("span",{children:"Advanced"}),e.jsx(Te,{height:"16px",width:"16px",strokeWidth:"2",style:{transition:"all 300ms",transform:V?"rotate(180deg)":void 0}})]})}),!O&&V&&e.jsx(e.Fragment,{children:v.map(((r,g)=>r.type==="sol-transfer"?e.jsxs(C,{children:[e.jsx(s,{children:e.jsxs(F,{children:["Transfer ",r.withSeed?"with seed":""]})}),e.jsxs(s,{children:[e.jsx(n,{children:"Amount"}),e.jsxs(i,{children:[K({amount:r.value,decimals:r.token.decimals})," ",r.token.symbol]})]}),!!r.toAccount&&e.jsxs(s,{children:[e.jsx(n,{children:"Destination"}),e.jsx(i,{children:e.jsx(d,{address:r.toAccount,url:l})})]})]},g):r.type==="spl-transfer"?e.jsxs(C,{children:[e.jsx(s,{children:e.jsxs(F,{children:["Transfer ",r.token.symbol]})}),e.jsxs(s,{children:[e.jsx(n,{children:"Amount"}),e.jsx(i,{children:r.value.toString()})]}),!!r.fromAta&&e.jsxs(s,{children:[e.jsx(n,{children:"Source"}),e.jsx(i,{children:e.jsx(d,{address:r.fromAta,url:l})})]}),!!r.toAta&&e.jsxs(s,{children:[e.jsx(n,{children:"Destination"}),e.jsx(i,{children:e.jsx(d,{address:r.toAta,url:l})})]}),!!r.token.address&&e.jsxs(s,{children:[e.jsx(n,{children:"Token"}),e.jsx(i,{children:e.jsx(d,{address:r.token.address,url:l})})]})]},g):r.type==="ata-creation"?e.jsxs(C,{children:[e.jsx(s,{children:e.jsx(F,{children:"Create token account"})}),e.jsxs(s,{children:[e.jsx(n,{children:"Program ID"}),e.jsx(i,{children:e.jsx(d,{address:r.program,url:l})})]}),!!r.owner&&e.jsxs(s,{children:[e.jsx(n,{children:"Owner"}),e.jsx(i,{children:e.jsx(d,{address:r.owner,url:l})})]})]},g):r.type==="create-account"?e.jsxs(C,{children:[e.jsx(s,{children:e.jsxs(F,{children:["Create account ",r.withSeed?"with seed":""]})}),!!r.account&&e.jsxs(s,{children:[e.jsx(n,{children:"Account"}),e.jsx(i,{children:e.jsx(d,{address:r.account,url:l})})]}),e.jsxs(s,{children:[e.jsx(n,{children:"Amount"}),e.jsxs(i,{children:[K({amount:r.value,decimals:9})," SOL"]})]})]},g):r.type==="spl-init-account"?e.jsxs(C,{children:[e.jsx(s,{children:e.jsx(F,{children:"Initialize token account"})}),!!r.account&&e.jsxs(s,{children:[e.jsx(n,{children:"Account"}),e.jsx(i,{children:e.jsx(d,{address:r.account,url:l})})]}),!!r.mint&&e.jsxs(s,{children:[e.jsx(n,{children:"Mint"}),e.jsx(i,{children:e.jsx(d,{address:r.mint,url:l})})]}),!!r.owner&&e.jsxs(s,{children:[e.jsx(n,{children:"Owner"}),e.jsx(i,{children:e.jsx(d,{address:r.owner,url:l})})]})]},g):r.type==="spl-close-account"?e.jsxs(C,{children:[e.jsx(s,{children:e.jsx(F,{children:"Close token account"})}),!!r.source&&e.jsxs(s,{children:[e.jsx(n,{children:"Source"}),e.jsx(i,{children:e.jsx(d,{address:r.source,url:l})})]}),!!r.destination&&e.jsxs(s,{children:[e.jsx(n,{children:"Destination"}),e.jsx(i,{children:e.jsx(d,{address:r.destination,url:l})})]}),!!r.owner&&e.jsxs(s,{children:[e.jsx(n,{children:"Owner"}),e.jsx(i,{children:e.jsx(d,{address:r.owner,url:l})})]})]},g):r.type==="spl-sync-native"?e.jsxs(C,{children:[e.jsx(s,{children:e.jsx(F,{children:"Sync native"})}),e.jsxs(s,{children:[e.jsx(n,{children:"Program ID"}),e.jsx(i,{children:e.jsx(d,{address:r.program,url:l})})]})]},g):r.type==="raydium-swap-base-input"?e.jsxs(C,{children:[e.jsx(s,{children:e.jsxs(F,{children:["Raydium swap"," ",r.tokenIn&&r.tokenOut?`${r.tokenIn.symbol} → ${r.tokenOut.symbol}`:""]})}),e.jsxs(s,{children:[e.jsx(n,{children:"Amount in"}),e.jsx(i,{children:r.amountIn.toString()})]}),e.jsxs(s,{children:[e.jsx(n,{children:"Minimum amount out"}),e.jsx(i,{children:r.minimumAmountOut.toString()})]}),r.mintIn&&e.jsxs(s,{children:[e.jsx(n,{children:"Token in"}),e.jsx(i,{children:e.jsx(d,{address:r.mintIn,url:l})})]}),r.mintOut&&e.jsxs(s,{children:[e.jsx(n,{children:"Token out"}),e.jsx(i,{children:e.jsx(d,{address:r.mintOut,url:l})})]})]},g):r.type==="raydium-swap-base-output"?e.jsxs(C,{children:[e.jsx(s,{children:e.jsxs(F,{children:["Raydium swap"," ",r.tokenIn&&r.tokenOut?`${r.tokenIn.symbol} → ${r.tokenOut.symbol}`:""]})}),e.jsxs(s,{children:[e.jsx(n,{children:"Max amount in"}),e.jsx(i,{children:r.maxAmountIn.toString()})]}),e.jsxs(s,{children:[e.jsx(n,{children:"Amount out"}),e.jsx(i,{children:r.amountOut.toString()})]}),r.mintIn&&e.jsxs(s,{children:[e.jsx(n,{children:"Token in"}),e.jsx(i,{children:e.jsx(d,{address:r.mintIn,url:l})})]}),r.mintOut&&e.jsxs(s,{children:[e.jsx(n,{children:"Token out"}),e.jsx(i,{children:e.jsx(d,{address:r.mintOut,url:l})})]})]},g):r.type==="jupiter-swap-shared-accounts-route"?e.jsxs(C,{children:[e.jsx(s,{children:e.jsxs(F,{children:["Jupiter swap"," ",r.tokenIn&&r.tokenOut?`${r.tokenIn.symbol} → ${r.tokenOut.symbol}`:""]})}),e.jsxs(s,{children:[e.jsx(n,{children:"In amount"}),e.jsx(i,{children:r.inAmount.toString()})]}),e.jsxs(s,{children:[e.jsx(n,{children:"Quoted out amount"}),e.jsx(i,{children:r.quotedOutAmount.toString()})]}),r.mintIn&&e.jsxs(s,{children:[e.jsx(n,{children:"Token in"}),e.jsx(i,{children:e.jsx(d,{address:r.mintIn,url:l})})]}),r.mintOut&&e.jsxs(s,{children:[e.jsx(n,{children:"Token out"}),e.jsx(i,{children:e.jsx(d,{address:r.mintOut,url:l})})]})]},g):r.type==="jupiter-swap-exact-out-route"?e.jsxs(C,{children:[e.jsx(s,{children:e.jsxs(F,{children:["Jupiter swap"," ",r.tokenIn&&r.tokenOut?`${r.tokenIn.symbol} → ${r.tokenOut.symbol}`:""]})}),e.jsxs(s,{children:[e.jsx(n,{children:"Quoted in amount"}),e.jsx(i,{children:r.quotedInAmount.toString()})]}),e.jsxs(s,{children:[e.jsx(n,{children:"Amount out"}),e.jsx(i,{children:r.outAmount.toString()})]}),r.mintIn&&e.jsxs(s,{children:[e.jsx(n,{children:"Token in"}),e.jsx(i,{children:e.jsx(d,{address:r.mintIn,url:l})})]}),r.mintOut&&e.jsxs(s,{children:[e.jsx(n,{children:"Token out"}),e.jsx(i,{children:e.jsx(d,{address:r.mintOut,url:l})})]})]},g):e.jsxs(C,{children:[e.jsxs(s,{children:[e.jsx(n,{children:"Program ID"}),e.jsx(i,{children:e.jsx(d,{address:r.program,url:l})})]}),e.jsxs(s,{children:[e.jsx(n,{children:"Data"}),e.jsx(i,{children:r.discriminator})]})]},g)))}),e.jsx(s,{style:{marginTop:"0.5rem"},children:e.jsx(q,{as:"button",type:"button",onClick:()=>U((r=>!r)),children:O?"View formatted":"View raw"})}),e.jsx(pe,{}),w?e.jsx(z,{style:{marginTop:"2rem"},children:w.message}):b?e.jsx(z,{style:{marginTop:"2rem"},children:Ae}):null,e.jsx(Se,{$useSmallMargins:!(!b&&!w),title:"",address:h,balance:p,errMsg:I||b||w||!S?void 0:"Add funds on Solana to complete transaction."}),e.jsx(ee,{style:{marginTop:"1rem"},loading:c,disabled:T||I,onClick:D,children:M}),e.jsx(ye,{})]})};let Se=m(Ke)`
  ${a=>a.$useSmallMargins?"margin-top: 0.5rem;":"margin-top: 2rem;"}
`,C=m(H)`
  margin-top: 0.5rem;
  border: 1px solid var(--privy-color-foreground-4);
  border-radius: var(--privy-border-radius-sm);
  padding: 0.5rem;
`,Ae="There was an error preparing your transaction. Your transaction request will likely fail.",Ce=m.div`
  display: flex;
  width: 100%;
  justify-content: center;
  max-height: 40px;

  > img {
    object-fit: contain;
    border-radius: var(--privy-border-radius-sm);
  }
`,Me=m.span`
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
`,Ee=m.span`
  font-size: 14px;
  font-weight: 500;
  color: var(--privy-color-foreground);
`,he=a=>(a==null?void 0:a.code)===fe.COMPLIANCE_BLOCKED,vr=()=>e.jsxs(Tr,{children:[e.jsx(Sr,{}),e.jsx(Ir,{})]});const es=({transactionError:a,chainId:o,onClose:t,onRetry:u,chainType:M,transactionHash:v})=>{let{chains:x}=Qe(),[l,S]=y.useState(!1),{errorCode:w,errorMessage:b}=((h,f)=>{if(h instanceof Xe&&h.code===fe.MISSING_MFA_ENROLLMENT)return{errorCode:"MFA enrollment required",errorMessage:h.message};if(f==="ethereum")return he(h)?{errorCode:"Transaction blocked",errorMessage:h.message}:{errorCode:h.details??h.message,errorMessage:h.shortMessage};let p=h.txSignature,T=(h==null?void 0:h.transactionMessage)||"Something went wrong.";if(Array.isArray(h.logs)){let c=h.logs.find((I=>/insufficient (lamports|funds)/gi.test(I)));c&&(T=c)}return{transactionHash:p,errorMessage:T}})(a,M),A=he(a),k=(({chains:h,chainId:f,chainType:p,transactionHash:T})=>{var c,I;return p==="ethereum"?((I=(c=h.find(($=>$.id===f)))==null?void 0:c.blockExplorers)==null?void 0:I.default.url)??"https://etherscan.io":(function($,D){return`https://explorer.solana.com/tx/${$}?chain=${D}`})(T||"",f)})({chains:x,chainId:o,chainType:M,transactionHash:v});return e.jsxs(e.Fragment,{children:[e.jsx(W,{onClose:t}),e.jsxs(wr,{children:[e.jsx(vr,{}),e.jsx(br,{children:w}),e.jsx(kr,{children:A?"This transaction cannot be completed.":"Please try again."}),e.jsxs(je,{children:[e.jsx(me,{children:"Error message"}),e.jsx(ue,{$clickable:!1,children:b})]}),v&&e.jsxs(je,{children:[e.jsx(me,{children:"Transaction hash"}),e.jsxs(Cr,{children:["Copy this hash to view details about the transaction on a"," ",e.jsx("u",{children:e.jsx("a",{href:k,children:"block explorer"})}),"."]}),e.jsxs(ue,{$clickable:!0,onClick:async()=>{await navigator.clipboard.writeText(v),S(!0)},children:[v,e.jsx(Fr,{clicked:l})]})]}),!A&&e.jsx(Ar,{onClick:()=>u({resetNonce:!!v}),children:"Retry transaction"})]}),e.jsx(Ye,{})]})};let wr=m.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
`,br=m.span`
  color: var(--privy-color-foreground);
  font-size: 1.125rem;
  font-weight: 500;
  line-height: 1.25rem; /* 111.111% */
  text-align: center;
  margin: 10px;
`,kr=m.span`
  margin-top: 4px;
  margin-bottom: 10px;
  color: var(--privy-color-foreground-3);
  text-align: center;

  font-size: 0.875rem;
  font-style: normal;
  font-weight: 400;
  line-height: 20px; /* 142.857% */
  letter-spacing: -0.008px;
`,Tr=m.div`
  position: relative;
  width: 60px;
  height: 60px;
  margin: 10px;
  display: flex;
  justify-content: center;
  align-items: center;
`,Ir=m(nr)`
  position: absolute;
  width: 35px;
  height: 35px;
  color: var(--privy-color-error);
`,Sr=m.div`
  position: absolute;
  width: 60px;
  height: 60px;
  border-radius: 50%;
  background-color: var(--privy-color-error);
  opacity: 0.1;
`,Ar=m(ee)`
  && {
    margin-top: 24px;
  }
  transition:
    color 350ms ease,
    background-color 350ms ease;
`,me=m.span`
  width: 100%;
  text-align: left;
  font-size: 0.825rem;
  color: var(--privy-color-foreground);
  padding: 4px;
`,je=m.div`
  width: 100%;
  margin: 5px;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
`,Cr=m.text`
  position: relative;
  width: 100%;
  padding: 5px;
  font-size: 0.8rem;
  color: var(--privy-color-foreground-3);
  text-align: left;
  overflow-wrap: break-word;
`,ue=m.span`
  position: relative;
  width: 100%;
  background-color: var(--privy-color-background-2);
  padding: 8px 12px;
  border-radius: 10px;
  margin-top: 5px;
  font-size: 14px;
  color: var(--privy-color-foreground-3);
  text-align: left;
  overflow-wrap: break-word;
  ${a=>a.$clickable&&`cursor: pointer;
  transition: background-color 0.3s;
  padding-right: 45px;

  &:hover {
    background-color: var(--privy-color-foreground-4);
  }`}
`,Mr=m(dr)`
  position: absolute;
  top: 13px;
  right: 13px;
  width: 24px;
  height: 24px;
`,Er=m(rr)`
  position: absolute;
  top: 13px;
  right: 13px;
  width: 24px;
  height: 24px;
`,Fr=({clicked:a})=>e.jsx(a?Er:Mr,{});export{es as h,Wr as n,Kr as r};
