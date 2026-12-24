import{r as s,j as r}from"./react-Box1sH94.js";import{F as re}from"./EnvelopeIcon-yQIexQ49.js";import{F as oe}from"./PhoneIcon-CJNl6jCG.js";import{d4 as te,d5 as Q,d6 as ae,dx as ne,du as Z,dN as E,d9 as b,dD as ie,c$ as se}from"./useWallets-CWNYAw7o-DLFEMFiH.js";import{g as C}from"./PrivyProvider-BU0c5Pb7.js";import{o as le}from"./Layouts-CaU-iybi-CHnL1kIA.js";import{i as ce}from"./Link-BdDilT2T-D5SoaguC.js";import{s as de}from"./shouldProceedtoEmbeddedWalletCreationFlow-HNXS9_qv-tZ6PzYmB.js";import{n as ue}from"./ScreenLayout-B5KIshKq-CpEHuYnT.js";import"./index-D269D_Pz.js";import"./router-C4_Cl9MZ.js";import"./motion-CdFFQ9Lb.js";import"./http-CGGAVFcv.js";import"./hmac-BvgOPjNh.js";import"./walletconnect-registry-DLO3PACH-DfFvBEr1.js";import"./ModalFooter-W9Sd_7dV-BikutTtP.js";import"./ArrowLeftIcon-DKl9bqEm.js";import"./Screen-BqYCWWp8-CRrjfVaN.js";import"./index-CWARkn2w-BvC_rsCU.js";function pe({title:o,titleId:p,...A},m){return s.createElement("svg",Object.assign({xmlns:"http://www.w3.org/2000/svg",viewBox:"0 0 20 20",fill:"currentColor","aria-hidden":"true","data-slot":"icon",ref:m,"aria-labelledby":p},A),o?s.createElement("title",{id:p},o):null,s.createElement("path",{fillRule:"evenodd",d:"M16.704 4.153a.75.75 0 0 1 .143 1.052l-8 10.5a.75.75 0 0 1-1.127.075l-4.5-4.5a.75.75 0 0 1 1.06-1.06l3.894 3.893 7.48-9.817a.75.75 0 0 1 1.05-.143Z",clipRule:"evenodd"}))}const me=s.forwardRef(pe),fe=({contactMethod:o,authFlow:p,emailDomain:A,appName:m="Privy",whatsAppEnabled:T=!1,onBack:l,onCodeSubmit:N,onResend:D,errorMessage:f,success:g=!1,resendCountdown:M=0,onInvalidInput:_,onClearError:v})=>{let[d,R]=s.useState(J);s.useEffect(()=>{f||R(J)},[f]);let w=async y=>{var x;y.preventDefault();let n=y.currentTarget.value.replace(" ","");if(n==="")return;if(isNaN(Number(n)))return void(_==null?void 0:_("Code should be numeric"));v==null||v();let h=Number((x=y.currentTarget.name)==null?void 0:x.charAt(5)),c=[...n||[""]].slice(0,G-h),a=[...d.slice(0,h),...c,...d.slice(h+c.length)];R(a);let S=Math.min(Math.max(h+c.length,0),G-1);if(!isNaN(Number(y.currentTarget.value))){let t=document.querySelector(`input[name=code-${S}]`);t==null||t.focus()}if(a.every(t=>t&&!isNaN(+t))){let t=document.querySelector(`input[name=code-${S}]`);t==null||t.blur(),await(N==null?void 0:N(a.join("")))}};return r.jsx(ue,{title:"Enter confirmation code",subtitle:r.jsxs("span",p==="email"?{children:["Please check ",r.jsx(ee,{children:o})," for an email from"," ",A??"privy.io"," and enter your code below."]}:{children:["Please check ",r.jsx(ee,{children:o})," for a",T?" WhatsApp":""," message from ",m," and enter your code below."]}),icon:p==="email"?re:oe,onBack:l,showBack:!0,helpText:r.jsxs(Ee,{children:[r.jsxs("span",{children:["Didn't get ",p==="email"?"an email":"a message","?"]}),M?r.jsxs(be,{children:[r.jsx(me,{color:"var(--privy-color-foreground)",strokeWidth:1.33,height:"12px",width:"12px"}),r.jsx("span",{children:"Code sent"})]}):r.jsx(ce,{as:"button",size:"sm",onClick:D,children:"Resend code"})]}),children:r.jsx(xe,{children:r.jsx(le,{children:r.jsxs(ge,{children:[r.jsx("div",{children:d.map((y,n)=>r.jsx("input",{name:`code-${n}`,type:"text",value:d[n],onChange:w,onKeyUp:h=>{h.key==="Backspace"&&(c=>{if(v==null||v(),R([...d.slice(0,c),"",...d.slice(c+1)]),c>0){let a=document.querySelector(`input[name=code-${c-1}]`);a==null||a.focus()}})(n)},inputMode:"numeric",autoFocus:n===0,pattern:"[0-9]",className:`${g?"success":""} ${f?"fail":""}`,autoComplete:se?"one-time-code":"off"},n))}),r.jsx(ye,{$fail:!!f,$success:g,children:r.jsx("span",{children:f==="Invalid or expired verification code"?"Incorrect code":f||(g?"Success!":"")})})]})})})})};let G=6,J=Array(6).fill("");var k,j,ve=((k=ve||{})[k.RESET_AFTER_DELAY=0]="RESET_AFTER_DELAY",k[k.CLEAR_ON_NEXT_VALID_INPUT=1]="CLEAR_ON_NEXT_VALID_INPUT",k),he=((j=he||{})[j.EMAIL=0]="EMAIL",j[j.SMS=1]="SMS",j);const We={component:()=>{var $,F,P;let{navigate:o,lastScreen:p,navigateBack:A,setModalData:m,onUserCloseViaDialogOrKeybindRef:T}=te(),l=Q(),{closePrivyModal:N,resendEmailCode:D,resendSmsCode:f,getAuthMeta:g,loginWithCode:M,updateWallets:_,createAnalyticsEvent:v}=ae(),{authenticated:d,logout:R,user:w}=ne(),{whatsAppEnabled:y}=Q(),[n,h]=s.useState(!1),[c,a]=s.useState(null),[S,x]=s.useState(null),[t,L]=s.useState(0);T.current=()=>null;let I=($=g())!=null&&$.email?0:1,O=I===0?((F=g())==null?void 0:F.email)||"":((P=g())==null?void 0:P.phoneNumber)||"",U=Z-500;return s.useEffect(()=>{if(t){let i=setTimeout(()=>{L(t-1)},1e3);return()=>clearTimeout(i)}},[t]),s.useEffect(()=>{if(d&&n&&w){if(l!=null&&l.legal.requireUsersAcceptTerms&&!w.hasAcceptedTerms){let i=setTimeout(()=>{o("AffirmativeConsentScreen")},U);return()=>clearTimeout(i)}if(de(w,l.embeddedWallets)){let i=setTimeout(()=>{m({createWallet:{onSuccess:()=>{},onFailure:u=>{console.error(u),v({eventName:"embedded_wallet_creation_failure_logout",payload:{error:u,screen:"AwaitingPasswordlessCodeScreen"}}),R()},callAuthOnSuccessOnClose:!0}}),o("EmbeddedWalletOnAccountCreateScreen")},U);return()=>clearTimeout(i)}{_();let i=setTimeout(()=>N({shouldCallAuthOnSuccess:!0,isSuccess:!0}),Z);return()=>clearTimeout(i)}}},[d,n,w]),s.useEffect(()=>{if(c&&S===0){let i=setTimeout(()=>{a(null),x(null);let u=document.querySelector("input[name=code-0]");u==null||u.focus()},1400);return()=>clearTimeout(i)}},[c,S]),r.jsx(fe,{contactMethod:O,authFlow:I===0?"email":"sms",emailDomain:l==null?void 0:l.appearance.emailDomain,appName:l==null?void 0:l.name,whatsAppEnabled:y,onBack:()=>A(),onCodeSubmit:async i=>{var u,W,B,q,V,K,z,H,X,Y;try{await M(i),h(!0)}catch(e){if(e instanceof E&&e.privyErrorCode===b.INVALID_CREDENTIALS)a("Invalid or expired verification code"),x(0);else if(e instanceof E&&e.privyErrorCode===b.CANNOT_LINK_MORE_OF_TYPE)a(e.message);else{if(e instanceof E&&e.privyErrorCode===b.USER_LIMIT_REACHED)return console.error(new ie(e).toString()),void o("UserLimitReachedScreen");if(e instanceof E&&e.privyErrorCode===b.USER_DOES_NOT_EXIST)return void o("AccountNotFoundScreen");if(e instanceof E&&e.privyErrorCode===b.LINKED_TO_ANOTHER_USER)return m({errorModalData:{error:e,previousScreen:p??"AwaitingPasswordlessCodeScreen"}}),void o("ErrorScreen",!1);if(e instanceof E&&e.privyErrorCode===b.DISALLOWED_PLUS_EMAIL)return m({inlineError:{error:e}}),void o("ConnectOrCreateScreen",!1);if(e instanceof E&&e.privyErrorCode===b.ACCOUNT_TRANSFER_REQUIRED&&((W=(u=e.data)==null?void 0:u.data)!=null&&W.nonce))return m({accountTransfer:{nonce:(q=(B=e.data)==null?void 0:B.data)==null?void 0:q.nonce,account:O,displayName:(z=(K=(V=e.data)==null?void 0:V.data)==null?void 0:K.account)==null?void 0:z.displayName,linkMethod:I===0?"email":"sms",embeddedWalletAddress:(Y=(X=(H=e.data)==null?void 0:H.data)==null?void 0:X.otherUser)==null?void 0:Y.embeddedWalletAddress}}),void o("LinkConflictScreen");a("Issue verifying code"),x(0)}}},onResend:async()=>{L(30),I===0?await D():await f()},errorMessage:c||void 0,success:n,resendCountdown:t,onInvalidInput:i=>{a(i),x(1)},onClearError:()=>{S===1&&(a(null),x(null))}})}};let xe=C.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  margin: auto;
  gap: 16px;
  flex-grow: 1;
  width: 100%;
