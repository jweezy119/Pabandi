import{r as a,j as r}from"./react-CYcAy0-I.js";import{F as te}from"./EnvelopeIcon-CP7Ut3o1.js";import{F as ae}from"./PhoneIcon-D83DLeG7.js";import{d2 as ie,d3 as Q,d5 as ne,d4 as se,dw as Z,dQ as b,d8 as S,dE as le,c_ as ce}from"./useWallets-CZJaF_gn-DKMIfsxn.js";import{b as C}from"./PrivyProvider-_6vxVKcq.js";import{o as de}from"./Layouts-CaU-iybi-D5nV8vWM.js";import{i as ue}from"./Link-BdDilT2T-BtzWt_Ls.js";import{a as pe}from"./shouldProceedtoEmbeddedWalletCreationFlow-DtNboMmh-BSl3r-L7.js";import{a as me}from"./ScreenLayout-ClU-PHsQ-CFtE6dP8.js";import"./index-CH7h1ly9.js";import"./router-Ba7Up_Kh.js";import"./motion-iHNp0vKW.js";import"./http-dRDNrHTx.js";import"./hmac-BhgPGOEP.js";import"./walletconnect-registry-DLO3PACH-25vh5800.js";import"./ModalHeader-Cpr12QDv-CMOXaGc3.js";import"./ArrowLeftIcon-D2FIZ8qX.js";import"./Screen-BeICRa3l-D5po-lN9.js";import"./index-CWARkn2w-Cm29qAsz.js";function fe({title:o,titleId:m,...A},f){return a.createElement("svg",Object.assign({xmlns:"http://www.w3.org/2000/svg",viewBox:"0 0 20 20",fill:"currentColor","aria-hidden":"true","data-slot":"icon",ref:f,"aria-labelledby":m},A),o?a.createElement("title",{id:m},o):null,a.createElement("path",{fillRule:"evenodd",d:"M16.704 4.153a.75.75 0 0 1 .143 1.052l-8 10.5a.75.75 0 0 1-1.127.075l-4.5-4.5a.75.75 0 0 1 1.06-1.06l3.894 3.893 7.48-9.817a.75.75 0 0 1 1.05-.143Z",clipRule:"evenodd"}))}const ve=a.forwardRef(fe),he=({contactMethod:o,authFlow:m,emailDomain:A,appName:f="Privy",whatsAppEnabled:M=!1,onBack:s,onCodeSubmit:_,onResend:D,errorMessage:w,success:y=!1,resendCountdown:L=0,onInvalidInput:N,onClearError:v,resetCodeSignal:j})=>{let[h,x]=a.useState(J);a.useEffect((()=>{x(J)}),[j]);let $=async u=>{var E;u.preventDefault();let l=u.currentTarget.value.replace(" ","");if(l==="")return;if(isNaN(Number(l)))return void(N==null?void 0:N("Code should be numeric"));v==null||v();let d=Number((E=u.currentTarget.name)==null?void 0:E.charAt(5)),t=[...l||[""]].slice(0,G-d),c=[...h.slice(0,d),...t,...h.slice(d+t.length)];x(c);let g=Math.min(Math.max(d+t.length,0),G-1);if(!isNaN(Number(u.currentTarget.value))){let i=document.querySelector(`input[name=code-${g}]`);i==null||i.focus()}if(c.every((i=>i&&!isNaN(+i)))){let i=document.querySelector(`input[name=code-${g}]`);i==null||i.blur(),await(_==null?void 0:_(c.join("")))}};return r.jsx(me,{title:"Enter confirmation code",subtitle:r.jsxs("span",m==="email"?{children:["Please check ",r.jsx(ee,{children:o})," for an email from"," ",A??"privy.io"," and enter your code below."]}:{children:["Please check ",r.jsx(ee,{children:o})," for a",M?" WhatsApp":""," message from ",f," and enter your code below."]}),icon:m==="email"?te:ae,onBack:s,showBack:!0,helpText:r.jsxs(Se,{children:[r.jsxs("span",{children:["Didn't get ",m==="email"?"an email":"a message","?"]}),L?r.jsxs(we,{children:[r.jsx(ve,{color:"var(--privy-color-foreground)",strokeWidth:1.33,height:"12px",width:"12px"}),r.jsx("span",{children:"Code sent"})]}):r.jsx(ue,{as:"button",size:"sm",onClick:D,children:"Resend code"})]}),children:r.jsx(ye,{children:r.jsx(de,{children:r.jsxs(Ee,{children:[r.jsx("div",{children:h.map(((u,l)=>r.jsx("input",{name:`code-${l}`,type:"text",value:h[l],onChange:$,onKeyUp:d=>{d.key==="Backspace"&&(t=>{if(v==null||v(),x([...h.slice(0,t),"",...h.slice(t+1)]),t>0){let c=document.querySelector(`input[name=code-${t-1}]`);c==null||c.focus()}})(l)},inputMode:"numeric",autoFocus:l===0,pattern:"[0-9]",className:`${y?"success":""} ${w?"fail":""}`,autoComplete:ce.isMobile?"one-time-code":"off"},l)))}),r.jsx(be,{$fail:!!w,$success:y,children:r.jsx("span",{children:w==="Invalid or expired verification code"?"Incorrect code":w||(y?"Success!":"")})})]})})})})};let G=6,J=Array(6).fill("");var R,k,xe=((R=xe||{})[R.RESET_AFTER_DELAY=0]="RESET_AFTER_DELAY",R[R.CLEAR_ON_NEXT_VALID_INPUT=1]="CLEAR_ON_NEXT_VALID_INPUT",R),ge=((k=ge||{})[k.EMAIL=0]="EMAIL",k[k.SMS=1]="SMS",k);const qe={component:()=>{var U,P,W;let{navigate:o,lastScreen:m,navigateBack:A,setModalData:f,onUserCloseViaDialogOrKeybindRef:M}=ie(),s=Q(),{closePrivyModal:_,resendEmailCode:D,resendSmsCode:w,getAuthMeta:y,loginWithCode:L,updateWallets:N,createAnalyticsEvent:v}=ne(),{authenticated:j,logout:h,user:x}=se(),{whatsAppEnabled:$}=Q(),[u,l]=a.useState(!1),[d,t]=a.useState(null),[c,g]=a.useState(null),[E,i]=a.useState(0),[re,oe]=a.useState(0);M.current=()=>null;let T=(U=y())!=null&&U.email?0:1,O=T===0?((P=y())==null?void 0:P.email)||"":((W=y())==null?void 0:W.phoneNumber)||"",F=Z-500;return a.useEffect((()=>{if(E){let n=setTimeout((()=>{i(E-1)}),1e3);return()=>clearTimeout(n)}}),[E]),a.useEffect((()=>{if(j&&u&&x){if(s!=null&&s.legal.requireUsersAcceptTerms&&!x.hasAcceptedTerms){let n=setTimeout((()=>{o("AffirmativeConsentScreen")}),F);return()=>clearTimeout(n)}if(pe(x,s.embeddedWallets)){let n=setTimeout((()=>{f({createWallet:{onSuccess:()=>{},onFailure:p=>{console.error(p),v({eventName:"embedded_wallet_creation_failure_logout",payload:{error:p,screen:"AwaitingPasswordlessCodeScreen"}}),h()},callAuthOnSuccessOnClose:!0}}),o("EmbeddedWalletOnAccountCreateScreen")}),F);return()=>clearTimeout(n)}{N();let n=setTimeout((()=>_({shouldCallAuthOnSuccess:!0,isSuccess:!0})),Z);return()=>clearTimeout(n)}}}),[j,u,x]),a.useEffect((()=>{if(d&&c===0){let n=setTimeout((()=>{t(null),g(null),oe((I=>I+1));let p=document.querySelector("input[name=code-0]");p==null||p.focus()}),1400);return()=>clearTimeout(n)}}),[d,c]),r.jsx(he,{contactMethod:O,authFlow:T===0?"email":"sms",emailDomain:s==null?void 0:s.appearance.emailDomain,appName:s==null?void 0:s.name,whatsAppEnabled:$,onBack:()=>A(),onCodeSubmit:async n=>{var p,I,B,q,V,K,z,X,Y,H;try{await L(n),l(!0)}catch(e){if(e instanceof b&&e.privyErrorCode===S.INVALID_CREDENTIALS)t("Invalid or expired verification code"),g(0);else if(e instanceof b&&e.privyErrorCode===S.CANNOT_LINK_MORE_OF_TYPE)t(e.message);else{if(e instanceof b&&e.privyErrorCode===S.USER_LIMIT_REACHED)return console.error(new le(e).toString()),void o("UserLimitReachedScreen");if(e instanceof b&&e.privyErrorCode===S.USER_DOES_NOT_EXIST)return void o("AccountNotFoundScreen");if(e instanceof b&&e.privyErrorCode===S.LINKED_TO_ANOTHER_USER)return f({errorModalData:{error:e,previousScreen:m??"AwaitingPasswordlessCodeScreen"}}),void o("ErrorScreen",!1);if(e instanceof b&&e.privyErrorCode===S.DISALLOWED_PLUS_EMAIL)return f({inlineError:{error:e}}),void o("ConnectOrCreateScreen",!1);if(e instanceof b&&e.privyErrorCode===S.ACCOUNT_TRANSFER_REQUIRED&&((I=(p=e.data)==null?void 0:p.data)!=null&&I.nonce))return f({accountTransfer:{nonce:(q=(B=e.data)==null?void 0:B.data)==null?void 0:q.nonce,account:O,displayName:(z=(K=(V=e.data)==null?void 0:V.data)==null?void 0:K.account)==null?void 0:z.displayName,linkMethod:T===0?"email":"sms",embeddedWalletAddress:(H=(Y=(X=e.data)==null?void 0:X.data)==null?void 0:Y.otherUser)==null?void 0:H.embeddedWalletAddress}}),void o("LinkConflictScreen");t("Issue verifying code"),g(0)}}},onResend:async()=>{i(30),T===0?await D():await w()},errorMessage:d||void 0,success:u,resendCountdown:E,onInvalidInput:n=>{t(n),g(1)},onClearError:()=>{c===1&&(t(null),g(null))},resetCodeSignal:re})}};let ye=C.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  margin: auto;
  gap: 16px;
  flex-grow: 1;
  width: 100%;
`,Ee=C.div`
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
`,be=C.div`
  line-height: 20px;
  min-height: 20px;
  font-size: 14px;
  font-weight: 400;
  color: ${o=>o.$success?"var(--privy-color-success-dark)":o.$fail?"var(--privy-color-error-dark)":"transparent"};
  display: flex;
  justify-content: center;
  width: 100%;
  text-align: center;
`,Se=C.div`
  display: flex;
  gap: 8px;
  align-items: center;
  justify-content: center;
  width: 100%;
  color: var(--privy-color-foreground-2);
`,we=C.div`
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
`;export{qe as AwaitingPasswordlessCodeScreen,he as AwaitingPasswordlessCodeScreenView,qe as default};