`,ge=C.div`
  display: flex;
  flex-direction: column;
  width: 100%;
  gap: 12px;

  > div:first-child {
    display: flex;
    justify-content: center;
    gap: 0.5rem;
    width: 100%;
    border-radius: var(--privy-border-radius-sm);

    > input {
      border: 1px solid var(--privy-color-foreground-4);
      background: var(--privy-color-background);
      border-radius: var(--privy-border-radius-sm);
      padding: 8px 10px;
      height: 48px;
      width: 40px;
      text-align: center;
      font-size: 18px;
      font-weight: 600;
      color: var(--privy-color-foreground);
      transition: all 0.2s ease;
    }

    > input:focus {
      border: 1px solid var(--privy-color-foreground);
      box-shadow: 0 0 0 1px var(--privy-color-foreground);
    }

    > input:invalid {
      border: 1px solid var(--privy-color-error);
    }

    > input.success {
      border: 1px solid var(--privy-color-border-success);
      background: var(--privy-color-success-bg);
    }

    > input.fail {
      border: 1px solid var(--privy-color-border-error);
      background: var(--privy-color-error-bg);
      animation: shake 180ms;
      animation-iteration-count: 2;
    }
  }

  @keyframes shake {
    0% {
      transform: translate(1px, 0);
    }
    33% {
      transform: translate(-1px, 0);
    }
    67% {
      transform: translate(-1px, 0);
    }
    100% {
      transform: translate(1px, 0);
    }
  }
`,ye=C.div`
  line-height: 20px;
  min-height: 20px;
  font-size: 14px;
  font-weight: 400;
  color: ${o=>o.$success?"var(--privy-color-success-dark)":o.$fail?"var(--privy-color-error-dark)":"transparent"};
  display: flex;
  justify-content: center;
  width: 100%;
  text-align: center;
`,Ee=C.div`
  display: flex;
  gap: 8px;
  align-items: center;
  justify-content: center;
  width: 100%;
  color: var(--privy-color-foreground-2);
`,be=C.div`
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--privy-border-radius-sm);
  padding: 2px 8px;
  gap: 4px;
  background: var(--privy-color-background-2);
  color: var(--privy-color-foreground-2);
`,ee=C.span`
  font-weight: 500;
  word-break: break-all;
  color: var(--privy-color-foreground);
`;export{We as AwaitingPasswordlessCodeScreen,fe as AwaitingPasswordlessCodeScreenView,We as default};
